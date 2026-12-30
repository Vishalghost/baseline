// Smoke test of the sealing SQL (register_frames, seal_inspection, the sealed-is-final triggers) against the
// LOCAL stack, through the Data API as service_role, the way server/store/postgrestStore.ts calls it. The unit
// tests use fakes and the *.db.sh scripts run as a superuser; neither can catch a missing grant.
//
//   $env:DEMO_PASSWORD = '<the password the seed script used>'
//   npm run api:smoke            (AMPLIFY_BACKEND_URL defaults to http://localhost:3001)
//
// Needs the seeded demo users. It creates its own tenancies (for Ananya, with Rohan as tenant), never touches the
// seeded rows, and deletes what it created. It refuses any backend that is not localhost or 127.0.0.1.
import { randomUUID } from 'node:crypto';
import { createClient } from '@aws-amplifygen3/backend-client-js';

const url = process.env.AMPLIFY_BACKEND_URL || 'http://localhost:3001';
let host = '';
try {
  host = new URL(url).hostname;
} catch {
  /* refused below */
}
if (host !== 'localhost' && host !== '127.0.0.1') {
  console.error('Refusing to run: AMPLIFY_BACKEND_URL must be the local stack (localhost or 127.0.0.1).');
  process.exit(2);
}
const password = process.env.DEMO_PASSWORD;
if (!password) {
  console.error('Set DEMO_PASSWORD to the password the seed script used.');
  process.exit(2);
}
const publishableKey = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY || 'hpk_v1.local';

const watchdog = setTimeout(() => {
  console.error('FAIL  timed out after 55 s (rows of the tenancies with address "api-smoke ..." may be left behind)');
  process.exit(1);
}, 55_000);

