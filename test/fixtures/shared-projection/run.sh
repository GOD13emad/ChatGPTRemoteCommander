#!/usr/bin/env bash
# Synthetic only. Inputs are exact installed/extracted PG and immutable Core sources.
set -euo pipefail
b="$1"; src="$2"; d="$3"; node="$4"
export PGHOST="$d/socket" PGPORT=55432 PGDATABASE=postgres
p(){ "$b/psql" -X -v ON_ERROR_STOP=1 -Atq "$@"; }
"$node" "$d/qa/fixture.mjs" "$src" "$d"
p -f "$d/qa/schema.sql"
p -c "CREATE ROLE qa_projection_a NOLOGIN NOSUPERUSER NOBYPASSRLS; CREATE ROLE qa_projection_b NOLOGIN NOSUPERUSER NOBYPASSRLS; GRANT USAGE ON SCHEMA rc_projection TO qa_projection_a,qa_projection_b; GRANT EXECUTE ON FUNCTION rc_projection.ingest(uuid,bigint,text),rc_projection.cursor(uuid) TO qa_projection_a,qa_projection_b; INSERT INTO rc_projection.streams(stream_id) VALUES('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002'); INSERT INTO rc_projection.stream_acl VALUES('00000000-0000-4000-8000-000000000001','qa_projection_a'),('00000000-0000-4000-8000-000000000002','qa_projection_b');"
a=00000000-0000-4000-8000-000000000001
bstream=00000000-0000-4000-8000-000000000002
h1=$(awk 'NR==1{print $3}' "$d/events.tsv")
h2=$(awk 'NR==2{print $3}' "$d/events.tsv")
h3=$(awk 'NR==3{print $3}' "$d/events.tsv")
bad=$(printf 'f%.0s' {1..64})
as_a(){ p -c "SET SESSION AUTHORIZATION qa_projection_a; $1"; }
as_b(){ p -c "SET SESSION AUTHORIZATION qa_projection_b; $1"; }
deny(){ local expected="$1"; shift; if "$@" >"$d/negative" 2>&1; then echo UNEXPECTED_SUCCESS; return 1; fi; grep -q "$expected" "$d/negative"; }
test "$(as_a "SELECT rc_projection.cursor('$a')")" = 0
deny PROJECTION_SCOPE_DENIED as_b "SELECT rc_projection.cursor('$a')"
deny PROJECTION_SCOPE_DENIED as_a "SELECT rc_projection.ingest('$bstream',1,'$h1')"
deny 'permission denied' as_a "INSERT INTO rc_projection.events VALUES('$a',1,'$h1')"
deny PROJECTION_SEQUENCE_GAP as_a "SELECT rc_projection.ingest('$a',2,'$h2')"
# A disposable publisher exits after committed remote insert and before writing local ACK.
set +e
( as_a "SELECT rc_projection.ingest('$a',1,'$h1')" >/dev/null || exit 99; exit 73; echo 1 > "$d/ack" )
status=$?
set -e
test "$status" = 73; test ! -e "$d/ack"
test "$(as_a "SELECT rc_projection.cursor('$a')")" = 1
test "$(as_a "SELECT rc_projection.ingest('$a',1,'$h1')")" = REPLAY
echo 1 > "$d/ack"
deny PROJECTION_EVENT_CONFLICT as_a "SELECT rc_projection.ingest('$a',1,'$bad')"
test "$(as_a "SELECT rc_projection.cursor('$a')")" = 1
# Eight independent clients race for the same exact next event.
pids=()
for i in {1..8}; do ( as_a "SELECT rc_projection.ingest('$a',2,'$h2')" >"$d/race-$i" ) & pids+=("$!"); done
for pid in "${pids[@]}"; do wait "$pid"; done
test "$(grep -hxc INSERTED "$d"/race-* | awk '{s+=$1}END{print s}')" = 1
test "$(grep -hxc REPLAY "$d"/race-* | awk '{s+=$1}END{print s}')" = 7
test "$(as_a "SELECT rc_projection.ingest('$a',3,'$h3')")" = INSERTED
test "$(as_a "SELECT rc_projection.cursor('$a')")" = 3
test "$(as_b "SELECT rc_projection.cursor('$bstream')")" = 0
test "$(p -c "SELECT count(*) FROM rc_projection.events")" = 3
echo COMMIT_BEFORE_ACK_REPLAY_AND_CONCURRENT_INGEST_PASS
echo SCOPE_GAP_CONFLICT_AND_DIRECT_WRITE_NEGATIVES_PASS

