-- tenancies and inspections.
--
-- A landlord reads and creates their own tenancies. The tenant reads the one row they are linked to.
-- Nobody changes a tenancy through the Data API after it is created: the tenant is bound by accepting an
-- invite and the report is issued, both through /api (server code, service_role).
create table public.tenancies (
  id            uuid primary key default gen_random_uuid(),
  landlord_id   text not null default auth.uid() references auth."user"(id) on delete cascade,
  -- Null until the tenant accepts the invite (set by /api/invites/accept).
  tenant_id     text references auth."user"(id) on delete set null,
  tenant_email  text not null check (char_length(tenant_email) <= 120 and tenant_email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
  -- The tenant's display name once they have joined; until then the invited email is shown.
  tenant_name   text,
  address       text not null check (char_length(btrim(address)) between 1 and 200),
  unit          text not null default '' check (char_length(unit) <= 60),
  country       text not null check (country in ('IN', 'US')),
  -- Two-letter US state code (50 states and DC); null for India.
  state         text,
  currency      text not null check (currency in ('INR', 'USD')),
  -- Minor units: paise for INR, cents for USD.
  deposit_minor bigint not null check (deposit_minor > 0 and deposit_minor <= 10000000000),
  status        text not null default 'ACTIVE' check (status in ('ACTIVE', 'MOVE_OUT_REVIEW', 'REPORT_ISSUED')),
  issued_at     timestamptz,
  created_at    timestamptz not null default now(),
  -- Currency follows country and is never converted. A state applies to the US only.
  constraint tenancies_market_check check (
    (country = 'IN' and currency = 'INR' and state is null)
    or (
      country = 'US' and currency = 'USD' and state in (
        'AL','AK','AZ','AR','CA','CO','CT','DE','DC','FL','GA','HI','ID','IL','IN','IA','KS','KY','LA','ME',
        'MD','MA','MI','MN','MS','MO','MT','NE','NV','NH','NJ','NM','NY','NC','ND','OH','OK','OR','PA','RI',
        'SC','SD','TN','TX','UT','VT','VA','WA','WV','WI','WY'
      )
    )
  ),
  constraint tenancies_issued_check check ((status = 'REPORT_ISSUED') = (issued_at is not null)),
  constraint tenancies_tenant_not_landlord check (tenant_id is null or tenant_id <> landlord_id)
);

create index tenancies_landlord_idx on public.tenancies (landlord_id);
create index tenancies_tenant_idx on public.tenancies (tenant_id);

alter table public.tenancies enable row level security;

create policy "tenancies_select_landlord" on public.tenancies for select
  to authenticated using (landlord_id = (select auth.uid()));
create policy "tenancies_select_tenant" on public.tenancies for select
  to authenticated using (tenant_id = (select auth.uid()));
-- Only a landlord creates a tenancy, as themselves, in the starting state.
create policy "tenancies_insert_landlord" on public.tenancies for insert
  to authenticated with check (
    landlord_id = (select auth.uid())
    and (select public.my_role()) = 'landlord'
    and tenant_id is null
    and status = 'ACTIVE'
  );

grant select on public.tenancies to authenticated;
grant insert (landlord_id, tenant_email, address, unit, country, state, currency, deposit_minor)
  on public.tenancies to authenticated;

-- One move-in and one move-out inspection per tenancy. Only the landlord records (the recorder), so a tenant
-- never writes here; /api creates both rows with the tenancy.
create table public.inspections (
  id               uuid primary key default gen_random_uuid(),
  tenancy_id       uuid not null references public.tenancies(id) on delete cascade,
  kind             text not null check (kind in ('MOVE_IN', 'MOVE_OUT')),
  recorder_id      text not null references auth."user"(id) on delete cascade,
  -- Null until sealed. A sealed inspection is read-only (enforced by the trigger below and by /api).
  captured_at      timestamptz,
  frame_count      integer not null default 0 check (frame_count between 0 and 60),
  -- Upload URLs handed out so far; the cap is 60 frames in total.
  requested_frames integer not null default 0 check (requested_frames between 0 and 60),
  rooms            text[] not null default '{}' check (cardinality(rooms) <= 20),
  created_at       timestamptz not null default now(),
  unique (tenancy_id, kind)
);

create index inspections_tenancy_idx on public.inspections (tenancy_id);

alter table public.inspections enable row level security;

create policy "inspections_select_landlord" on public.inspections for select
  to authenticated using (
    tenancy_id in (select t.id from public.tenancies t where t.landlord_id = (select auth.uid()))
  );
create policy "inspections_select_tenant" on public.inspections for select
  to authenticated using (
    tenancy_id in (select t.id from public.tenancies t where t.tenant_id = (select auth.uid()))
  );

grant select on public.inspections to authenticated;

-- A sealed inspection never changes again, whoever asks.
create function public.inspections_sealed_is_final() returns trigger
  language plpgsql set search_path = ''
  as $$
begin
  if old.captured_at is not null then
    raise exception 'This inspection is sealed.' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger inspections_sealed_is_final before update on public.inspections
  for each row execute function public.inspections_sealed_is_final();
