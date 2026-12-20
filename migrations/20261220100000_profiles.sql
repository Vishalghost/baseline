-- profiles: one row per sign-in user. Holds the role (landlord or tenant), the display name, the market
-- (country) and the user's own phone. Auth ids are `text` in Amplify Gen 3, so every user column is text.
--
-- Access: a user reads and creates only their own row. The role is chosen once, at the first sign-in, and can
-- never change: the update grant does not include `role`, and a trigger refuses a change from any caller
-- (service_role included).
create table public.profiles (
  user_id      text primary key references auth."user"(id) on delete cascade,
  role         text not null check (role in ('landlord', 'tenant')),
  display_name text not null check (char_length(btrim(display_name)) between 1 and 80),
  country      text not null default 'IN' check (country in ('IN', 'US')),
  -- E.164: +91 and ten digits (India), or +1 and a NANP number (US). Null until the person adds one.
  phone        text check (
    phone is null
    or (country = 'IN' and phone ~ '^\+91[0-9]{10}$')
    or (country = 'US' and phone ~ '^\+1[2-9][0-9]{2}[2-9][0-9]{6}$')
  ),
  created_at   timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "profiles_select_own" on public.profiles for select
  to authenticated using (user_id = (select auth.uid()));
create policy "profiles_insert_own" on public.profiles for insert
  to authenticated with check (user_id = (select auth.uid()));
create policy "profiles_update_own" on public.profiles for update
  to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

grant select on public.profiles to authenticated;
-- Column grants: `role` can be set on insert only, never updated.
grant insert (user_id, role, display_name, country, phone) on public.profiles to authenticated;
grant update (display_name, country, phone) on public.profiles to authenticated;

create function public.profiles_lock_role() returns trigger
  language plpgsql set search_path = ''
  as $$
begin
  if new.role is distinct from old.role then
    raise exception 'The role of a profile cannot be changed.' using errcode = '42501';
  end if;
  if new.user_id is distinct from old.user_id then
    raise exception 'The owner of a profile cannot be changed.' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger profiles_lock_role before update on public.profiles
  for each row execute function public.profiles_lock_role();

-- The caller's own role, for policies on other tables. Reads only the caller's own row, so it is safe to
-- expose; it is wrapped as (select public.my_role()) in policies so it runs once per statement.
create function public.my_role() returns text
  language sql stable set search_path = ''
  as $$ select p.role from public.profiles p where p.user_id = (select auth.uid()) $$;

revoke execute on function public.my_role() from public, anon;
grant execute on function public.my_role() to authenticated;
