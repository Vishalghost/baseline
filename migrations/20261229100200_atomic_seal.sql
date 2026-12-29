-- Sealing an inspection, made atomic (automated security review of commit 8b7e88e). A NEW migration; applied ones
-- stay untouched.
--
-- Before: the server listed the frames, checked each one in S3 (slow), deleted the ones it was dropping, and only
-- then set captured_at. Two things could happen in that gap:
--   1. a frame registered after the list but before the seal was sealed into the inspection without being checked;
--   2. a second, losing seal could delete frame rows of an inspection the first seal had just sealed.
-- Now the database decides: seal_inspection locks the inspection row, refuses if it is already sealed, keeps
-- exactly the frames the server checked (removing every other row of that inspection, late ones included), and
-- sets captured_at, all in one transaction. The server deletes S3 objects only after that has committed.
-- register_frames reserves and inserts in one call, and a trigger refuses any change to the frames of a sealed
-- inspection, whoever asks.

-- Reserve p_rows' frames on an open inspection (at most p_max URLs in total) and insert them, in one transaction.
-- The inspection row is locked first, so this waits for a seal in progress and then sees it sealed.
-- Returns the new requested total, or null (nothing inserted) when the inspection is sealed, missing or over budget.
create function public.register_frames(p_inspection uuid, p_max integer, p_rows jsonb) returns integer
  language plpgsql set search_path = ''
  as $$
declare
  n integer := jsonb_array_length(p_rows);
  total integer;
begin
  update public.inspections
     set requested_frames = requested_frames + n
   where id = p_inspection and captured_at is null and requested_frames + n <= p_max
  returning requested_frames into total;
  if total is null then
    return null;
  end if;
  insert into public.frames (id, tenancy_id, kind, inspection_id, uploader_id, s3_key, content_type, max_bytes)
  select r.id, r.tenancy_id, 'FRAME', p_inspection, r.uploader_id, r.s3_key, r.content_type, r.max_bytes
    from jsonb_to_recordset(p_rows)
      as r(id uuid, tenancy_id uuid, uploader_id text, s3_key text, content_type text, max_bytes integer);
  return total;
end;
$$;

-- Seal: keep exactly p_keep (the frames the server found complete in S3), remove every other frame row of the
-- inspection, set captured_at. Returns the s3 keys of the removed rows, so the server can delete those objects
-- after this commits; null when the inspection is missing, already sealed, or a kept frame is not one of its rows.
create function public.seal_inspection(p_id uuid, p_rooms text[], p_keep uuid[], p_at timestamptz) returns text[]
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
  update public.inspections
     set captured_at = p_at, frame_count = kept, rooms = p_rooms
   where id = p_id;
  return removed;
end;
$$;

-- A sealed inspection's frames are evidence: no row may be added, changed or removed. The check locks the
-- inspection row (FOR SHARE), so a write that races a seal waits for it and then sees captured_at set.
-- Cascades still work: when a tenancy or inspection is deleted, the parent row is already gone when this runs,
-- so the check finds nothing to protect.
create function public.frames_locked_after_seal() returns trigger
  language plpgsql set search_path = ''
  as $$
declare
  insp uuid := case when tg_op = 'DELETE' then old.inspection_id else new.inspection_id end;
begin
  if tg_op = 'UPDATE' and old.inspection_id is distinct from new.inspection_id and old.inspection_id is not null then
    perform 1 from public.inspections where id = old.inspection_id and captured_at is not null for share;
    if found then
      raise exception 'This inspection is sealed, so its frames can no longer change.' using errcode = '23514';
    end if;
  end if;
  if insp is not null then
    perform 1 from public.inspections where id = insp and captured_at is not null for share;
    if found then
      raise exception 'This inspection is sealed, so its frames can no longer change.' using errcode = '23514';
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

create trigger frames_locked_after_seal before insert or update or delete on public.frames
  for each row execute function public.frames_locked_after_seal();

revoke execute on function public.register_frames(uuid, integer, jsonb) from public, anon, authenticated;
revoke execute on function public.seal_inspection(uuid, text[], uuid[], timestamptz) from public, anon, authenticated;

do $grants$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.register_frames(uuid, integer, jsonb) to service_role;
    grant execute on function public.seal_inspection(uuid, text[], uuid[], timestamptz) to service_role;
  end if;
end
$grants$;
