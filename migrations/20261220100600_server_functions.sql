-- Small atomic helpers that /api calls as service_role (PostgREST cannot express `calls = calls + 1`).
-- They are SECURITY INVOKER, and nobody but service_role may execute them, so a signed-in user cannot call
-- them at /rest/rpc.

-- Claims one model call for the user today. True when the call is allowed (and counted), false at the cap.
create function public.bedrock_claim_call(p_user text, p_cap integer) returns boolean
  language plpgsql set search_path = ''
  as $$
declare
  claimed integer;
begin
  insert into public.bedrock_usage as u (user_id, day, calls)
  values (p_user, (now() at time zone 'utc')::date, 1)
  on conflict (user_id, day) do update set calls = u.calls + 1 where u.calls < p_cap
  returning u.calls into claimed;
  return claimed is not null;
end;
$$;

-- Reserves p_count frame uploads on an open inspection, up to p_max in total. Returns the new total, or null
-- when the inspection is sealed, missing, or the cap would be exceeded.
create function public.reserve_frames(p_inspection uuid, p_count integer, p_max integer) returns integer
  language plpgsql set search_path = ''
  as $$
declare
  total integer;
begin
  update public.inspections
     set requested_frames = requested_frames + p_count
   where id = p_inspection and captured_at is null and requested_frames + p_count <= p_max
  returning requested_frames into total;
  return total;
end;
$$;

revoke execute on function public.bedrock_claim_call(text, integer) from public, anon, authenticated;
revoke execute on function public.reserve_frames(uuid, integer, integer) from public, anon, authenticated;
