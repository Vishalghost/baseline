-- issues and issue_events (maintenance problems a tenant reports, and their timeline).
--
-- Sensitive: issues.triage holds the landlord's assessment (likely cause, fix, price estimate). A tenant
-- must NEVER read it. So tenants get NO select on issues or issue_events: they read through /api routes
-- (service_role) that strip the assessment. The landlord of the tenancy can read both tables directly.
-- Nobody writes through the Data API: reporting, status changes, messages and read flags go through /api,
-- which verifies the caller's session, role and membership first.
--
-- Why not a view for tenants? A security_invoker view applies the CALLER's policies on the base table, so with
-- no tenant policy it would be empty. A view without security_invoker would run as its owner and bypass RLS.
-- Neither can hide one column of a row for one role, so the server does the stripping.

create function public.issue_status_rank(s text) returns integer
  language sql immutable set search_path = ''
  as $$ select case s when 'NEW' then 0 when 'ACKNOWLEDGED' then 1 when 'FIXER_CALLED' then 2 when 'RESOLVED' then 3 end $$;

create table public.issues (
  id               uuid primary key default gen_random_uuid(),
  tenancy_id       uuid not null references public.tenancies(id) on delete cascade,
  reporter_id      text not null references auth."user"(id) on delete cascade,
  room             text not null check (char_length(btrim(room)) between 1 and 60),
  title            text not null check (char_length(btrim(title)) between 1 and 120),
  description      text not null default '' check (char_length(description) <= 2000),
  -- S3 key of the photo (a frames row of kind ISSUE_PHOTO), or null.
  photo_key        text check (photo_key is null or photo_key like 't/%'),
  status           text not null default 'NEW' check (status in ('NEW', 'ACKNOWLEDGED', 'FIXER_CALLED', 'RESOLVED')),
  -- { category, urgency, summary, trade, source, assessment: { severity, likelyCause, recommendedFix, quote } }.
  -- The assessment is landlord-only. The quote comes from price_items or the cited price tables, never a model.
  triage           jsonb not null check (
    jsonb_typeof(triage) = 'object'
    and triage ?& array['category', 'urgency', 'summary', 'trade', 'source', 'assessment']
    and triage->>'source' in ('rules', 'ai')
  ),
  read_by_landlord boolean not null default false,
  read_by_tenant   boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create index issues_tenancy_idx on public.issues (tenancy_id, created_at desc);
create index issues_reporter_idx on public.issues (reporter_id);

alter table public.issues enable row level security;

create policy "issues_select_landlord" on public.issues for select
  to authenticated using (
    tenancy_id in (select t.id from public.tenancies t where t.landlord_id = (select auth.uid()))
  );

grant select on public.issues to authenticated;

-- Status only moves forward (NEW, ACKNOWLEDGED, FIXER_CALLED, RESOLVED), whoever writes it.
create function public.issues_forward_only() returns trigger
  language plpgsql set search_path = ''
  as $$
begin
  if new.status is distinct from old.status
     and public.issue_status_rank(new.status) <= public.issue_status_rank(old.status) then
    raise exception 'An issue can only move forward.' using errcode = '23514';
  end if;
  if new.tenancy_id is distinct from old.tenancy_id or new.reporter_id is distinct from old.reporter_id then
    raise exception 'An issue cannot move to another tenancy or reporter.' using errcode = '23514';
  end if;
  new.updated_at = now();
  return new;
end;
$$;

create trigger issues_forward_only before update on public.issues
  for each row execute function public.issues_forward_only();

-- One row per timeline entry. Nothing from the assessment or a fixer's phone is ever stored here; a fixer is
-- recorded as a name and trade snapshot only.
create table public.issue_events (
  id           uuid primary key default gen_random_uuid(),
  issue_id     uuid not null references public.issues(id) on delete cascade,
  kind         text not null check (kind in ('REPORTED', 'STATUS', 'MESSAGE')),
  by_role      text not null check (by_role in ('landlord', 'tenant')),
  by_user_id   text not null references auth."user"(id) on delete cascade,
  by_name      text not null,
  status       text check (status in ('NEW', 'ACKNOWLEDGED', 'FIXER_CALLED', 'RESOLVED')),
  note         text check (note is null or char_length(note) <= 500),
  fixer_name   text check (fixer_name is null or char_length(fixer_name) <= 60),
  fixer_trade  text,
  body         text check (body is null or char_length(body) between 1 and 1000),
  created_at   timestamptz not null default now(),
  constraint issue_events_shape check (
    (kind = 'REPORTED' and status is null and body is null and fixer_name is null)
    or (kind = 'STATUS' and status is not null and body is null)
    or (kind = 'MESSAGE' and body is not null and status is null and note is null and fixer_name is null)
  ),
  constraint issue_events_fixer_pair check ((fixer_name is null) = (fixer_trade is null))
);

create index issue_events_issue_idx on public.issue_events (issue_id, created_at);

alter table public.issue_events enable row level security;

create policy "issue_events_select_landlord" on public.issue_events for select
  to authenticated using (
    issue_id in (
      select i.id from public.issues i
      where i.tenancy_id in (select t.id from public.tenancies t where t.landlord_id = (select auth.uid()))
    )
  );

grant select on public.issue_events to authenticated;
