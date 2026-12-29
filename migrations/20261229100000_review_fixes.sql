-- Fixes from the independent backend review (BE-02, BE-11, BE-12, the global Bedrock cap, service_role grants).
-- A NEW migration: the earlier ones were already applied and stay untouched.

-- BE-02: upload URLs handed out per inspection may exceed the sealed maximum of 60, so a lost upload can be
-- re-requested without a failed seal wedging the inspection. The sealed maximum (frame_count <= 60) is unchanged
-- and /api refuses to seal more than 60 stored frames.
alter table public.inspections drop constraint inspections_requested_frames_check;
alter table public.inspections add constraint inspections_requested_frames_check check (requested_frames between 0 and 120);

-- Global daily model-call counter. Server only (RLS on, no policy, no grant to anon or authenticated).
create table public.bedrock_usage_global (
  day   date primary key,
  calls integer not null default 0 check (calls >= 0)
);
alter table public.bedrock_usage_global enable row level security;

-- BE-11 and the global cap. One call = one transaction, so the two counters cannot drift:
--   * a cap below 1 is false BEFORE anything is inserted (cap 0 used to let the first call through, because the
--     insert path never looked at p_cap);
--   * the user's counter is claimed first; if the global cap is already reached, that claim is taken back and
--     the answer is false with nothing counted.
drop function public.bedrock_claim_call(text, integer);
create function public.bedrock_claim_call(p_user text, p_cap integer, p_global_cap integer) returns boolean
  language plpgsql set search_path = ''
  as $$
declare
  d date := (now() at time zone 'utc')::date;
  user_calls integer;
  global_calls integer;
begin
  if p_cap < 1 or p_global_cap < 1 then
    return false;
  end if;
  insert into public.bedrock_usage as b (user_id, day, calls)
  values (p_user, d, 1)
  on conflict (user_id, day) do update set calls = b.calls + 1 where b.calls < p_cap
  returning b.calls into user_calls;
  if user_calls is null then
    return false;
  end if;
  insert into public.bedrock_usage_global as g (day, calls)
  values (d, 1)
  on conflict (day) do update set calls = g.calls + 1 where g.calls < p_global_cap
  returning g.calls into global_calls;
  if global_calls is null then
    update public.bedrock_usage set calls = calls - 1 where user_id = p_user and day = d;
    return false;
  end if;
  return true;
end;
$$;

-- BE-12: once the report is issued, a finding is frozen. The only change still allowed is the tenant's dispute
-- (dispute_reason and disputed_at). Everything else, the status, the price and the amount included, is refused
-- whoever asks, service_role too.
create function public.findings_frozen_after_report() returns trigger
  language plpgsql set search_path = ''
  as $$
begin
  if exists (select 1 from public.tenancies t where t.id = old.tenancy_id and t.status = 'REPORT_ISSUED')
     and (to_jsonb(new) - 'dispute_reason' - 'disputed_at') is distinct from (to_jsonb(old) - 'dispute_reason' - 'disputed_at')
  then
    raise exception 'The report has been issued, so this finding can no longer change.' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger findings_frozen_after_report before update on public.findings
  for each row execute function public.findings_frozen_after_report();

-- BE-12: check and update in ONE statement. The tenancy row is locked FOR SHARE while the finding is updated, so
-- "issue the report" cannot slip in between the check and the write. Returns the row, or nothing when the report
-- was already issued (the route turns that into a 409). The patch carries only the columns to change.
create function public.update_finding_if_open(p_id uuid, p_patch jsonb) returns setof public.findings
  language sql set search_path = ''
  as $$
  update public.findings f set
    status        = case when p_patch ? 'status' then p_patch ->> 'status' else f.status end,
    price_item_id = case when p_patch ? 'price_item_id' then (p_patch ->> 'price_item_id')::uuid else f.price_item_id end,
    price_label   = case when p_patch ? 'price_label' then p_patch ->> 'price_label' else f.price_label end,
    amount_minor  = case when p_patch ? 'amount_minor' then (p_patch ->> 'amount_minor')::bigint else f.amount_minor end
  where f.id = p_id
    and exists (
      select 1 from public.tenancies t
      where t.id = f.tenancy_id and t.status <> 'REPORT_ISSUED'
      for share of t
    )
  returning f.*;
$$;

-- Nobody but the server calls these.
revoke execute on function public.bedrock_claim_call(text, integer, integer) from public, anon, authenticated;
revoke execute on function public.update_finding_if_open(uuid, jsonb) from public, anon, authenticated;
revoke execute on function public.findings_frozen_after_report() from public, anon, authenticated;

-- service_role: explicit grants for every table and function /api uses, so it does not depend on defaults.
-- (service_role bypasses RLS; these grants only make the privileges explicit and reviewable.) Guarded so the
-- migration also runs where the role is not present.
do $grants$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant usage on schema public to service_role;
    grant select, insert, update, delete on
      public.profiles, public.tenancies, public.inspections, public.price_items, public.contacts, public.frames,
      public.findings, public.issues, public.issue_events, public.support_tickets, public.invites,
      public.bedrock_usage, public.bedrock_usage_global
      to service_role;
    grant execute on function public.bedrock_claim_call(text, integer, integer) to service_role;
    grant execute on function public.reserve_frames(uuid, integer, integer) to service_role;
    grant execute on function public.update_finding_if_open(uuid, jsonb) to service_role;
  end if;
end
$grants$;