let failures = 0;
let passes = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `  -> ${String(detail).slice(0, 300)}`}`);
  if (ok) passes += 1;
  else failures += 1;
}
const show = (r) => JSON.stringify({ data: r.data, error: r.error && { code: r.error.code, message: r.error.message } });
/** A setup call that must work; a failure stops the run (the cleanup still happens). */
function need(what, r) {
  if (r.error) throw new Error(`${what}: ${r.error.message} (${r.error.code})`);
  return r.data;
}

// Local placeholder credentials: nothing here reads the AWS credential chain.
const service = createClient(url, { awsCredentialsProvider: async () => ({ accessKeyId: 'local', secretAccessKey: 'local' }) });

async function signedIn(email) {
  const client = createClient(url, publishableKey);
  const r = await client.auth.signIn.email({ email, password });
  if (r.error) throw new Error(`Cannot sign in as ${email}: ${r.error.message}`);
  const { data } = await client.auth.getSession();
  return { client, id: data.session.user.id };
}

const tenancies = [];
let landlord;
let tenant;

async function newInspections() {
  const t = need(
    'insert tenancy',
    await service
      .from('tenancies')
      .insert({
        landlord_id: landlord.id, tenant_id: tenant.id, tenant_email: 'api-smoke@example.com',
        address: `api-smoke ${randomUUID()}`, country: 'IN', currency: 'INR', deposit_minor: 100,
      })
      .select()
      .single(),
  );
  tenancies.push(t.id);
  const rows = need(
    'insert inspections',
    await service
      .from('inspections')
      .insert(['MOVE_IN', 'MOVE_OUT'].map((kind) => ({ tenancy_id: t.id, kind, recorder_id: landlord.id })))
      .select(),
  );
  return rows.map((i) => ({ id: i.id, tenancyId: t.id }));
}

function frameRows(insp, n) {
  return Array.from({ length: n }, () => {
    const id = randomUUID();
    return {
      id, tenancy_id: insp.tenancyId, uploader_id: landlord.id,
      s3_key: `t/${insp.tenancyId}/frames/${insp.id}/${id}.jpg`, content_type: 'image/jpeg', max_bytes: 100,
    };
  });
}

const register = (client, insp, rows, max = 120) => client.rpc('register_frames', { p_inspection: insp.id, p_max: max, p_rows: rows });
/** The five arguments postgrestStore.sealInspection sends. */
const seal = (client, insp, keep, rooms, frameRooms = null, at = new Date().toISOString()) =>
  client.rpc('seal_inspection', { p_id: insp.id, p_rooms: rooms, p_keep: keep, p_at: at, p_frame_rooms: frameRooms });

const inspection = async (insp) => need('read inspection', await service.from('inspections').select('*').eq('id', insp.id).single());
const framesOf = async (insp) => need('read frames', await service.from('frames').select('*').eq('inspection_id', insp.id).order('id'));
/** Everything about an inspection that a refused call must leave alone. */
const snapshot = async (insp) => JSON.stringify([await inspection(insp), await framesOf(insp)]);
const sameSet = (a, b) => Array.isArray(a) && a.length === b.length && [...a].sort().join() === [...b].sort().join();
const none = (r) => !r.error && (r.data === null || r.data === undefined);
const sealedRefusal = (r) => r.error?.code === '23514';

async function run() {
  landlord = await signedIn('ananya@demo.baseline.example');
  tenant = await signedIn('rohan@demo.baseline.example');
  const [a, b] = await newInspections();

  console.log('\n== register_frames as service_role ==');
  const rows = frameRows(a, 3);
  const r1 = await register(service, a, rows, 4);
  check('register_frames inserts and returns the total', r1.data === 3, show(r1));
  const stored = await framesOf(a);
  check(
    'the 3 rows are stored as FRAME rows with the sent keys',
    sameSet(stored.map((f) => f.s3_key), rows.map((f) => f.s3_key)) && stored.every((f) => f.kind === 'FRAME' && f.inspection_id === a.id),
    JSON.stringify(stored),
  );
  let before = await snapshot(a);
  const over = await register(service, a, frameRows(a, 2), 4);
  check('register_frames over budget returns null and changes nothing', none(over) && (await snapshot(a)) === before, show(over));
  const exact = frameRows(a, 1);
  const r2 = await register(service, a, exact, 4);
  check('register_frames exactly at budget is accepted', r2.data === 4, show(r2));
  const all = [...rows, ...exact].map((f) => f.id);

  console.log('\n== signed-in clients (inspection still open) ==');
  before = await snapshot(a);
  for (const [who, c] of [['landlord', landlord.client], ['tenant', tenant.client]]) {
    const reg = await register(c, a, frameRows(a, 1));
    check(`${who} cannot call register_frames`, reg.error?.code === '42501', show(reg));
    const s5 = await seal(c, a, all, ['Hall']);
    check(`${who} cannot call seal_inspection (5 args)`, s5.error?.code === '42501', show(s5));
    const s4 = await c.rpc('seal_inspection', { p_id: a.id, p_rooms: ['Hall'], p_keep: all, p_at: new Date().toISOString() });
    check(`${who} cannot call seal_inspection (4 args)`, s4.error?.code === '42501', show(s4));
    const ins = await c.from('frames').insert({ ...frameRows(a, 1)[0], kind: 'FRAME', inspection_id: a.id }).select();
    check(`${who} cannot insert a frame`, ins.error?.code === '42501', show(ins));
    const upd = await c.from('frames').update({ max_bytes: 1 }).eq('id', all[0]).select();
    check(`${who} cannot update a frame`, upd.error?.code === '42501', show(upd));
    const del = await c.from('frames').delete().eq('id', all[0]).select();
    check(`${who} cannot delete a frame`, del.error?.code === '42501', show(del));
    const sw = await c.from('inspections').update({ orphans_swept_at: new Date().toISOString() }).eq('id', a.id).select();
    check(`${who} cannot write orphans_swept_at`, sw.error?.code === '42501', show(sw));
  }
  check('after all of that the inspection and its frames are unchanged', (await snapshot(a)) === before);
  const lr = await landlord.client.from('frames').select('id').eq('inspection_id', a.id);
  check('control: the landlord can read the frames', lr.data?.length === 4, show(lr));
  const tr = await tenant.client.from('frames').select('id').eq('inspection_id', a.id);
  check('tenant cannot read frames', Boolean(tr.error) || tr.data.length === 0, show(tr));

  console.log('\n== refused seals change nothing ==');
  const unknown = await seal(service, a, [all[0], randomUUID()], ['Hall']);
  check('an unknown kept id returns null and changes nothing', none(unknown) && (await snapshot(a)) === before, show(unknown));
  const empty = await seal(service, a, [], ['Hall']);
  check('an empty kept list returns null and changes nothing', none(empty) && (await snapshot(a)) === before, show(empty));

  console.log('\n== THE KEY CHECK: seal that leaves frames out, with rooms ==');
  const keep = [all[0], all[1]];
  const left = [...rows, ...exact].filter((f) => !keep.includes(f.id)).map((f) => f.s3_key);
  const at = new Date().toISOString();
  const s = await seal(service, a, keep, ['Hall', 'Kitchen'], { [keep[0]]: 'Hall', [keep[1]]: 'Kitchen' }, at);
  check('seal_inspection succeeds as service_role while removing frames', !s.error && Array.isArray(s.data), show(s));
  check('it returns exactly the removed s3 keys', sameSet(s.data, left), show(s));
  const i = await inspection(a);
  check('captured_at is set', i.captured_at !== null && Date.parse(i.captured_at) === Date.parse(at), i.captured_at);
  check('frame_count is 2 and rooms are stored', i.frame_count === 2 && JSON.stringify(i.rooms) === '["Hall","Kitchen"]', JSON.stringify(i));
  const kept = await framesOf(a);
  check(
    'only the kept frames remain, each with its room',
    sameSet(kept.map((f) => f.id), keep) && kept.every((f) => f.room === (f.id === keep[0] ? 'Hall' : 'Kitchen')),
    JSON.stringify(kept),
  );

  console.log('\n== after the seal ==');
  before = await snapshot(a);
  const late = await register(service, a, frameRows(a, 1));
  check('register_frames is refused (null)', none(late) && (await snapshot(a)) === before, show(late));
  const again = await seal(service, a, keep, ['Other']);
  check('a second seal returns null and changes nothing', none(again) && (await snapshot(a)) === before, show(again));
  const ins = await service.from('frames').insert({ ...frameRows(a, 1)[0], kind: 'FRAME', inspection_id: a.id }).select();
  check('service_role cannot insert a frame', sealedRefusal(ins), show(ins));
  for (const [name, patch] of [['room', { room: 'Bath' }], ['max_bytes', { max_bytes: 99 }], ['inspection_id (move out)', { inspection_id: b.id }]]) {
    const u = await service.from('frames').update(patch).eq('id', keep[0]).select();
    check(`service_role cannot update a frame's ${name}`, sealedRefusal(u), show(u));
  }
  const d = await service.from('frames').delete().eq('id', keep[0]).select();
  // Refused either way. Today the answer is 42501 "permission denied for table user", not the trigger's 23514: its
  // sealed branch reads auth."user", which service_role may not (20261229100500_frame_room.sql).
  check('service_role cannot delete a frame', sealedRefusal(d) || d.error?.code === '42501', show(d));
  if (d.error && !sealedRefusal(d)) console.log(`NOTE  that delete was refused with ${d.error.code} "${d.error.message}", not the sealed message`);
  const open = frameRows(b, 1);
  need('register on the open inspection', await register(service, b, open));
  const moveIn = await service.from('frames').update({ inspection_id: a.id }).eq('id', open[0].id).select();
  check('service_role cannot move a frame into the sealed inspection', sealedRefusal(moveIn), show(moveIn));
  check('the sealed inspection is unchanged', (await snapshot(a)) === before);

  console.log('\n== orphans_swept_at ==');
  // The same statement as postgrestStore.claimOrphanSweep.
  const claim = (stamp, sealedBefore) =>
    service.from('inspections').update({ orphans_swept_at: stamp }).eq('id', a.id).is('orphans_swept_at', null).lt('captured_at', sealedBefore).select('id');
  const tooSoon = await claim(new Date().toISOString(), new Date(Date.parse(at) - 1000).toISOString());
  check('no claim before the inspection has been sealed long enough', tooSoon.data?.length === 0, show(tooSoon));
  const stamp = new Date().toISOString();
  const soon = new Date(Date.now() + 60_000).toISOString();
  const [c1, c2] = await Promise.all([claim(stamp, soon), claim(stamp, soon)]);
  check('of two parallel claims exactly one wins', !c1.error && !c2.error && c1.data.length + c2.data.length === 1, `${show(c1)} ${show(c2)}`);
  const c3 = await claim(stamp, soon);
  check('a later claim gets nothing', c3.data?.length === 0, show(c3));
  before = await snapshot(a);
  const patches = [
    ['rooms', { rooms: ['X'] }], ['frame_count', { frame_count: 1 }], ['captured_at', { captured_at: null }],
    ['requested_frames', { requested_frames: 9 }], ['kind', { kind: 'MOVE_OUT' }], ['orphans_swept_at together with rooms', { orphans_swept_at: null, rooms: ['X'] }],
  ];
  for (const [name, patch] of patches) {
    const u = await service.from('inspections').update(patch).eq('id', a.id).select();
    check(`nothing else can change: ${name} is refused`, sealedRefusal(u), show(u));
  }
  check('the sealed inspection is unchanged', (await snapshot(a)) === before);
  // releaseOrphanSweep: a failed sweep gives the claim back.
  const rel = await service.from('inspections').update({ orphans_swept_at: null }).eq('id', a.id).eq('orphans_swept_at', stamp).select('id');
  check('the claim can be released after a failed sweep', rel.data?.length === 1, show(rel));

  console.log('\n== seal with the 4 old arguments ==');
  const more = frameRows(b, 1);
  need('register', await register(service, b, more));
  const four = await service.rpc('seal_inspection', { p_id: b.id, p_rooms: ['Hall'], p_keep: [open[0].id], p_at: new Date().toISOString() });
  check('succeeds, removing a frame, and returns its key', !four.error && sameSet(four.data, [more[0].s3_key]), show(four));
  const ib = await inspection(b);
  const fb = await framesOf(b);
  check(
    'frame_count is 1, captured_at set, room stays null',
    ib.frame_count === 1 && ib.captured_at !== null && fb.length === 1 && fb[0].room === null,
    JSON.stringify([ib, fb]),
  );

  console.log('\n== two parallel seals ==');
  const rounds = [...(await newInspections()), ...(await newInspections())];
  let good = 0;
  const bad = [];
  for (const insp of rounds) {
    const f = frameRows(insp, 2);
    need('register', await register(service, insp, f));
    const [x, y] = await Promise.all(f.map((row, n) => seal(service, insp, [row.id], [`Room ${n}`], { [row.id]: `Room ${n}` })));
    const winners = [x, y].map((res, n) => ({ res, n })).filter((w) => Array.isArray(w.res.data));
    const w = winners[0];
    const state = await inspection(insp);
    const after = await framesOf(insp);
    if (
      !x.error && !y.error && winners.length === 1 && none([x, y][1 - w.n]) && sameSet(w.res.data, [f[1 - w.n].s3_key]) &&
      after.length === 1 && after[0].id === f[w.n].id && after[0].room === `Room ${w.n}` && state.rooms.join() === `Room ${w.n}` && state.frame_count === 1
    ) good += 1;
    else bad.push(`${show(x)} ${show(y)}`);
  }
  check(`exactly one winner, and its choice is what is stored (${good}/${rounds.length} rounds)`, good === rounds.length, bad[0]);
}

async function cleanup() {
  console.log('\n== cleanup ==');
  if (tenancies.length) {
    // Cascades to the inspections and frames, sealed ones included.
    const del = await service.from('tenancies').delete().in('id', tenancies).select('id');
    check('the tenancies this run created are deleted', del.data?.length === tenancies.length, show(del));
    const i = await service.from('inspections').select('id').in('tenancy_id', tenancies);
    const f = await service.from('frames').select('id').in('tenancy_id', tenancies);
    check('their inspections and sealed frames went with them', i.data?.length === 0 && f.data?.length === 0, `${show(i)} ${show(f)}`);
  }
  await landlord?.client.auth.signOut();
  await tenant?.client.auth.signOut();
}

try {
  await run();
} catch (e) {
  check('the run finished', false, e instanceof Error ? e.message : e);
} finally {
  await cleanup().catch((e) => check('cleanup finished', false, e.message));
}
clearTimeout(watchdog);
console.log(`\n${failures === 0 ? `ALL ${passes} CHECKS PASSED` : `${failures} CHECK(S) FAILED, ${passes} passed`}`);
process.exit(failures === 0 ? 0 : 1);
