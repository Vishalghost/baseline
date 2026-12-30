#!/usr/bin/env bash
# Proof for migrations/20261229100400_orphan_sweep.sql on a real Postgres.
# Usage (repo root, Git Bash): bash tests/unit/backend/orphan-sweep.db.sh <image-with-initdb-and-su>
# Starts its own throwaway container with no network; touches no other container. Exit 1 = a check failed.
set -u
export MSYS_NO_PATHCONV=1
IMG=${1:?image with initdb and psql}
C=orphan-pg-$$
docker run -d --rm --name "$C" --network none --entrypoint sleep "$IMG" 600 >/dev/null || exit 2
trap 'docker rm -f "$C" >/dev/null' EXIT
docker exec "$C" sh -c 'mkdir -p /tmp/q/m && chown -R postgres /tmp/q'
for f in migrations/*.sql; do docker exec -i "$C" sh -c "cat > /tmp/q/m/$(basename "$f")" < "$f"; done
docker exec -i "$C" sh -c 'cat > /tmp/q/run.sh' <<'INNER'
export PGHOST=/tmp/q PGUSER=postgres
initdb -D /tmp/q/data -A trust >/dev/null && pg_ctl -D /tmp/q/data -o "-k /tmp/q -c listen_addresses=" -l /tmp/q/log start >/dev/null
P() { psql -X -q -At -v ON_ERROR_STOP=1 "$@"; }
P -d postgres -c "create role anon; create role authenticated; create role service_role bypassrls" -c "create database t"
P -d t -c 'create schema auth; create table auth."user"(id text primary key); create function auth.uid() returns text language sql as $$select null::text$$' \
       -c 'grant usage on schema auth to authenticated, service_role'
for f in /tmp/q/m/*.sql; do P -d t -f "$f" >/dev/null || exit 2; done
T=10000000-0000-0000-0000-000000000000 I=20000000-0000-0000-0000-000000000000
P -d t >/dev/null <<SQL
insert into auth."user" values ('L');
insert into public.tenancies(id,landlord_id,tenant_email,address,country,currency,deposit_minor) values ('$T','L','a@b.co','x','IN','INR',100);
insert into public.inspections(id,tenancy_id,kind,recorder_id,captured_at,frame_count) values ('$I','$T','MOVE_OUT','L',now() - interval '1 hour',1);
SQL
fail=0
# as <role> <sql>: "ok:<output>" or "refused"
as() { if out=$(P -d t -c "set role $1" -c "$2" 2>&1); then echo "ok:$out"; else echo refused; fi; }
check() { if [ "$2" = "$3" ]; then echo "PASS $1"; else echo "FAIL $1: expected '$2', got '$3'"; fail=1; fi; }
CLAIM="update public.inspections set orphans_swept_at = now() where id = '$I' and orphans_swept_at is null and captured_at < now() - interval '10 minutes' returning 'claimed'"

check "a client cannot write the column" refused "$(as authenticated "update public.inspections set orphans_swept_at = now()")"
check "a client can read it (table-level select)" ok: "$(as authenticated "select orphans_swept_at from public.inspections")"

# Two sessions claiming at once: the first holds its row lock for 2 seconds, the second must get nothing.
printf 'begin;\nset local role service_role;\n%s;\nselect pg_sleep(2);\ncommit;\n' "$CLAIM" | P -d t > /tmp/q/first &
sleep 0.7; second=$(as service_role "$CLAIM"); wait
check "the first of two parallel claims wins" claimed "$(grep claimed /tmp/q/first)"
check "the second gets nothing" ok: "$second"

check "the claim can be released" ok: "$(as service_role "update public.inspections set orphans_swept_at = null where id = '$I'")"
check "and taken again" ok:claimed "$(as service_role "$CLAIM")"
for set in "frame_count = 2" "rooms = '{x}'" "captured_at = null" "recorder_id = recorder_id, kind = 'MOVE_IN'" "orphans_swept_at = null, frame_count = 2"; do
  check "a sealed inspection refuses: set $set" refused "$(as service_role "update public.inspections set $set where id = '$I'")"
done
exit $fail
INNER
docker exec "$C" su postgres -c "bash /tmp/q/run.sh"
