-- price_items and contacts: the landlord's private lists. A tenant never reads either: no policy gives them a
-- row, and the write policies below also require the landlord role, so a tenant cannot add rows of their own.

create table public.price_items (
  id         uuid primary key default gen_random_uuid(),
  owner_id   text not null default auth.uid() references auth."user"(id) on delete cascade,
  label      text not null check (char_length(btrim(label)) between 1 and 80),
  -- Minor units: paise for INR, cents for USD.
  unit_minor bigint not null check (unit_minor > 0 and unit_minor <= 1000000000),
  currency   text not null check (currency in ('INR', 'USD')),
  created_at timestamptz not null default now(),
  unique (owner_id, label)
);

create index price_items_owner_idx on public.price_items (owner_id);

alter table public.price_items enable row level security;

create policy "price_items_select_own" on public.price_items for select
  to authenticated using (owner_id = (select auth.uid()));
create policy "price_items_insert_own" on public.price_items for insert
  to authenticated with check (owner_id = (select auth.uid()) and (select public.my_role()) = 'landlord');
create policy "price_items_update_own" on public.price_items for update
  to authenticated using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()) and (select public.my_role()) = 'landlord');
create policy "price_items_delete_own" on public.price_items for delete
  to authenticated using (owner_id = (select auth.uid()));

grant select, delete on public.price_items to authenticated;
grant insert (owner_id, label, unit_minor, currency) on public.price_items to authenticated;
grant update (label, unit_minor, currency) on public.price_items to authenticated;

-- A tradesperson the landlord keeps on file. The phone is stored as E.164 and matches the contact's country.
create table public.contacts (
  id         uuid primary key default gen_random_uuid(),
  owner_id   text not null default auth.uid() references auth."user"(id) on delete cascade,
  name       text not null check (char_length(btrim(name)) between 1 and 60),
  trade      text not null check (trade in (
    'plumber', 'electrician', 'carpenter', 'pest control', 'appliance technician', 'gas technician', 'cleaner', 'handyman'
  )),
  country    text not null check (country in ('IN', 'US')),
  phone      text not null,
  created_at timestamptz not null default now(),
  constraint contacts_phone_check check (
    (country = 'IN' and phone ~ '^\+91[0-9]{10}$')
    or (country = 'US' and phone ~ '^\+1[2-9][0-9]{2}[2-9][0-9]{6}$')
  )
);

create index contacts_owner_idx on public.contacts (owner_id);

alter table public.contacts enable row level security;

create policy "contacts_select_own" on public.contacts for select
  to authenticated using (owner_id = (select auth.uid()));
create policy "contacts_insert_own" on public.contacts for insert
  to authenticated with check (owner_id = (select auth.uid()) and (select public.my_role()) = 'landlord');
create policy "contacts_update_own" on public.contacts for update
  to authenticated using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()) and (select public.my_role()) = 'landlord');
create policy "contacts_delete_own" on public.contacts for delete
  to authenticated using (owner_id = (select auth.uid()));

grant select, delete on public.contacts to authenticated;
grant insert (owner_id, name, trade, country, phone) on public.contacts to authenticated;
grant update (name, trade, country, phone) on public.contacts to authenticated;
