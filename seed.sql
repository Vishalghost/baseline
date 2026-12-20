-- Demo data for the LOCAL stack only (`aws amplifygen3 local backend seed`; `deploy` never runs this file).
-- It mirrors the demo data in src/lib/api.ts: India (Ananya, Vikram, Rohan, Priya, Kavya, Imran) and the US
-- (Maria Alvarez and Jordan Lee in Austin, TX). Every name and number is fictional; US phones are in the
-- reserved 555-01xx range.
--
-- The users must exist first: scripts/local/seed-local.ps1 creates them (password from a variable, never in
-- this file) and then runs this seed. If a user is missing nothing is seeded, and a re-run adds nothing twice.
do $seed$
declare
  u_ananya text; u_vikram text; u_rohan text; u_priya text; u_kavya text; u_imran text; u_maria text; u_jordan text;
begin
  select id into u_ananya from auth."user" where email = 'ananya@demo.baseline.example';
  select id into u_vikram from auth."user" where email = 'vikram@demo.baseline.example';
  select id into u_rohan  from auth."user" where email = 'rohan@demo.baseline.example';
  select id into u_priya  from auth."user" where email = 'priya@demo.baseline.example';
  select id into u_kavya  from auth."user" where email = 'kavya@demo.baseline.example';
  select id into u_imran  from auth."user" where email = 'imran@demo.baseline.example';
  select id into u_maria  from auth."user" where email = 'maria@demo.baseline.example';
  select id into u_jordan from auth."user" where email = 'jordan@demo.baseline.example';

  if u_ananya is null or u_vikram is null or u_rohan is null or u_priya is null or u_kavya is null
     or u_imran is null or u_maria is null or u_jordan is null then
    raise notice 'Demo users are missing; run scripts/local/seed-local.ps1, which creates them first. Nothing seeded.';
    return;
  end if;

  insert into public.profiles (user_id, role, display_name, country, phone) values
    (u_ananya, 'landlord', 'Ananya Rao',    'IN', '+919845012345'),
    (u_vikram, 'landlord', 'Vikram Menon',  'IN', '+919741012345'),
    (u_maria,  'landlord', 'Maria Alvarez', 'US', '+15125550134'),
    (u_rohan,  'tenant',   'Rohan Mehta',   'IN', null),
    (u_priya,  'tenant',   'Priya Raman',   'IN', null),
    (u_kavya,  'tenant',   'Kavya Iyer',    'IN', null),
    (u_imran,  'tenant',   'Imran Sheikh',  'IN', null),
    (u_jordan, 'tenant',   'Jordan Lee',    'US', null)
  on conflict (user_id) do nothing;

  -- Price lists. Amounts are minor units: 350000 paise is Rs 3,500.00; 15000 cents is $150.00.
  insert into public.price_items (id, owner_id, label, unit_minor, currency) values
    ('11111111-0000-4000-8000-000000000001', u_ananya, 'Repaint wall section',       350000, 'INR'),
    ('11111111-0000-4000-8000-000000000002', u_ananya, 'Carpet / rug cleaning',      180000, 'INR'),
    ('11111111-0000-4000-8000-000000000003', u_ananya, 'Counter surface repair',     450000, 'INR'),
    ('11111111-0000-4000-8000-000000000004', u_ananya, 'Deep cleaning, per room',    250000, 'INR'),
    ('11111111-0000-4000-8000-000000000005', u_ananya, 'Tile replacement, per tile', 120000, 'INR'),
    ('11111111-0000-4000-8000-000000000006', u_ananya, 'Switchboard repair',          80000, 'INR'),
    ('11111111-0000-4000-8000-000000000009', u_vikram, 'Chimney and hob deep clean', 220000, 'INR'),
    ('11111111-0000-4000-8000-000000000010', u_maria,  'Repaint wall section',        15000, 'USD'),
    ('11111111-0000-4000-8000-000000000011', u_maria,  'Carpet cleaning, per room',   12500, 'USD'),
    ('11111111-0000-4000-8000-000000000012', u_maria,  'Faucet or fixture repair',    17500, 'USD'),
    ('11111111-0000-4000-8000-000000000013', u_maria,  'HVAC service call',           14500, 'USD'),
    ('11111111-0000-4000-8000-000000000014', u_maria,  'Deep cleaning, per room',     11000, 'USD')
  on conflict do nothing;

  -- The landlords' own tradespeople. A tenant never sees these, or their phones.
  insert into public.contacts (id, owner_id, name, trade, country, phone) values
    ('22222222-0000-4000-8000-000000000001', u_ananya, 'Suresh Kulkarni',    'plumber',              'IN', '+919845001234'),
    ('22222222-0000-4000-8000-000000000002', u_ananya, 'Manjunath Gowda',    'electrician',          'IN', '+919886002345'),
    ('22222222-0000-4000-8000-000000000003', u_ananya, 'Ibrahim Khan',       'carpenter',            'IN', '+919880003456'),
    ('22222222-0000-4000-8000-000000000004', u_ananya, 'Lakshmi Pest Care',  'pest control',         'IN', '+919902004521'),
    ('22222222-0000-4000-8000-000000000005', u_vikram, 'Ramesh Naik',        'appliance technician', 'IN', '+919741005678'),
    ('22222222-0000-4000-8000-000000000006', u_maria,  'Lone Star Plumbing', 'plumber',              'US', '+15125550142'),
    ('22222222-0000-4000-8000-000000000007', u_maria,  'Cool Breeze HVAC',   'appliance technician', 'US', '+15125550157'),
    ('22222222-0000-4000-8000-000000000008', u_maria,  'Dale Whitaker',      'handyman',             'US', '+15125550163')
  on conflict do nothing;

  -- Tenancies (t-1 .. t-6 of the mock).
  insert into public.tenancies
    (id, landlord_id, tenant_id, tenant_email, tenant_name, address, unit, country, state, currency, deposit_minor, status, issued_at)
  values
    ('33333333-0000-4000-8000-000000000001', u_ananya, u_rohan,  'rohan@demo.baseline.example',  'Rohan Mehta',
     'Prestige Lakeside, Whitefield, Bengaluru 560066', 'Flat 4B', 'IN', null, 'INR', 15000000, 'REPORT_ISSUED', '2026-12-05T12:00:00Z'),
    ('33333333-0000-4000-8000-000000000002', u_ananya, u_priya,  'priya@demo.baseline.example',  'Priya Raman',
     'Sobha Dream Acres, Panathur, Bengaluru 560103', 'Flat 1A', 'IN', null, 'INR', 12000000, 'MOVE_OUT_REVIEW', null),
    ('33333333-0000-4000-8000-000000000003', u_vikram, u_imran,  'imran@demo.baseline.example',  'Imran Sheikh',
     'Brigade Gateway, Rajajinagar, Bengaluru 560055', 'Flat 2C', 'IN', null, 'INR', 9000000, 'MOVE_OUT_REVIEW', null),
    ('33333333-0000-4000-8000-000000000004', u_vikram, u_imran,  'imran@demo.baseline.example',  'Imran Sheikh',
     'Embassy Springs, Devanahalli, Bengaluru 562110', 'Flat 4D', 'IN', null, 'INR', 6000000, 'ACTIVE', null),
    ('33333333-0000-4000-8000-000000000005', u_ananya, u_kavya,  'kavya@demo.baseline.example',  'Kavya Iyer',
     'Prestige Shantiniketan, Whitefield, Bengaluru 560048', 'Flat 11A', 'IN', null, 'INR', 12000000, 'ACTIVE', null),
    ('33333333-0000-4000-8000-000000000006', u_maria,  u_jordan, 'jordan@demo.baseline.example', 'Jordan Lee',
     '1204 Barton Springs Rd, Austin, TX 78704', 'Unit 210', 'US', 'TX', 'USD', 180000, 'ACTIVE', null)
  on conflict do nothing;

  insert into public.inspections (id, tenancy_id, kind, recorder_id, captured_at, frame_count, requested_frames, rooms) values
    ('44444444-0000-4000-8000-000000000011', '33333333-0000-4000-8000-000000000001', 'MOVE_IN',  u_ananya, '2026-01-04T16:20:00Z', 46, 46, '{"Living room","Kitchen","Bedroom","Bathroom"}'),
    ('44444444-0000-4000-8000-000000000012', '33333333-0000-4000-8000-000000000001', 'MOVE_OUT', u_ananya, '2026-12-02T18:05:00Z', 41, 41, '{"Living room","Kitchen","Bedroom","Bathroom"}'),
    ('44444444-0000-4000-8000-000000000021', '33333333-0000-4000-8000-000000000002', 'MOVE_IN',  u_ananya, '2026-11-10T15:00:00Z', 38, 38, '{"Living room","Kitchen","Bedroom"}'),
    ('44444444-0000-4000-8000-000000000022', '33333333-0000-4000-8000-000000000002', 'MOVE_OUT', u_ananya, '2026-12-15T11:30:00Z', 36, 36, '{"Living room","Kitchen","Bedroom"}'),
    ('44444444-0000-4000-8000-000000000031', '33333333-0000-4000-8000-000000000003', 'MOVE_IN',  u_vikram, '2026-02-01T10:00:00Z', 30, 30, '{"Kitchen"}'),
    ('44444444-0000-4000-8000-000000000032', '33333333-0000-4000-8000-000000000003', 'MOVE_OUT', u_vikram, '2026-12-10T10:00:00Z', 28, 28, '{"Kitchen"}'),
    ('44444444-0000-4000-8000-000000000041', '33333333-0000-4000-8000-000000000004', 'MOVE_IN',  u_vikram, '2026-06-01T10:00:00Z', 20, 20, '{"Kitchen"}'),
    ('44444444-0000-4000-8000-000000000042', '33333333-0000-4000-8000-000000000004', 'MOVE_OUT', u_vikram, null, 0, 0, '{}'),
    ('44444444-0000-4000-8000-000000000051', '33333333-0000-4000-8000-000000000005', 'MOVE_IN',  u_ananya, '2026-06-20T14:00:00Z', 44, 44, '{"Living room","Kitchen","Bedroom","Bathroom"}'),
    ('44444444-0000-4000-8000-000000000052', '33333333-0000-4000-8000-000000000005', 'MOVE_OUT', u_ananya, null, 0, 0, '{}'),
    ('44444444-0000-4000-8000-000000000061', '33333333-0000-4000-8000-000000000006', 'MOVE_IN',  u_maria,  '2026-08-15T17:00:00Z', 40, 40, '{"Living room","Kitchen","Bedroom","Bathroom"}'),
    ('44444444-0000-4000-8000-000000000062', '33333333-0000-4000-8000-000000000006', 'MOVE_OUT', u_maria,  null, 0, 0, '{}')
  on conflict do nothing;

  -- Findings. ai_original is what the AI first said; amounts are copied from the chosen price item.
  insert into public.findings
    (id, tenancy_id, room, feature, verdict, reason, confidence, status, scene, move_in_at, move_out_at,
     price_item_id, price_label, amount_minor, ai_original, dispute_reason, disputed_at)
  values
    ('55555555-0000-4000-8000-000000000001', '33333333-0000-4000-8000-000000000001', 'Living room', 'North wall', 'DAMAGE',
     'A 15 cm scuff with paint missing appears at the same spot where the move-in frame shows clean paint.', 0.860, 'CONFIRMED', 'wall',
     '2026-01-04T16:21:10Z', '2026-12-02T18:06:42Z', '11111111-0000-4000-8000-000000000001', 'Repaint wall section', 350000,
     '{"verdict":"DAMAGE","reason":"A 15 cm scuff with paint missing appears at the same spot where the move-in frame shows clean paint.","confidence":0.86}', null, null),
    ('55555555-0000-4000-8000-000000000002', '33333333-0000-4000-8000-000000000001', 'Bedroom', 'Carpet by window', 'DAMAGE',
     'A dark stain about 20 cm wide is visible at move-out; the same carpet area is uniform at move-in.', 0.740, 'CONFIRMED', 'floor',
     '2026-01-04T16:28:03Z', '2026-12-02T18:14:19Z', '11111111-0000-4000-8000-000000000002', 'Carpet / rug cleaning', 180000,
     '{"verdict":"DAMAGE","reason":"A dark stain about 20 cm wide is visible at move-out; the same carpet area is uniform at move-in.","confidence":0.74}',
     'The stain was already there at move-in; see the carpet in the corner of the first photo.', '2026-12-06T09:00:00Z'),
    ('55555555-0000-4000-8000-000000000003', '33333333-0000-4000-8000-000000000001', 'Kitchen', 'Counter edge', 'NORMAL_WEAR',
     'Light surface marks consistent with ordinary use over eleven months; present in a milder form at move-in.', 0.690, 'PENDING', 'counter',
     '2026-01-04T16:24:44Z', '2026-12-02T18:10:01Z', null, null, 0,
     '{"verdict":"NORMAL_WEAR","reason":"Light surface marks consistent with ordinary use over eleven months; present in a milder form at move-in.","confidence":0.69}', null, null),
    ('55555555-0000-4000-8000-000000000005', '33333333-0000-4000-8000-000000000002', 'Living room', 'Window sill', 'DAMAGE',
     'A chipped corner about 5 cm long is visible at move-out; the sill is intact at move-in.', 0.820, 'PENDING', 'window',
     '2026-11-10T15:02:10Z', '2026-12-15T11:31:20Z', null, null, 0,
     '{"verdict":"DAMAGE","reason":"A chipped corner about 5 cm long is visible at move-out; the sill is intact at move-in.","confidence":0.82}', null, null),
    ('55555555-0000-4000-8000-000000000006', '33333333-0000-4000-8000-000000000002', 'Bedroom', 'Carpet near door', 'DAMAGE',
     'A dark stain is visible at move-out in an area that is uniform at move-in.', 0.710, 'PENDING', 'floor',
     '2026-11-10T15:09:40Z', '2026-12-15T11:40:05Z', null, null, 0,
     '{"verdict":"DAMAGE","reason":"A dark stain is visible at move-out in an area that is uniform at move-in.","confidence":0.71}', null, null),
    ('55555555-0000-4000-8000-000000000007', '33333333-0000-4000-8000-000000000002', 'Kitchen', 'Counter edge', 'NORMAL_WEAR',
     'Faint surface marks consistent with ordinary use over five weeks; similar marks at move-in.', 0.640, 'PENDING', 'counter',
     '2026-11-10T15:05:00Z', '2026-12-15T11:35:30Z', null, null, 0,
     '{"verdict":"NORMAL_WEAR","reason":"Faint surface marks consistent with ordinary use over five weeks; similar marks at move-in.","confidence":0.64}', null, null),
    ('55555555-0000-4000-8000-000000000004', '33333333-0000-4000-8000-000000000003', 'Kitchen', 'Chimney and hob', 'DAMAGE',
     'Baked-on grease is visible on the hob and chimney at move-out only.', 0.800, 'PENDING', 'counter',
     '2026-02-01T10:05:00Z', '2026-12-10T10:04:00Z', null, null, 0,
     '{"verdict":"DAMAGE","reason":"Baked-on grease is visible on the hob and chimney at move-out only.","confidence":0.8}', null, null)
  on conflict do nothing;

  -- Issues. triage.assessment is the landlord-only part (cause, fix, estimate); the tenant must never see it.
  insert into public.issues (id, tenancy_id, reporter_id, room, title, description, status, triage, read_by_landlord, read_by_tenant, created_at) values
    ('66666666-0000-4000-8000-000000000001', '33333333-0000-4000-8000-000000000001', u_rohan, 'Bedroom', 'Switchboard sparking near the bed',
     'The switchboard next to the bed made a cracking sound and gave off a spark when I plugged in the phone charger. There is a slight burning smell now.',
     'NEW',
     '{"category":"electrical","urgency":"EMERGENCY","summary":"Sparking switchboard with a burning smell: a fire risk.","trade":"electrician","source":"rules","assessment":{"severity":"SEVERE","likelyCause":"A loose connection or worn contacts are arcing inside the switch or socket.","recommendedFix":"Keep the circuit switched off. An electrician should replace the switch or socket and check the wiring.","quote":{"lowMinor":80000,"highMinor":80000,"currency":"INR","basis":"From your price list: Switchboard repair"}}}',
     false, true, '2026-12-19T21:40:00Z'),
    ('66666666-0000-4000-8000-000000000002', '33333333-0000-4000-8000-000000000001', u_rohan, 'Kitchen', 'Kitchen sink leaking under the cabinet',
     'Water drips from the pipe under the sink whenever the tap is on. The cabinet base is wet. I have kept a bucket there.',
     'NEW',
     '{"category":"plumbing","urgency":"SOON","summary":"Leak under the kitchen sink, cabinet base is wet.","trade":"plumber","source":"rules","assessment":{"severity":"MODERATE","likelyCause":"A loose or worn pipe joint, trap or washer under the sink is letting water seep into the cabinet.","recommendedFix":"Tighten or replace the joint, trap or washer, and dry the cabinet base.","quote":null}}',
     false, true, '2026-12-17T08:15:00Z'),
    ('66666666-0000-4000-8000-000000000003', '33333333-0000-4000-8000-000000000001', u_rohan, 'Bedroom', 'Window latch is loose',
     'The latch on the bedroom window does not hold properly and rattles in the wind.',
     'RESOLVED',
     '{"category":"carpentry","urgency":"ROUTINE","summary":"Loose window latch.","trade":"carpenter","source":"rules","assessment":{"severity":"MINOR","likelyCause":"A worn or loose latch.","recommendedFix":"Tighten or replace the latch.","quote":null}}',
     true, true, '2026-10-02T10:30:00Z'),
    ('66666666-0000-4000-8000-000000000004', '33333333-0000-4000-8000-000000000002', u_priya, 'Kitchen', 'Rats in the kitchen at night',
     'I hear rats behind the cabinets and found droppings near the stove.',
     'ACKNOWLEDGED',
     '{"category":"pest","urgency":"SOON","summary":"Rodents in the kitchen.","trade":"pest control","source":"rules","assessment":{"severity":"MODERATE","likelyCause":"Rodents are entering through a gap near the pipes or cabinets.","recommendedFix":"Book a pest control visit and seal the entry points.","quote":null}}',
     true, true, '2026-12-16T19:00:00Z'),
    ('66666666-0000-4000-8000-000000000005', '33333333-0000-4000-8000-000000000003', u_imran, 'Bathroom', 'Geyser not heating',
     'No hot water since yesterday.',
     'NEW',
     '{"category":"appliance","urgency":"SOON","summary":"Geyser is not heating.","trade":"appliance technician","source":"rules","assessment":{"severity":"MODERATE","likelyCause":"A failed heating element or thermostat.","recommendedFix":"Have an appliance technician test and replace the element or thermostat.","quote":null}}',
     false, true, '2026-12-18T07:00:00Z'),
    ('66666666-0000-4000-8000-000000000006', '33333333-0000-4000-8000-000000000005', u_kavya, 'Bedroom', 'Bedroom door handle feels loose',
     'The handle on the bedroom door wobbles and sometimes comes off in my hand.',
     'ACKNOWLEDGED',
     '{"category":"carpentry","urgency":"ROUTINE","summary":"Loose door handle.","trade":"carpenter","source":"rules","assessment":{"severity":"MINOR","likelyCause":"Loose screws in the handle set.","recommendedFix":"Tighten the screws or replace the handle set.","quote":null}}',
     true, false, '2026-12-18T11:00:00Z'),
    ('66666666-0000-4000-8000-000000000007', '33333333-0000-4000-8000-000000000006', u_jordan, 'Kitchen', 'Kitchen faucet leaking at the base',
     'Water pools around the base of the kitchen faucet and drips under the sink whenever it is on.',
     'ACKNOWLEDGED',
     '{"category":"plumbing","urgency":"SOON","summary":"Faucet leaking at the base.","trade":"plumber","source":"rules","assessment":{"severity":"MODERATE","likelyCause":"A worn faucet cartridge or loose supply connection.","recommendedFix":"Replace the cartridge or tighten the supply line.","quote":null}}',
     true, false, '2026-12-18T15:20:00Z'),
    ('66666666-0000-4000-8000-000000000008', '33333333-0000-4000-8000-000000000006', u_jordan, 'Living room', 'Air conditioning not cooling',
     'The air conditioning runs all day but the apartment stays warm. The vents blow lukewarm air.',
     'NEW',
     '{"category":"appliance","urgency":"SOON","summary":"AC runs but does not cool.","trade":"appliance technician","source":"rules","assessment":{"severity":"MODERATE","likelyCause":"A clogged filter, low refrigerant or a failing capacitor.","recommendedFix":"Service the unit and check the filter, refrigerant and capacitor.","quote":{"lowMinor":14500,"highMinor":14500,"currency":"USD","basis":"From your price list: HVAC service call"}}}',
     false, true, '2026-12-20T13:05:00Z'),
    ('66666666-0000-4000-8000-000000000009', '33333333-0000-4000-8000-000000000006', u_jordan, 'Bedroom', 'Bedroom door handle is loose',
     'The handle on the bedroom door wobbles.',
     'RESOLVED',
     '{"category":"carpentry","urgency":"ROUTINE","summary":"Loose door handle.","trade":"handyman","source":"rules","assessment":{"severity":"MINOR","likelyCause":"Loose screws in the handle set.","recommendedFix":"Tighten the screws.","quote":null}}',
     true, true, '2026-11-20T10:00:00Z')
  on conflict do nothing;

  -- Timelines: REPORTED first, then status changes and messages. A fixer is a name and trade only, never a phone.
  insert into public.issue_events (id, issue_id, kind, by_role, by_user_id, by_name, status, note, fixer_name, fixer_trade, body, created_at) values
    ('77777777-0000-4000-8000-000000000101', '66666666-0000-4000-8000-000000000001', 'REPORTED', 'tenant', u_rohan, 'Rohan Mehta', null, null, null, null, null, '2026-12-19T21:40:00Z'),
    ('77777777-0000-4000-8000-000000000201', '66666666-0000-4000-8000-000000000002', 'REPORTED', 'tenant', u_rohan, 'Rohan Mehta', null, null, null, null, null, '2026-12-17T08:15:00Z'),
    ('77777777-0000-4000-8000-000000000202', '66666666-0000-4000-8000-000000000002', 'MESSAGE', 'tenant', u_rohan, 'Rohan Mehta', null, null, null, null,
       'Hi, any idea when someone can come and look at it? The bucket fills up by evening.', '2026-12-17T18:30:00Z'),
    ('77777777-0000-4000-8000-000000000203', '66666666-0000-4000-8000-000000000002', 'MESSAGE', 'landlord', u_ananya, 'Ananya Rao', null, null, null, null,
       'Sorry for the wait, Rohan. I am arranging a plumber and will confirm a time shortly. Please keep the tap off when you can.', '2026-12-18T09:05:00Z'),
    ('77777777-0000-4000-8000-000000000204', '66666666-0000-4000-8000-000000000002', 'MESSAGE', 'tenant', u_rohan, 'Rohan Mehta', null, null, null, null,
       'Thanks. I will be home all day tomorrow if that helps.', '2026-12-19T20:10:00Z'),
    ('77777777-0000-4000-8000-000000000301', '66666666-0000-4000-8000-000000000003', 'REPORTED', 'tenant', u_rohan, 'Rohan Mehta', null, null, null, null, null, '2026-10-02T10:30:00Z'),
    ('77777777-0000-4000-8000-000000000302', '66666666-0000-4000-8000-000000000003', 'STATUS', 'landlord', u_ananya, 'Ananya Rao', 'ACKNOWLEDGED', null, null, null, null, '2026-10-02T14:00:00Z'),
    ('77777777-0000-4000-8000-000000000303', '66666666-0000-4000-8000-000000000003', 'STATUS', 'landlord', u_ananya, 'Ananya Rao', 'FIXER_CALLED', 'Ibrahim will come on Saturday morning.', 'Ibrahim Khan', 'carpenter', null, '2026-10-03T09:00:00Z'),
    ('77777777-0000-4000-8000-000000000304', '66666666-0000-4000-8000-000000000003', 'STATUS', 'landlord', u_ananya, 'Ananya Rao', 'RESOLVED', 'Latch replaced and the window closes firmly now.', null, null, null, '2026-10-05T12:20:00Z'),
    ('77777777-0000-4000-8000-000000000401', '66666666-0000-4000-8000-000000000004', 'REPORTED', 'tenant', u_priya, 'Priya Raman', null, null, null, null, null, '2026-12-16T19:00:00Z'),
    ('77777777-0000-4000-8000-000000000402', '66666666-0000-4000-8000-000000000004', 'STATUS', 'landlord', u_ananya, 'Ananya Rao', 'ACKNOWLEDGED', 'Noted. Pest control will be arranged.', null, null, null, '2026-12-17T08:00:00Z'),
    ('77777777-0000-4000-8000-000000000501', '66666666-0000-4000-8000-000000000005', 'REPORTED', 'tenant', u_imran, 'Imran Sheikh', null, null, null, null, null, '2026-12-18T07:00:00Z'),
    ('77777777-0000-4000-8000-000000000601', '66666666-0000-4000-8000-000000000006', 'REPORTED', 'tenant', u_kavya, 'Kavya Iyer', null, null, null, null, null, '2026-12-18T11:00:00Z'),
    ('77777777-0000-4000-8000-000000000602', '66666666-0000-4000-8000-000000000006', 'STATUS', 'landlord', u_ananya, 'Ananya Rao', 'ACKNOWLEDGED', 'Thanks Kavya, I will get this looked at this week.', null, null, null, '2026-12-19T10:15:00Z'),
    ('77777777-0000-4000-8000-000000000701', '66666666-0000-4000-8000-000000000007', 'REPORTED', 'tenant', u_jordan, 'Jordan Lee', null, null, null, null, null, '2026-12-18T15:20:00Z'),
    ('77777777-0000-4000-8000-000000000702', '66666666-0000-4000-8000-000000000007', 'STATUS', 'landlord', u_maria, 'Maria Alvarez', 'ACKNOWLEDGED', 'Thanks Jordan, I am booking a plumber.', null, null, null, '2026-12-19T09:00:00Z'),
    ('77777777-0000-4000-8000-000000000703', '66666666-0000-4000-8000-000000000007', 'MESSAGE', 'landlord', u_maria, 'Maria Alvarez', null, null, null, null,
       'Please put a towel under the sink for now. I will confirm a time today.', '2026-12-19T09:30:00Z'),
    ('77777777-0000-4000-8000-000000000801', '66666666-0000-4000-8000-000000000008', 'REPORTED', 'tenant', u_jordan, 'Jordan Lee', null, null, null, null, null, '2026-12-20T13:05:00Z'),
    ('77777777-0000-4000-8000-000000000901', '66666666-0000-4000-8000-000000000009', 'REPORTED', 'tenant', u_jordan, 'Jordan Lee', null, null, null, null, null, '2026-11-20T10:00:00Z'),
    ('77777777-0000-4000-8000-000000000902', '66666666-0000-4000-8000-000000000009', 'STATUS', 'landlord', u_maria, 'Maria Alvarez', 'ACKNOWLEDGED', null, null, null, null, '2026-11-20T16:00:00Z'),
    ('77777777-0000-4000-8000-000000000903', '66666666-0000-4000-8000-000000000009', 'STATUS', 'landlord', u_maria, 'Maria Alvarez', 'FIXER_CALLED', 'Dale will stop by on Saturday.', 'Dale Whitaker', 'handyman', null, '2026-11-22T11:00:00Z'),
    ('77777777-0000-4000-8000-000000000904', '66666666-0000-4000-8000-000000000009', 'STATUS', 'landlord', u_maria, 'Maria Alvarez', 'RESOLVED', 'Handle tightened and the latch adjusted.', null, null, null, '2026-11-23T14:00:00Z')
  on conflict do nothing;
end
$seed$;
