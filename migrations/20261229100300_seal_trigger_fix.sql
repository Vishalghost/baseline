-- Fixes to the frames_locked_after_seal trigger from 20261229100200_atomic_seal.sql (independent review, 2026-12-29).
-- A NEW migration; applied ones stay untouched.
--
-- 1. The old check was `... where captured_at is not null for share`. Under READ COMMITTED the WHERE is tested on
--    the snapshot first, so while a seal was still uncommitted the row looked open, was never locked, and a direct
--    write did not wait: a delete or update went through at once, and an insert landed in the sealed inspection.
--    Now the row is locked with no filter, which waits for a seal in progress, and captured_at is read afterwards
--    (Postgres re-reads the newest committed row after the wait).
-- 2. Cascades: the old trigger relied on the inspection's cascade running before the frames' own cascades. That
--    order follows foreign-key trigger creation order, which a dump and restore changes, so deleting a tenancy or an
--    account failed on a restored database. Now a delete is treated as a cascade when any parent the frame belongs
--    to (tenancy, uploader, inspection) is already gone in this transaction, whatever the order.
create or replace function public.frames_locked_after_seal() returns trigger
  language plpgsql set search_path = ''
  as $$
declare
  sealed_at timestamptz;
begin
  if tg_op = 'DELETE' then
    if old.inspection_id is null then
      return old;
    end if;
    -- A parent already deleted means this row is going with it (ON DELETE CASCADE), so let it go.
    if not exists (select 1 from public.tenancies where id = old.tenancy_id)
       or not exists (select 1 from auth."user" where id = old.uploader_id) then
      return old;
    end if;
    select captured_at into sealed_at from public.inspections where id = old.inspection_id for share;
    if sealed_at is not null then
      raise exception 'This inspection is sealed, so its frames can no longer change.' using errcode = '23514';
    end if;
    return old;
  end if;

  -- UPDATE: the inspection the row comes from must be open.
  if tg_op = 'UPDATE' and old.inspection_id is not null then
    select captured_at into sealed_at from public.inspections where id = old.inspection_id for share;
    if sealed_at is not null then
      raise exception 'This inspection is sealed, so its frames can no longer change.' using errcode = '23514';
    end if;
    if new.inspection_id is not distinct from old.inspection_id then
      return new;
    end if;
  end if;

  -- INSERT, or an UPDATE that moves the row: the inspection it goes to must be open.
  if new.inspection_id is not null then
    select captured_at into sealed_at from public.inspections where id = new.inspection_id for share;
    if sealed_at is not null then
      raise exception 'This inspection is sealed, so its frames can no longer change.' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
