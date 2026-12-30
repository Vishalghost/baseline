-- The room of each sealed frame, so move-in and move-out photos can be paired. A NEW migration; applied ones stay
-- untouched.
--
-- The room arrives with the seal and is written by seal_inspection, in the same transaction, while the inspection
-- is still open. After captured_at is set, frames_locked_after_seal refuses any change, the room included.
--
-- Also fixes that trigger (100300): for every deleted frame it read auth."user" with the caller's rights, and the
-- platform gives service_role no SELECT there. So a seal that removed any frame failed with "permission denied for
-- table user". atomic-seal.db.sh missed it because it seals as a superuser.

-- Null for issue photos, for frames not yet sealed and for seals that gave no rooms. The limit is the API's.
alter table public.frames add column room text constraint frames_room_length check (char_length(room) between 1 and 60);

-- Replaced, not overloaded: two seal_inspection signatures could leave PostgREST unable to choose. p_frame_rooms
-- defaults to null, so a call with the four old arguments still finds this function.
drop function public.seal_inspection(uuid, text[], uuid[], timestamptz);

-- Seal: keep exactly p_keep, remove every other frame row, record each kept frame's room (p_frame_rooms is an
-- object of frame id to room name, or null), set captured_at. Returns the s3 keys of the removed rows; null when the
-- inspection is missing, already sealed, or a kept frame is not one of its rows.
create function public.seal_inspection(p_id uuid, p_rooms text[], p_keep uuid[], p_at timestamptz, p_frame_rooms jsonb default null)
  returns text[]
  language plpgsql set search_path = ''
  as $$
declare
  removed text[];
  kept integer;
begin
  perform 1 from public.inspections where id = p_id and captured_at is null for update;
  if not found then
    return null;
  end if;
  select count(*) into kept from public.frames where inspection_id = p_id and id = any(p_keep);
  if kept <> coalesce(cardinality(p_keep), 0) or kept < 1 then
    return null;
  end if;
  with gone as (
    delete from public.frames where inspection_id = p_id and not (id = any(p_keep)) returning s3_key
  )
  select coalesce(array_agg(s3_key), '{}') into removed from gone;
  -- Before captured_at is set: from then on the frames are locked.
  if p_frame_rooms is not null then
    update public.frames set room = p_frame_rooms ->> id::text where inspection_id = p_id;
  end if;
  update public.inspections
     set captured_at = p_at, frame_count = kept, rooms = p_rooms
   where id = p_id;
  return removed;
end;
$$;

revoke execute on function public.seal_inspection(uuid, text[], uuid[], timestamptz, jsonb) from public, anon, authenticated;

do $grants$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.seal_inspection(uuid, text[], uuid[], timestamptz, jsonb) to service_role;
  end if;
end
$grants$;

-- The same trigger as 100300, except that DELETE looks at the inspection first.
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
    -- Open, or the inspection is already gone (a cascade): nothing to protect.
    select captured_at into sealed_at from public.inspections where id = old.inspection_id for share;
    if sealed_at is null then
      return old;
    end if;
    -- Sealed. A parent already deleted means this row is going with it (ON DELETE CASCADE), so let it go. Only
    -- this path reads auth."user": a cascade runs as the table's owner, which may; service_role may not, and is
    -- refused either way.
    if not exists (select 1 from public.tenancies where id = old.tenancy_id)
       or not exists (select 1 from auth."user" where id = old.uploader_id) then
      return old;
    end if;
    raise exception 'This inspection is sealed, so its frames can no longer change.' using errcode = '23514';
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
