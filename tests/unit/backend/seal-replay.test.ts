// @vitest-environment node
// Recovering from lost responses and failed uploads: the same seal asked twice says "done", a frame URL can be
// signed again without spending budget, and the budget (300) survives a reload.
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { createPostgrestStore } from '../../../server/store/postgrestStore';
import { UPLOAD_RULES } from '../../../server/uploads';
import { MISSING, T1, ids, seeded, uuid, type Harness } from './fakes';

async function setup(sizes: number[] = [1000, 2000]) {
  const h = seeded();
  const insp = h.store.inspections.find((i) => i.tenancy_id === T1 && i.kind === 'MOVE_OUT')!;
  const presign = (body: object, as: string = ids.ananya) => h.call('POST', '/api/uploads/presign', { as, body: { inspectionId: insp.id, ...body } });
  const urls = (await presign({ purpose: 'FRAME', sizes, contentType: 'image/png' })).json as { id: string; key: string }[];
  urls.forEach((u, k) => h.storage.put(u.key, sizes[k]!));
  const frames = urls.map((u, k) => ({ id: u.id, room: k === 0 ? 'Kitchen' : 'Bedroom' }));
  const seal = (body: object = {}, as: string = ids.ananya) =>
    h.call('POST', `/api/inspections/${insp.id}/seal`, { as, body: { rooms: ['Kitchen', 'Bedroom'], frames, ...body } });
  const retry = (frameIds: unknown, as: string = ids.ananya) => presign({ purpose: 'FRAME_RETRY', frameIds }, as);
  return { h, insp, urls, frames, seal, retry, presign };
}

/** Everything a request could change, and every S3 call it could make. */
function watch(h: Harness) {
  const head = vi.spyOn(h.storage, 'head');
  const remove = vi.spyOn(h.storage, 'remove');
  const before = JSON.stringify([h.store.inspections, h.store.frames, [...h.storage.objects]]);
  return () => {
    expect(head).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
    expect(JSON.stringify([h.store.inspections, h.store.frames, [...h.storage.objects]])).toBe(before);
  };
}

describe('the same seal asked again', () => {
  it('answers 200 with the stored inspection and touches nothing', async () => {
    const s = await setup();
    const first = await s.seal();
    expect(first.status).toBe(200);
    const unchanged = watch(s.h);
    s.h.deps.now = () => new Date('2026-12-21T00:00:00.000Z');
    // Order and id case do not matter; the set and each frame's room do.
    const again = await s.seal({ frames: [...s.frames].reverse().map((f) => ({ ...f, id: f.id.toUpperCase() })) });
    expect(again.status).toBe(200);
    expect(again.json).toEqual(first.json);
    unchanged();
  });

  it('is a 409 for any other list, and without a list', async () => {
    const s = await setup();
    await s.seal();
    const unchanged = watch(s.h);
    const [a, b] = s.frames as [(typeof s.frames)[0], (typeof s.frames)[0]];
    const others: object[] = [
      { frames: [a] },
      { frames: [a, b, { id: uuid('99999999'), room: 'Kitchen' }] },
      { frames: [a, { id: uuid('99999999'), room: 'Bedroom' }] },
      { frames: [a, { ...b, room: 'Kitchen' }] },
      { frames: undefined },
      { frames: undefined, allowPartial: true },
      { frames: 'x' },
    ];
    for (const body of others) {
      const r = await s.seal(body);
      expect(r.status, JSON.stringify(body)).toBe(409);
      expect(r.json.error.message).toContain('sealed');
    }
    unchanged();
  });

  it('a seal made without rooms is never confirmed by a list', async () => {
    const s = await setup();
    await s.seal({ frames: undefined });
    expect((await s.seal()).status).toBe(409);
  });

  it('keeps the access checks: tenant 403, another landlord 404, not the recorder 403', async () => {
    const s = await setup();
    await s.seal();
    expect((await s.seal({}, ids.rohan)).status).toBe(403);
    expect((await s.seal({}, ids.vikram)).status).toBe(404);
    s.insp.recorder_id = ids.vikram;
    expect((await s.seal()).status).toBe(403);
  });

  it('still answers 200 after the report was issued, since it changes nothing', async () => {
    const s = await setup();
    await s.seal();
    s.h.store.tenancies.find((t) => t.id === T1)!.status = 'REPORT_ISSUED';
    expect((await s.seal()).status).toBe(200);
    expect((await s.seal({ frames: [s.frames[0]] })).status).toBe(409);
  });

  it('a request that loses the claim to an identical one gets 200', async () => {
    const s = await setup();
    const real = s.h.store.sealInspection.bind(s.h.store);
    s.h.store.sealInspection = async (id, input) => {
      await real(id, input); // the twin commits first
      return real(id, input);
    };
    const r = await s.seal();
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ frameCount: 2, capturedAt: '2026-12-20T12:00:00.000Z' });
  });

  it('a request that loses the claim to a different one gets 409', async () => {
    const s = await setup();
    const real = s.h.store.sealInspection.bind(s.h.store);
    s.h.store.sealInspection = async (id, input) => {
      await real(id, { ...input, keepIds: [input.keepIds[0]!] });
      return real(id, input);
    };
    expect((await s.seal()).status).toBe(409);
  });
});

