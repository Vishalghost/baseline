// @vitest-environment node
// Sealing with the exact list of frames, each with its room: a photo the landlord removed is not sealed, and the
// room of every sealed frame is stored so move-in and move-out photos can be paired.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createPostgrestStore } from '../../../server/store/postgrestStore';
import { T1, ids, seeded, uuid, type Harness } from './fakes';

const ROOMS = ['Kitchen', 'Bedroom'];

async function setup(n: number) {
  const h = seeded();
  const insp = h.store.inspections.find((i) => i.tenancy_id === T1 && i.kind === 'MOVE_OUT')!;
  const r = await h.call('POST', '/api/uploads/presign', { as: ids.ananya, body: { purpose: 'FRAME', inspectionId: insp.id, sizes: Array(n).fill(1000) } });
  const urls = r.json as { id: string; key: string }[];
  const upload = (...which: number[]) => which.forEach((k) => h.storage.put(urls[k]!.key, 1000));
  const seal = (body: object) => h.call('POST', `/api/inspections/${insp.id}/seal`, { as: ids.ananya, body: { rooms: ROOMS, ...body } });
  const entry = (k: number, room = 'Kitchen') => ({ id: urls[k]!.id, room });
  const rooms = () => h.store.frames.filter((f) => f.inspection_id === insp.id).map((f) => [f.id, f.room ?? null]);
  return { h, insp, urls, upload, seal, entry, rooms };
}

const untouched = (s: { h: Harness; insp: { captured_at: string | null } }, rows: number, objects: number) => {
  expect(s.insp.captured_at).toBeNull();
  expect(s.h.store.frames).toHaveLength(rows);
  expect(s.h.storage.objects.size).toBe(objects);
};

describe('POST /api/inspections/:id/seal with a frame list', () => {
  it('a photo removed after a failed seal is not sealed by the retry', async () => {
    const s = await setup(3);
    s.upload(0, 1);
    expect((await s.seal({ frames: [s.entry(0), s.entry(1, 'Bedroom'), s.entry(2)] })).status).toBe(409);
    s.upload(2); // it arrives, but the landlord has removed photo 2 in the meantime
    const r = await s.seal({ frames: [s.entry(0), s.entry(2, 'Bedroom')] });
    expect(r.status).toBe(200);
    expect(r.json.frameCount).toBe(2);
    expect(s.rooms()).toEqual([[s.urls[0]!.id, 'Kitchen'], [s.urls[2]!.id, 'Bedroom']]);
    expect([...s.h.storage.objects.keys()]).toEqual([s.urls[0]!.key, s.urls[2]!.key]);
  });

  it('an unlisted frame that never arrived does not block the seal, and unlisted frames are not HEADed', async () => {
    const s = await setup(3);
    s.upload(0);
    const headed: string[] = [];
    const head = s.h.storage.head.bind(s.h.storage);
    s.h.storage.head = async (key) => (headed.push(key), head(key));
    const r = await s.seal({ frames: [s.entry(0)] });
    expect(r.status).toBe(200);
    expect(headed).toEqual([s.urls[0]!.key]);
    expect(s.rooms()).toEqual([[s.urls[0]!.id, 'Kitchen']]);
  });

  it('a listed frame missing from S3 is a 409 that changes nothing; allowPartial drops it', async () => {
    const s = await setup(3);
    s.upload(0, 2);
    const frames = [s.entry(0), s.entry(1)];
    const refused = await s.seal({ frames });
    expect(refused.status).toBe(409);
    expect(refused.json.error.message).toContain('1 of 2 frames have not finished uploading');
    untouched(s, 3, 2);
    const r = await s.seal({ frames, allowPartial: true });
    expect(r.status).toBe(200);
    expect(r.json.frameCount).toBe(1);
    expect(s.rooms()).toEqual([[s.urls[0]!.id, 'Kitchen']]);
    expect([...s.h.storage.objects.keys()]).toEqual([s.urls[0]!.key]);
  });

  it('an id that is not a frame of this inspection is a 409 that changes nothing', async () => {
    const s = await setup(2);
    s.upload(0, 1);
    for (const body of [{ frames: [s.entry(0), { id: uuid('99999999'), room: 'Kitchen' }] }, { frames: [{ id: uuid('99999999'), room: 'Kitchen' }], allowPartial: true }]) {
      expect((await s.seal(body)).status).toBe(409);
      untouched(s, 2, 2);
    }
  });

  it('refuses a bad list with 400 and changes nothing', async () => {
    const s = await setup(2);
    s.upload(0, 1);
    const id = s.urls[0]!.id;
    const bad: unknown[] = [
      [], null, 'x', [{ id }], [{ room: 'Kitchen' }], [{ id: 'nope', room: 'Kitchen' }], [{ id, room: '' }], [{ id, room: 'Attic' }],
      [{ id, room: 'Kit\u0000chen' }], [{ id, room: 'x'.repeat(61) }], [s.entry(0), s.entry(0, 'Bedroom')],
      [{ id, room: 'Kitchen' }, { id: id.toUpperCase(), room: 'Kitchen' }],
      Array.from({ length: 61 }, () => ({ id: uuid('99999999'), room: 'Kitchen' })),
    ];
    for (const frames of bad) expect((await s.seal({ frames })).status, JSON.stringify(frames).slice(0, 80)).toBe(400);
    untouched(s, 2, 2);
  });

  it('trims room names the same way on both sides', async () => {
    const s = await setup(1);
    s.upload(0);
    const r = await s.seal({ rooms: [' Kitchen '], frames: [s.entry(0, 'Kitchen  ')] });
    expect(r.status).toBe(200);
    expect(s.rooms()).toEqual([[s.urls[0]!.id, 'Kitchen']]);
  });

  it('without a list everything uploaded is sealed and no room is recorded', async () => {
    const s = await setup(2);
    s.upload(0, 1);
    expect((await s.seal({})).status).toBe(200);
    expect(s.rooms()).toEqual([[s.urls[0]!.id, null], [s.urls[1]!.id, null]]);
  });
});

