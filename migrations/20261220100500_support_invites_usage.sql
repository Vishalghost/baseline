-- support_tickets (either role, own rows), invites (server only) and bedrock_usage (server only).

create table public.support_tickets (
  id         uuid primary key default gen_random_uuid(),
  owner_id   text not null default auth.uid() references auth."user"(id) on delete cascade,
  role       text not null check (role in ('landlord', 'tenant')),
  subject    text not null check (char_length(subject) between 3 and 120),
  message    text not null check (char_length(message) between 1 and 2000),
  status     text not null default 'OPEN' check (status in ('OPEN', 'ANSWERED')),
  created_at timestamptz not null default now()
);

create index support_tickets_owner_idx on public.support_tickets (owner_id, created_at desc);

alter table public.support_tickets enable row level security;

create policy "support_tickets_select_own" on public.support_tickets for select
  to authenticated using (owner_id = (select auth.uid()));
-- A person files a ticket as themselves, in their own role, and it starts OPEN. Support staff answer through
-- the CLI or a service_role script (status ANSWERED), never from the app.
create policy "support_tickets_insert_own" on public.support_tickets for insert
  to authenticated with check (
    owner_id = (select auth.uid()) and role = (select public.my_role()) and status = 'OPEN'
  );

grant select on public.support_tickets to authenticated;
grant insert (owner_id, role, subject, message) on public.support_tickets to authenticated;

-- invites: a landlord's link that lets a tenant join a tenancy. Only the SHA-256 of the token is stored.
-- No grants and no policies for anon or authenticated: only /api (service_role) reads or writes it.
create table public.invites (
  id          uuid primary key default gen_random_uuid(),
  tenancy_id  uuid not null references public.tenancies(id) on delete cascade,
  token_hash  text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  created_by  text not null references auth."user"(id) on delete cascade,
  expires_at  timestamptz not null,
  accepted_by text references auth."user"(id) on delete set null,
  accepted_at timestamptz,
  created_at  timestamptz not null default now()
);

create index invites_tenancy_idx on public.invites (tenancy_id);

alter table public.invites enable row level security;

-- bedrock_usage: calls to the model per user per day, for the daily cap. Server only, same as invites.
create table public.bedrock_usage (
  user_id text not null references auth."user"(id) on delete cascade,
  day     date not null,
  calls   integer not null default 0 check (calls >= 0),
  primary key (user_id, day)
);

alter table public.bedrock_usage enable row level security;