describe('POST /api/uploads/presign FRAME_RETRY', () => {
  it('signs the same key again with the stored type and length, in the order asked, spending nothing', async () => {
    const s = await setup();
    s.h.storage.presigned.length = 0;
    const r = await s.retry([s.urls[1]!.id, s.urls[0]!.id]);
    expect(r.status).toBe(201);
    expect((r.json as { id: string; key: string }[]).map((u) => [u.id, u.key])).toEqual([[s.urls[1]!.id, s.urls[1]!.key], [s.urls[0]!.id, s.urls[0]!.key]]);
    expect(Object.keys(r.json[0]).sort()).toEqual(['expiresAt', 'headers', 'id', 'key', 'url']);
    expect(s.h.storage.presigned).toEqual([
      { op: 'put', key: s.urls[1]!.key, contentType: 'image/png', contentLength: 2000, expiresInSeconds: UPLOAD_RULES.expirySeconds },
      { op: 'put', key: s.urls[0]!.key, contentType: 'image/png', contentLength: 1000, expiresInSeconds: UPLOAD_RULES.expirySeconds },
    ]);
    expect(s.insp.requested_frames).toBe(2);
    expect(s.h.store.frames).toHaveLength(2);
  });

  it('signs nothing for an id that is not a frame of this inspection, or a bad list', async () => {
    const s = await setup();
    s.h.storage.presigned.length = 0;
    expect((await s.retry([s.urls[0]!.id, uuid('99999999')])).status).toBe(409);
    const id = s.urls[0]!.id;
    for (const bad of [undefined, [], id, ['nope'], [id, id], [id, id.toUpperCase()], Array.from({ length: 61 }, () => uuid('99999999'))]) {
      expect((await s.retry(bad)).status, JSON.stringify(bad)?.slice(0, 60)).toBe(400);
    }
    expect(s.h.storage.presigned).toHaveLength(0);
  });

  it('has the same checks as FRAME', async () => {
    const s = await setup();
    const id = [s.urls[0]!.id];
    s.h.storage.presigned.length = 0;
    expect((await s.retry(id, ids.rohan)).status).toBe(403);
    expect((await s.retry(id, ids.vikram)).status).toBe(404);
    expect((await s.presign({ purpose: 'FRAME_RETRY', inspectionId: MISSING, frameIds: id })).status).toBe(404);
    s.insp.recorder_id = ids.vikram;
    expect((await s.retry(id)).status).toBe(403);
    s.insp.recorder_id = ids.ananya;
    s.h.store.tenancies.find((t) => t.id === T1)!.status = 'REPORT_ISSUED';
    expect((await s.retry(id)).status).toBe(409);
    s.h.store.tenancies.find((t) => t.id === T1)!.status = 'ACTIVE';
    expect((await s.seal()).status).toBe(200);
    expect((await s.retry(id)).status).toBe(409);
    expect(s.h.storage.presigned).toHaveLength(0);
  });
});

describe('the URL budget is 300', () => {
  it('is the server limit and the database constraint', () => {
    expect(UPLOAD_RULES.maxPresignedFramesPerInspection).toBe(300);
    const sql = readFileSync('migrations/20261229100600_url_budget.sql', 'utf8').replace(/--.*$/gm, '');
    expect(sql).toMatch(/requested_frames between 0 and 300/);
  });

  it('listFrames returns all 300 rows even when the Data API caps a response', async () => {
    const all = Array.from({ length: 300 }, (_, n) => ({ id: String(n) }));
    const ranges: number[][] = [];
    let options: unknown;
    const query = {
      select: (_c: string, o: unknown) => ((options = o), query),
      eq: () => query,
      order: () => query,
      range: async (from: number, to: number) => {
        ranges.push([from, to]);
        return { data: all.slice(from, Math.min(to + 1, from + 100)), error: null, count: all.length };
      },
    };
    const rows = await createPostgrestStore({ from: () => query } as never).listFrames('i');
    expect(rows).toEqual(all);
    expect(options).toEqual({ count: 'exact' });
    expect(ranges.map((r) => r[0])).toEqual([0, 100, 200]);
  });
});