describe('the real Store passes the rooms to the one seal call', () => {
  it('sends p_frame_rooms, null when there are none', async () => {
    const calls: unknown[] = [];
    const store = createPostgrestStore({ rpc: async (...a: unknown[]) => (calls.push(a), { data: [], error: null }) } as never);
    const input = { rooms: ['K'], keepIds: ['a'], at: 't' };
    await store.sealInspection('i', { ...input, frameRooms: { a: 'K' } });
    await store.sealInspection('i', input);
    const args = { p_id: 'i', p_rooms: ['K'], p_keep: ['a'], p_at: 't' };
    expect(calls).toEqual([['seal_inspection', { ...args, p_frame_rooms: { a: 'K' } }], ['seal_inspection', { ...args, p_frame_rooms: null }]]);
  });
});

describe('the frame room migration (20261229100500)', () => {
  // The real proof is frame-room.db.sh; this stops the grants or the single-signature rule from being lost.
  it('adds the column, replaces seal_inspection instead of overloading it, and keeps it server-only', () => {
    const sql = readFileSync('migrations/20261229100500_frame_room.sql', 'utf8').replace(/--.*$/gm, '');
    expect(sql).toMatch(/add column room text/);
    expect(sql).toMatch(/drop function public\.seal_inspection\(uuid, text\[\], uuid\[\], timestamptz\)/);
    expect(sql).toMatch(/set search_path = ''/);
    expect(sql).toMatch(/revoke execute on function public\.seal_inspection\(uuid, text\[\], uuid\[\], timestamptz, jsonb\) from public, anon, authenticated/);
    expect(sql).toMatch(/grant execute on function public\.seal_inspection\(uuid, text\[\], uuid\[\], timestamptz, jsonb\) to service_role/);
    expect(sql).not.toMatch(/security definer/i);
    // The lock trigger must read the inspection before auth."user", which service_role may not read.
    const trigger = sql.slice(sql.indexOf('function public.frames_locked_after_seal'));
    expect(trigger.indexOf('from public.inspections')).toBeLessThan(trigger.indexOf('from auth."user"'));
  });
});
