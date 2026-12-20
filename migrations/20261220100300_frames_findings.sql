-- frames (the S3 object registry) and findings.
--
-- frames holds one row per object the app asked to upload: inspection frames and issue photos. Rows are
-- written by /api when it hands out a presigned URL, so a key can only exist under a tenancy the caller
-- belongs to. Only the landlord of the tenancy can read the rows through the Data API; a tenant gets a
-- photo only through GET /api/photos/:id after a membership check.
--
-- findings are the AI's comparison results. A tenant NEVER reads this table (the report they see is built by
-- /api from confirmed items only). Only the landlord of the tenancy can read it, and nobody writes through
-- the Data API: confirm, reject, price and dispute go through /api, which checks the invariants.

create table public.frames (
  id            uuid primary key default gen_random_uuid(),
  tenancy_id    uuid not null references public.tenancies(id) on delete cascade,
  kind          text not null check (kind in ('FRAME', 'ISSUE_PHOTO')),
  -- Set for kind FRAME, null for an issue photo.
  inspection_id uuid references public.inspections(id) on delete cascade,
  uploader_id   text not null references auth."user"(id) on delete cascade,
  -- Always under t/<tenancy id>/ so a key can be tied to its tenancy without a lookup.
  s3_key        text not null unique check (s3_key like 't/%' and char_length(s3_key) <= 200),
  content_type  text not null check (content_type in ('image/jpeg', 'image/png', 'image/webp')),
  max_bytes     integer not null check (max_bytes between 1 and 5242880),
  -- Filled when an issue photo is attached to its issue (a photo can be attached once).
  attached_at   timestamptz,
  created_at    timestamptz not null default now(),
  constraint frames_inspection_for_frame check ((kind = 'FRAME') = (inspection_id is not null))
);

create index frames_tenancy_idx on public.frames (tenancy_id);
create index frames_inspection_idx on public.frames (inspection_id);
create index frames_uploader_idx on public.frames (uploader_id);

alter table public.frames enable row level security;

create policy "frames_select_landlord" on public.frames for select
  to authenticated using (
    tenancy_id in (select t.id from public.tenancies t where t.landlord_id = (select auth.uid()))
  );

grant select on public.frames to authenticated;

create table public.findings (
  id             uuid primary key default gen_random_uuid(),
  tenancy_id     uuid not null references public.tenancies(id) on delete cascade,
  room           text not null check (char_length(room) between 1 and 60),
  feature        text not null check (char_length(feature) between 1 and 120),
  verdict        text not null check (verdict in ('DAMAGE', 'NORMAL_WEAR', 'NOT_COMPARABLE')),
  reason         text not null check (char_length(reason) <= 1000),
  confidence     numeric(4, 3) not null check (confidence between 0 and 1),
  status         text not null default 'PENDING' check (status in ('PENDING', 'CONFIRMED', 'REJECTED')),
  scene          text not null check (scene in ('wall', 'floor', 'counter', 'window')),
  move_in_at     timestamptz not null,
  move_out_at    timestamptz not null,
  price_item_id  uuid references public.price_items(id) on delete set null,
  -- Copied from the price item when the landlord picks it. The AI never supplies a number.
  price_label    text,
  amount_minor   bigint not null default 0 check (amount_minor >= 0),
  -- What the AI first said, never edited: { verdict, reason, confidence }. A tenant sees it only on an item
  -- they dispute, through /api.
  ai_original    jsonb not null check (
    jsonb_typeof(ai_original) = 'object' and ai_original ?& array['verdict', 'reason', 'confidence']
  ),
  dispute_reason text check (dispute_reason is null or char_length(dispute_reason) between 1 and 1000),
  disputed_at    timestamptz,
  created_at     timestamptz not null default now(),
  constraint findings_confirmed_has_price check (status <> 'CONFIRMED' or price_label is not null),
  constraint findings_dispute_pair check ((dispute_reason is null) = (disputed_at is null)),
  constraint findings_dispute_only_confirmed check (dispute_reason is null or status = 'CONFIRMED')
);

create index findings_tenancy_idx on public.findings (tenancy_id);
create index findings_price_item_idx on public.findings (price_item_id);

alter table public.findings enable row level security;

create policy "findings_select_landlord" on public.findings for select
  to authenticated using (
    tenancy_id in (select t.id from public.tenancies t where t.landlord_id = (select auth.uid()))
  );

grant select on public.findings to authenticated;
