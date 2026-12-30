-- Sweeping late uploads of a sealed inspection. A NEW migration; applied ones stay untouched.
--
-- A presigned PUT for a frame that the seal removed can still be used until it expires, leaving an object in S3 with
-- no frames row. /api deletes those once, after the URLs have expired, and records it here: the one conditional
-- update of orphans_swept_at is also the claim that stops two requests sweeping at the same time.
--
-- Clients cannot write the column: authenticated has SELECT only on inspections (and no write policy). They can
-- read it with the rest of their own row, which gives nothing away.
alter table public.inspections add column orphans_swept_at timestamptz;

-- A sealed inspection still never changes, except for this one bookkeeping column. Comparing the whole row minus
-- that column keeps every column added later frozen too.
create or replace function public.inspections_sealed_is_final() returns trigger
  language plpgsql set search_path = ''
  as $$
begin
  if old.captured_at is not null
     and (to_jsonb(new) - 'orphans_swept_at') is distinct from (to_jsonb(old) - 'orphans_swept_at') then
    raise exception 'This inspection is sealed.' using errcode = '23514';
  end if;
  return new;
end;
$$;
