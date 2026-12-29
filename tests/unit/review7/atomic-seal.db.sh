#!/usr/bin/env bash
# Repro for migrations/20261229100200_atomic_seal.sql. Needs real Postgres (two sessions), so it is not a vitest test.
# Usage (repo root, Git Bash): bash tests/unit/review7/atomic-seal.db.sh <image-with-initdb-and-su>
# Starts its own throwaway container with no network; touches no other container. Exit 1 = bug present.
set -u
export MSYS_NO_PATHCONV=1
IMG=${1:?image with initdb, psql, pg_dump}
C=review7-pg-$$
docker run -d --rm --name "$C" --network none --entrypoint sleep "$IMG" 600 >/dev/null || exit 2
trap 'docker rm -f "$C" >/dev/null' EXIT
docker exec "$C" sh -c 'mkdir -p /tmp/q/m && chown -R postgres /tmp/q'
for f in migrations/*.sql; do docker exec -i "$C" sh -c "cat > /tmp/q/m/$(basename "$f")" < "$f"; done
docker exec -i "$C" sh -c 'cat > /tmp/q/run.sh' <<'INNER'
export PGHOST=/tmp/q PGUSER=postgres
initdb -D /tmp/q/data -A trust >/dev/null && pg_ctl -D /tmp/q/data -o "-k /tmp/q -c listen_addresses=" -l /tmp/q/log start >/dev/null
P() { psql -X -q -At -v ON_ERROR_STOP=1 "$@"; }
P -d postgres -c "create role anon; create role authenticated; create role service_role bypassrls" -c "create database t"
P -d t -c 'create schema auth; create table auth."user"(id text primary key); create function auth.uid() returns text language sql as $$select null::text$$'
for f in /tmp/q/m/*.sql; do P -d t -f "$f" >/dev/null || exit 2; done
T=10000000-0000-0000-0000-000000000000 I=20000000-0000-0000-0000-000000000000
cat > /tmp/q/fix.sql <<SQL
delete from public.tenancies; delete from auth."user";
insert into auth."user" values ('L');
insert into public.tenancies(id,landlord_id,tenant_email,address,country,currency,deposit_minor) values ('$T','L','a@b.co','x','IN','INR',100);
insert into public.inspections(id,tenancy_id,kind,recorder_id) values ('$I','$T','MOVE_OUT','L');
select public.register_frames('$I',120,(select jsonb_agg(jsonb_build_object('id','30000000-0000-0000-0000-00000000000'||n,'tenancy_id','$T','uploader_id','L','s3_key','t/k'||n,'content_type','image/jpeg','max_bytes',10)) from generate_series(1,3) n));
SQL
SEAL="select public.seal_inspection('$I','{K}','{30000000-0000-0000-0000-000000000001,30000000-0000-0000-0000-000000000002}',now())"
fail=0
state() { P -d t -c "select frame_count||'/'||(select count(*) from public.frames where inspection_id=i.id and max_bytes=10) from public.inspections i"; }
race() {
  P -d t -f /tmp/q/fix.sql >/dev/null
  printf 'begin;\n%s;\nselect pg_sleep(2);\ncommit;\n' "$SEAL" | P -d t >/dev/null &
  sleep 0.7; psql -X -q -d t -c "$2" >/dev/null 2>&1; wait
  got=$(state); if [ "$got" = 2/2 ]; then r=PASS; else r=FAIL; fail=1; fi
  echo "$r $1: expected frame_count/unchanged rows 2/2, got $got"
}
race "DELETE during seal" "delete from public.frames where s3_key='t/k1'"
race "UPDATE during seal" "update public.frames set max_bytes=999 where s3_key='t/k1'"
race "INSERT during seal" "insert into public.frames(tenancy_id,kind,inspection_id,uploader_id,s3_key,content_type,max_bytes) values ('$T','FRAME','$I','L','t/late','image/jpeg',10)"
P -d t -f /tmp/q/fix.sql >/dev/null; P -d t -c "$SEAL" >/dev/null
P -d postgres -c "create database r"; pg_dump -d t | psql -X -q -d r >/dev/null 2>&1
for q in 'delete from public.tenancies' 'delete from auth."user"'; do
  if out=$(psql -X -q -v ON_ERROR_STOP=1 -d r -c "begin; $q; rollback" 2>&1); then echo "PASS restored db: $q"; else echo "FAIL restored db: $q -> $(echo "$out" | head -1)"; fail=1; fi
done
exit $fail
INNER
docker exec "$C" su postgres -c "bash /tmp/q/run.sh"
