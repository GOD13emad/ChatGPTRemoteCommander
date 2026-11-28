#!/usr/bin/env bash
# Runs only in a newly-created private fixture. No system install, live data or TCP listener.
set -euo pipefail
umask 077
qa=$(cd -- "$(dirname -- "$0")" && pwd -P)
src=$(realpath -- "$1")
baseline=$(realpath -- "$2")
node=$(realpath -- "$3")
test -f "$src" && test -f "$baseline" && test -x "$node"
d=$(mktemp -d "$HOME/.cache/rc-projection-full.XXXXXXXX")
cd "$d"
b="$d/pkg/usr/lib/postgresql/18/bin"
unset PGUSER PGPASSWORD PGSERVICE PGSERVICEFILE PGOPTIONS PGPASSFILE PGHOSTADDR PGSSLMODE PGREQUIRESSL
export LD_LIBRARY_PATH="$d/pkg/usr/lib/x86_64-linux-gnu" PGHOST="$d/socket" PGPORT=55432 PGDATABASE=postgres
cleanup(){ if test -f "$d/data/postmaster.pid"; then "$b/pg_ctl" -D "$d/data" -m fast -w stop >/dev/null || { echo CLEANUP_STOP_FAILED; return 1; }; fi; cd /; rm -rf -- "$d"; test ! -e "$d" && echo SCRATCH_CLEAN; }
trap cleanup EXIT
mkdir "$d/qa" "$d/pkg" "$d/socket"; chmod 700 "$d/socket"
for f in schema.sql fixture.mjs run.sh auth-revoke.py relay-fixture.mjs; do cp -- "$qa/$f" "$d/qa/$f"; done
for f in shared-projection-events.mjs shared-projection-relay.mjs; do cp -- "$(dirname -- "$src")/$f" "$d/qa/$f"; done
cp -- "$baseline" "$d/qa/baseline.sql"
sha256sum "$d/qa/"* "$src"
v=18.6-0ubuntu0.26.04.1
apt-get -o Acquire::Retries=1 -o Acquire::http::Timeout=15 download "postgresql-18=$v" "postgresql-client-18=$v" "libpq5=$v"
printf '%s\n' '0536716204dee9152dee758c252936ba41c93b7330395f8abb0c5b86558aa658  postgresql-18_18.6-0ubuntu0.26.04.1_amd64.deb' 'c46d1ace8f7d84a9648c63b566fff799b7ee3281db46ef6e7b99baf0fd7bd2e4  postgresql-client-18_18.6-0ubuntu0.26.04.1_amd64.deb' '7e9199f54290b04a28e9f136207624ca30b0988d613159977fd84e8b4467e0a4  libpq5_18.6-0ubuntu0.26.04.1_amd64.deb' | sha256sum -c -
for f in ./*.deb; do dpkg-deb -x "$f" "$d/pkg"; done
"$b/initdb" -D "$d/data" -L "$d/pkg/usr/share/postgresql/18" --auth=peer --locale=C --encoding=UTF8 --data-checksums >/dev/null
printf 'local all qa_projection_a,qa_projection_b scram-sha-256\nlocal all all peer\n' > "$d/data/pg_hba.conf"
"$b/pg_ctl" -D "$d/data" -l "$d/server.log" -o "-c listen_addresses='' -c unix_socket_directories=$d/socket -c port=55432 -c fsync=on -c synchronous_commit=on -c full_page_writes=on -c password_encryption=scram-sha-256 -c statement_timeout=12000 -c idle_in_transaction_session_timeout=15000" -w start
p(){ "$b/psql" -X -v ON_ERROR_STOP=1 -Atq "$@"; }
# Previous exact fixture regression with the corrected schema.
bash "$d/qa/run.sh" "$b" "$src" "$d" "$node"
pa=$(python3 -c 'import secrets;print(secrets.token_hex(24))')
pb=$(python3 -c 'import secrets;print(secrets.token_hex(24))')
p <<SQL
CREATE ROLE qa_projection_owner NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS;
ALTER ROLE qa_projection_a LOGIN NOINHERIT PASSWORD '$pa';
ALTER ROLE qa_projection_b LOGIN NOINHERIT PASSWORD '$pb';
SQL
printf '*:*:*:qa_projection_a:%s\n*:*:*:qa_projection_b:%s\n' "$pa" "$pb" > "$d/pgpass"
chmod 600 "$d/pgpass"
export PGPASSFILE="$d/pgpass" QA_WRONG_PASSWORD="$pa"
unset pa pb
for db in qa_baseline qa_candidate qa_relay; do
  "$b/createdb" "$db"
  p -c "GRANT CREATE ON DATABASE $db TO qa_projection_owner"
  if test "$db" = qa_baseline; then file=baseline.sql; else file=schema.sql; fi
  p -d "$db" -c 'SET ROLE qa_projection_owner' -f "$d/qa/$file" -c 'RESET ROLE'
  p -d "$db" -c "GRANT USAGE ON SCHEMA rc_projection TO qa_projection_a,qa_projection_b; GRANT EXECUTE ON FUNCTION rc_projection.ingest(uuid,bigint,text),rc_projection.cursor(uuid) TO qa_projection_a,qa_projection_b; INSERT INTO rc_projection.streams(stream_id) VALUES('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002'); INSERT INTO rc_projection.stream_acl VALUES('00000000-0000-4000-8000-000000000001','qa_projection_a'),('00000000-0000-4000-8000-000000000002','qa_projection_b');"
  count=2
  if test "$db" != qa_baseline; then
    p -d "$db" -c "GRANT EXECUTE ON FUNCTION rc_projection.checkpoint(uuid) TO qa_projection_a,qa_projection_b"
    count=3
  fi
  test "$(p -d "$db" -c "SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace JOIN pg_roles r ON r.oid=p.proowner WHERE n.nspname='rc_projection' AND p.prosecdef AND r.rolname='qa_projection_owner' AND NOT r.rolsuper")" = "$count"
done
python3 "$d/qa/auth-revoke.py" "$d"
unset QA_WRONG_PASSWORD
"$node" "$d/qa/relay-fixture.mjs" "$src" "$d" "$b/psql"
echo FULL_PROJECTION_REGRESSION_PASS
