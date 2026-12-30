-- A NEW migration. Upload URLs per inspection go from 120 to 300: a page reload loses the client's frame ids, so
-- recording again asks for new URLs. The sealed maximum (frame_count <= 60) is unchanged. The server passes the same
-- number to register_frames.
alter table public.inspections drop constraint inspections_requested_frames_check;
alter table public.inspections add constraint inspections_requested_frames_check check (requested_frames between 0 and 300);
