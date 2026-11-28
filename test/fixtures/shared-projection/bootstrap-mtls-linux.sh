#!/usr/bin/env bash
# Synthetic local-only PostgreSQL mTLS regression. No system install or production service.
set -euo pipefail
umask 077
root=$(realpath -- "$1")
node=$(realpath -- "$2")
cd "$root"
b="$root/pkg/usr/lib/postgresql/18/bin"
export LD_LIBRARY_PATH="$root/pkg/usr/lib/x86_64-linux-gnu"
unset PGUSER PGPASSWORD PGSERVICE PGSERVICEFILE PGOPTIONS PGPASSFILE PGHOSTADDR PGSSLMODE PGREQUIRESSL
export PGHOST="$root/socket" PGPORT=55432 PGDATABASE=postgres
cleanup(){ if test -f "$root/data/postmaster.pid"; then "$b/pg_ctl" -D "$root/data" -m fast -w stop >/dev/null; fi; }
trap cleanup EXIT
mkdir "$root/pkg" "$root/socket" "$root/certs"
v=18.6-0ubuntu0.26.04.1
apt-get -o Acquire::Retries=1 -o Acquire::http::Timeout=15 download "postgresql-18=$v" "postgresql-client-18=$v" "libpq5=$v"
printf '%s\n' '0536716204dee9152dee758c252936ba41c93b7330395f8abb0c5b86558aa658  postgresql-18_18.6-0ubuntu0.26.04.1_amd64.deb' 'c46d1ace8f7d84a9648c63b566fff799b7ee3281db46ef6e7b99baf0fd7bd2e4  postgresql-client-18_18.6-0ubuntu0.26.04.1_amd64.deb' '7e9199f54290b04a28e9f136207624ca30b0988d613159977fd84e8b4467e0a4  libpq5_18.6-0ubuntu0.26.04.1_amd64.deb' | sha256sum -c -
for f in ./*.deb; do dpkg-deb -x "$f" "$root/pkg"; done
cd "$root/certs"
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj '/CN=QA Projection CA' -keyout ca.key -out ca.crt 2>/dev/null
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj '/CN=Other QA CA' -keyout other.key -out other.crt 2>/dev/null
openssl req -new -newkey rsa:2048 -nodes -subj '/CN=127.0.0.1' -keyout server.key -out server.csr 2>/dev/null
printf 'subjectAltName=IP:127.0.0.1\nextendedKeyUsage=serverAuth\n' > server.ext
openssl x509 -req -in server.csr -CA ca.crt -CAkey ca.key -CAcreateserial -days 1 -extfile server.ext -out server.crt 2>/dev/null
printf 'extendedKeyUsage=clientAuth\n' > client.ext
for n in a b; do
 openssl req -new -newkey rsa:2048 -nodes -subj "/CN=qa_projection_$n" -keyout "$n.key" -out "$n.csr" 2>/dev/null
 openssl x509 -req -in "$n.csr" -CA ca.crt -CAkey ca.key -CAserial ca.srl -days 1 -extfile client.ext -out "$n.crt" 2>/dev/null
done
chmod 600 *.key
cd "$root"
"$b/initdb" -D "$root/data" -L "$root/pkg/usr/share/postgresql/18" --auth=peer --locale=C --encoding=UTF8 --data-checksums >/dev/null
printf 'local all all peer\nhostssl postgres qa_projection_a,qa_projection_b 127.0.0.1/32 cert\nhost all all 127.0.0.1/32 reject\n' > "$root/data/pg_hba.conf"
# Start on a randomized high port; binding fails rather than attaching to an existing service.
port=$(python3 -c 'import socket;s=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1]);s.close()')
export PGPORT="$port"
"$b/pg_ctl" -D "$root/data" -l "$root/server.log" -o "-c listen_addresses=127.0.0.1 -c unix_socket_directories=$root/socket -c port=$port -c ssl=on -c ssl_cert_file=$root/certs/server.crt -c ssl_key_file=$root/certs/server.key -c ssl_ca_file=$root/certs/ca.crt -c ssl_min_protocol_version=TLSv1.2 -c fsync=on -c synchronous_commit=on -c full_page_writes=on -c statement_timeout=5000" -w start
p(){ "$b/psql" -X -w -v ON_ERROR_STOP=1 -Atq "$@"; }
p -c 'CREATE ROLE qa_projection_owner NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS; CREATE ROLE qa_projection_a LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS; CREATE ROLE qa_projection_b LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS; GRANT CREATE ON DATABASE postgres TO qa_projection_owner'
p -c 'SET ROLE qa_projection_owner' -f "$root/schema.sql" -c 'RESET ROLE'
p -c "GRANT USAGE ON SCHEMA rc_projection TO qa_projection_a,qa_projection_b; GRANT EXECUTE ON FUNCTION rc_projection.ingest(uuid,bigint,text),rc_projection.cursor(uuid),rc_projection.checkpoint(uuid) TO qa_projection_a,qa_projection_b; INSERT INTO rc_projection.streams(stream_id) VALUES('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002'); INSERT INTO rc_projection.stream_acl VALUES('00000000-0000-4000-8000-000000000001','qa_projection_a'),('00000000-0000-4000-8000-000000000002','qa_projection_b');"
p -c "INSERT INTO rc_projection.streams(stream_id) VALUES('00000000-0000-4000-8000-000000000003'); INSERT INTO rc_projection.stream_acl VALUES('00000000-0000-4000-8000-000000000003','qa_projection_a');"
"$node" "$root/tls-fixture.mjs" "$root" "$b/psql" "$port"
test "$(p -c 'SELECT count(*) FROM rc_projection.events')" = 11
if PGHOST=127.0.0.1 PGUSER=qa_projection_a PGSSLMODE=disable "$b/psql" -X -w -Atq -c 'SELECT 1' >"$root/plain" 2>&1; then echo PLAINTEXT_UNEXPECTED; exit 1; fi
grep -q 'pg_hba.conf rejects connection' "$root/plain"
echo PLAINTEXT_REJECT_PASS
p -c "DELETE FROM rc_projection.stream_acl WHERE principal='qa_projection_a'"
if PGHOST=127.0.0.1 PGUSER=qa_projection_a PGSSLMODE=verify-full PGSSLROOTCERT="$root/certs/ca.crt" PGSSLCERT="$root/certs/a.crt" PGSSLKEY="$root/certs/a.key" "$b/psql" -X -w -v ON_ERROR_STOP=1 -Atq -c "SELECT rc_projection.checkpoint('00000000-0000-4000-8000-000000000001')" >"$root/revoked" 2>&1; then echo REVOKE_UNEXPECTED; exit 1; fi
grep -q 'PROJECTION_SCOPE_DENIED' "$root/revoked"
echo POST_REVOKE_CERT_STILL_VALID_BUT_SCOPE_DENIED_PASS
echo MTLS_FIXTURE_PASS
