#!/usr/bin/env bash
# Proof for migrations/20261229100500_frame_room.sql on a real Postgres.
# Usage (repo root, Git Bash): bash tests/unit/backend/frame-room.db.sh <image-with-initdb-and-su>
# Starts its own throwaway container with no network; touches no other container. Exit 1 = a check failed.
set -u
export MSYS_NO_PATHCONV=1
IMG=${1:?image with initdb and psql}
C=frameroom-pg-$$
docker run -d --rm --name "$C" --network none --entrypoint sleep "$IMG" 600 >/dev/null || exit 2
trap 'docker rm -f "$C" >/dev/null' EXIT
docker exec "$C" sh -c 'mkdir -p /tmp/q/m && chown -R postgres /tmp/q'
for f in migrations/*.sql; do docker exec -i "$C" sh -c "cat > /tmp/q/m/$(basename "$f")" < "$f"; done
docker exec -i "$C" sh -c 'cat > /tmp/q/run.sh' <<'INNER'
export PGHOST=/tmp/q PGUSER=postgres
initdb -D /tmp/q/data -A trust >/dev/null && pg_ctl -D /tmp/q/data -o "-k /tmp/q -c listen_addresses=" -l /tmp/q/log start >/dev/null
P() { psql -X -q -At -v ON_ERROR_STOP=1 "$@"; }
P -d postgres -c "create role anon; create role authenticated; create role service_role bypassrls" -c "create database t"
# The platform's rights (read from the local image's bootstrap): migrations run as amplify_admin, which may read and
# reference auth."user"; service_role gets USAGE on schema auth and nothing on that table.
P -d t -c 'create schema auth; create table auth."user"(id text primary key); create function auth.uid() returns text language sql as $$select null::text$$' \
       -c 'create role amplify_admin; grant create, usage on schema public to amplify_admin' \
       -c 'grant usage on schema auth to authenticated, service_role, amplify_admin' \
       -c 'grant select (id), references (id) on auth."user" to amplify_admin'
for f in /tmp/q/m/*.sql; do P -d t -c "set role amplify_admin" -f "$f" >/dev/null || exit 2; done
T=10000000-0000-0000-0000-000000000000 I=20000000-0000-0000-0000-000000000000
F=30000000-0000-0000-0000-00000000000
cat > /tmp/q/fix.sql <<SQL
delete from public.tenancies; delete from auth."user";
insert into auth."user" values ('L');
insert into public.tenancies(id,landlord_id,tenant_email,address,country,currency,deposit_minor) values ('$T','L','a@b.co','x','IN','INR',100);
insert into public.inspections(id,tenancy_id,kind,recorder_id) values ('$I','$T','MOVE_OUT','L');
select public.register_frames('$I',120,(select jsonb_agg(jsonb_build_object('id','$F'||n,'tenancy_id','$T','uploader_id','L','s3_key','t/k'||n,'content_type','image/jpeg','max_bytes',10)) from generate_series(1,3) n));
SQL
reset() { P -d t -f /tmp/q/fix.sql >/dev/null; }
fail=0
as() { if out=$(P -d t -c "set role $1" -c "$2" 2>&1); then echo "ok:$out"; else echo refused; fi; }
check() { if [ "$2" = "$3" ]; then echo "PASS $1"; else echo "FAIL $1: expected '$2', got '$3'"; fail=1; fi; }
rows() { P -d t -c "select string_agg(s3_key||'='||coalesce(room,'-'), ' ' order by s3_key) from public.frames"; }
ARGS="'$I', '{Kitchen,Bedroom}', '{${F}1,${F}2}', now()"
ROOMS="'{\"${F}1\":\"Kitchen\",\"${F}2\":\"Bedroom\",\"${F}3\":\"Kitchen\"}'"

check "there is exactly one seal_inspection" 1 "$(P -d t -c "select count(*) from pg_proc where proname = 'seal_inspection'")"
reset
check "a client cannot call it" refused "$(as authenticated "select public.seal_inspection($ARGS, $ROOMS)")"
check "service_role seals and gets the removed key" 'ok:{t/k3}' "$(as service_role "select public.seal_inspection($ARGS, $ROOMS)")"
check "each kept frame has its room" "t/k1=Kitchen t/k2=Bedroom" "$(rows)"
check "the room is locked after the seal" refused "$(as service_role "update public.frames set room = 'Bedroom' where s3_key = 't/k1'")"
check "so is clearing it" refused "$(as service_role "update public.frames set room = null")"
check "the rooms survived both attempts" "t/k1=Kitchen t/k2=Bedroom" "$(rows)"
check "a sealed frame cannot be deleted by the server" refused "$(as service_role "delete from public.frames")"
if out=$(P -d t -c "delete from public.frames" 2>&1); then got=deleted; else got=$(echo "$out" | grep -o 'This inspection is sealed' | head -1); fi
check "nor by a role that may read accounts" "This inspection is sealed" "$got"
check "deleting the tenancy still cascades" ok: "$(as service_role "delete from public.tenancies")"
check "and leaves no frames" 0 "$(P -d t -c "select count(*) from public.frames")"
reset
as service_role "select public.seal_inspection($ARGS, $ROOMS)" >/dev/null
P -d t -c 'delete from auth."user"' >/dev/null
check "deleting the account still cascades" 0 "$(P -d t -c "select count(*) from public.frames")"

reset
check "the four-argument call still works" 'ok:{t/k3}' "$(as service_role "select public.seal_inspection($ARGS)")"
check "and records no room" "t/k1=- t/k2=-" "$(rows)"

reset
check "a room over 60 characters is refused" refused "$(as service_role "select public.seal_inspection($ARGS, jsonb_build_object('${F}1', repeat('x', 61)))")"
check "and the whole seal is rolled back" "t/k1=- t/k2=- t/k3=-/open" "$(rows)/$(P -d t -c "select case when captured_at is null then 'open' else 'sealed' end from public.inspections")"
check "an empty room is refused" refused "$(as service_role "select public.seal_inspection($ARGS, jsonb_build_object('${F}1', ''))")"
check "60 characters are accepted" 'ok:{t/k3}' "$(as service_role "select public.seal_inspection($ARGS, jsonb_build_object('${F}1', repeat('x', 60)))")"
# 20261229100600: 300 URLs per inspection, and no more.
reset
MORE="select public.register_frames('$I',1000,(select jsonb_agg(jsonb_build_object('id',gen_random_uuid(),'tenancy_id','$T','uploader_id','L','s3_key','t/m'||n,'content_type','image/jpeg','max_bytes',10)) from generate_series(1,N) n))"
check "300 URLs can be registered" ok:300 "$(as service_role "${MORE/,N)/,297)}")"
check "the 301st is refused by the constraint" refused "$(as service_role "${MORE/,N)/,1)}")"
exit $fail
INNER
docker exec "$C" su postgres -c "bash /tmp/q/run.sh"
