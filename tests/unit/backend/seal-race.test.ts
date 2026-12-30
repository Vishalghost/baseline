// @vitest-environment node
// Races around sealing an inspection (from the automated security review of commit 8b7e88e).
// The seal checks every frame in S3 (slow, awaited), so other requests can run in the middle of it. A sealed
// inspection must hold exactly the frames that were checked, and nothing may be deleted before the seal is won.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { T1, ids, seeded } from './fakes';

type Url = { id: string; key: string };

function setup(frames: number) {
  const h = seeded();
  const insp = h.store.inspections.find((i) => i.tenancy_id === T1 && i.kind === 'MOVE_OUT')!;
  const presign = (count: number) =>
    h.call('POST', '/api/uploads/presign', { as: ids.ananya, body: { purpose: 'FRAME', inspectionId: insp.id, sizes: Array(count).fill(1000) } });
  const seal = (extra: object = {}) =>
    h.call('POST', `/api/inspections/${insp.id}/seal`, { as: ids.ananya, body: { rooms: ['Kitchen'], ...extra } });
  const rowsOf = () => h.store.frames.filter((f) => f.inspection_id === insp.id);
  return { h, insp, presign, seal, rowsOf, ready: (async () => (await presign(frames)).json as Url[])() };
}

describe('a frame registered while a seal is running', () => {
  it('is refused or left out: the sealed inspection holds exactly the frames it checked', async () => {
    const { h, insp, presign, seal, rowsOf, ready } = setup(3);
    const urls = await ready;
    for (const u of urls) h.storage.put(u.key, 1000);

    const realHead = h.storage.head.bind(h.storage);
    let late: { status: number; json: unknown } | null = null;
    h.storage.head = async (key: string) => {
      if (!late) {
        late = { status: 0, json: null };
        const r = await presign(1); // the recorder's other tab asks for one more URL mid-seal
        late = r;
        if (r.status === 201) h.storage.put((r.json as Url[])[0]!.key, 1000);
      }
      return realHead(key);
    };

    const r = await seal();
    expect(r.status).toBe(200);
    const sealed = h.store.inspections.find((i) => i.id === insp.id)!;
    expect(sealed.captured_at).not.toBeNull();
    // Exactly what was checked: no unchecked row slipped in alongside the sealed set.
    expect(rowsOf()).toHaveLength(sealed.frame_count!);
    expect(sealed.frame_count).toBe(3);
    // And the late object does not linger in the bucket as unaccounted evidence.
    expect(h.storage.objects.size).toBe(3);
  });

  it('a frame presign after the seal has committed is refused', async () => {
    const { h, presign, seal, ready } = setup(2);
    for (const u of await ready) h.storage.put(u.key, 1000);
    expect((await seal()).status).toBe(200);
    expect((await presign(1)).status).toBe(409);
  });
});

describe('two seals at once', () => {
  it('the loser deletes nothing: a sealed inspection keeps every frame it was sealed with', async () => {
    const { h, insp, seal, rowsOf, ready } = setup(3);
    const urls = await ready;
    h.storage.put(urls[0]!.key, 1000);
    h.storage.put(urls[1]!.key, 1000);
    // Frame 3 is still uploading when seal B looks at it...
    const realHead = h.storage.head.bind(h.storage);
    let a: { status: number } | null = null;
    let inA = false;
    h.storage.head = async (key: string) => {
      if (inA) return realHead(key);
      if (key === urls[2]!.key) {
        // ...then it finishes, and seal A (from another tab) runs start to finish and wins with all 3.
        h.storage.put(urls[2]!.key, 1000);
        inA = true;
        a = await seal();
        inA = false;
        return null; // B's view of frame 3, from before it finished
      }
      return realHead(key);
    };

    const b = await seal({ allowPartial: true });
    expect(a!.status).toBe(200);
    expect(b.status).toBe(409);
    const sealed = h.store.inspections.find((i) => i.id === insp.id)!;
    expect(sealed.frame_count).toBe(3);
    expect(rowsOf()).toHaveLength(3); // B did not delete frame 3's row from the sealed inspection
    expect(h.storage.objects.size).toBe(3);
  });
});

describe('the SQL makes the seal one atomic claim', () => {
  const read = () => readFileSync('migrations/20261229100200_atomic_seal.sql', 'utf8');
  it('seal_inspection locks the inspection, keeps only the checked frames, and is server-only', () => {
    const sql = read();
    expect(sql).toMatch(/create function public\.seal_inspection\(/);
    expect(sql).toMatch(/for update/i);
    expect(sql).toMatch(/captured_at is null/);
    expect(sql).toMatch(/revoke execute on function public\.seal_inspection/);
    expect(sql).not.toMatch(/security definer/i);
  });
  it('register_frames reserves and inserts in one call, and a trigger guards frames of a sealed inspection', () => {
    const sql = read();
    expect(sql).toMatch(/create function public\.register_frames\(/);
    expect(sql).toMatch(/create trigger frames_locked_after_seal/);
    expect(sql).toMatch(/before insert or update or delete on public\.frames/i);
  });
});

// The real proof is tests/unit/review7/atomic-seal.db.sh (two Postgres sessions plus a dump and restore). These checks
// only stop the two known mistakes from coming back in the latest definition of the trigger.
describe('the seal trigger fix (20261229100300)', () => {
  // Code only: the header comment quotes the old, wrong SQL on purpose.
  const read = () => readFileSync('migrations/20261229100300_seal_trigger_fix.sql', 'utf8').replace(/--.*$/gm, '');
  it('locks the inspection row without filtering on captured_at, so it waits for a seal in progress', () => {
    const sql = read();
    expect(sql).toMatch(/create or replace function public\.frames_locked_after_seal\(/);
    expect(sql).not.toMatch(/captured_at is not null\s+for share/i);
    expect(sql).toMatch(/select captured_at into sealed_at from public\.inspections where id = \w+\.inspection_id for share/);
  });
  it('lets a cascade through when any parent is already gone, whatever order the cascades run in', () => {
    const sql = read();
    expect(sql).toMatch(/not exists \(select 1 from public\.tenancies where id = old\.tenancy_id\)/);
    expect(sql).toMatch(/not exists \(select 1 from auth\."user" where id = old\.uploader_id\)/);
    expect(sql).not.toMatch(/security definer/i);
  });
});
