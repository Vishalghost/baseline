-- Round 2 of the backend review: atomic issue-photo limits (N2) and a freeze trigger that lets a deleted price
-- item null its reference (N9). A NEW migration; applied ones stay untouched.

-- N1 + N2: claim one issue-photo upload slot, atomically.
-- Counts and inserts happen under one per-person advisory lock inside one transaction, so parallel requests cannot
-- all pass the count and then all insert (same idea as reserve_frames, which does it in a single UPDATE).
--   * unattached: this person's photos on this tenancy that are not attached to a report AND were created after
--     p_fresh_since (the server passes "now minus the URL lifetime plus a margin"). An abandoned upload stops
--     counting once its URL has expired, so it cannot lock a tenancy forever.
--   * day: this person's photos created since p_day_start (UTC midnight).
-- Returns 'OK' (the row was inserted), 'UNATTACHED' or 'DAY' (nothing was inserted).
create function public.claim_issue_photo(
  p_id uuid, p_tenancy uuid, p_user text, p_key text, p_content_type text, p_max_bytes integer,
  p_fresh_since timestamptz, p_day_start timestamptz, p_max_unattached integer, p_max_day integer
) returns text
  language plpgsql set search_path = ''
  as $$
declare
  open_count integer;
  day_count integer;
begin
  perform pg_advisory_xact_lock(hashtextextended('issue_photo:' || p_user, 0));
  select count(*) into open_count from public.frames
   where kind = 'ISSUE_PHOTO' and uploader_id = p_user and tenancy_id = p_tenancy
     and attached_at is null and created_at >= p_fresh_since;
  if open_count >= p_max_unattached then
    return 'UNATTACHED';
  end if;
  select count(*) into day_count from public.frames
   where kind = 'ISSUE_PHOTO' and uploader_id = p_user and created_at >= p_day_start;
  if day_count >= p_max_day then
    return 'DAY';
  end if;
  insert into public.frames (id, tenancy_id, kind, inspection_id, uploader_id, s3_key, content_type, max_bytes)
  values (p_id, p_tenancy, 'ISSUE_PHOTO', null, p_user, p_key, p_content_type, p_max_bytes);
  return 'OK';
end;
$$;

revoke execute on function public.claim_issue_photo(uuid, uuid, text, text, text, integer, timestamptz, timestamptz, integer, integer)
  from public, anon, authenticated;

-- N9: deleting a price item runs ON DELETE SET NULL on findings.price_item_id. The freeze trigger used to refuse
-- that once a report was issued, which blocked the delete. A finding keeps its price_label and amount_minor, so
-- the only thing allowed to change besides the dispute columns is price_item_id going to NULL. Everything else,
-- including pointing it at a different item, stays frozen.
create or replace function public.findings_frozen_after_report() returns trigger
  language plpgsql set search_path = ''
  as $$
begin
  if exists (select 1 from public.tenancies t where t.id = old.tenancy_id and t.status = 'REPORT_ISSUED')
     and (
       (to_jsonb(new) - 'dispute_reason' - 'disputed_at' - 'price_item_id')
         is distinct from (to_jsonb(old) - 'dispute_reason' - 'disputed_at' - 'price_item_id')
       or (new.price_item_id is distinct from old.price_item_id and new.price_item_id is not null)
     )
  then
    raise exception 'The report has been issued, so this finding can no longer change.' using errcode = '23514';
  end if;
  return new;
end;
$$;

do $grants$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.claim_issue_photo(uuid, uuid, text, text, text, integer, timestamptz, timestamptz, integer, integer) to service_role;
  end if;
end
$grants$;
