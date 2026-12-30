// @vitest-environment node
// What happens to S3 objects around a seal: nothing destructive before the database claim, a committed seal is
// never reported as a failure, late uploads are swept once, and each frame URL signs that frame's exact size.
import { readFileSync } from 'node:fs';
import { ListObjectsV2Command, type S3Client } from '@aws-sdk/client-s3';
import { describe, expect, it, vi } from 'vitest';
import { createS3Storage } from '../../../server/s3';
import { createPostgrestStore } from '../../../server/store/postgrestStore';
import { UPLOAD_RULES, frameKey, issuePhotoKey } from '../../../server/uploads';
import { T1, T2, ids, seeded, uuid, type Harness } from './fakes';

const moveOut = (h: Harness, t = T1) => h.store.inspections.find((i) => i.tenancy_id === t && i.kind === 'MOVE_OUT')!;

/** Registers n frames straight in the store (no presign), each signed for 1000 bytes. */
async function register(h: Harness, n: number) {
  const insp = moveOut(h);
  const rows = Array.from({ length: n }, () => {
    const id = uuid('99999999');
    return {
      id, tenancy_id: T1, kind: 'FRAME' as const, inspection_id: insp.id, uploader_id: ids.ananya,
      s3_key: frameKey(T1, insp.id, id, 'image/jpeg'), content_type: 'image/jpeg', max_bytes: 1000,
    };
  });
  await h.store.registerFrames(insp.id, rows, 120);
  return { insp, rows };
}

const seal = (h: Harness, id: string, extra: object = {}) =>
  h.call('POST', `/api/inspections/${id}/seal`, { as: ids.ananya, body: { rooms: ['Kitchen'], ...extra } });

describe('oversize objects are removed only after the seal is claimed', () => {
  async function oneGoodOneBig() {
    const h = seeded();
    const { insp, rows } = await register(h, 2);
    const [good, big] = rows as [(typeof rows)[0], (typeof rows)[0]];
    h.storage.put(good.s3_key, 1000);
    h.storage.put(big.s3_key, 1001);
    return { h, insp, good, big };
  }

  it('a seal refused for a missing frame deletes nothing', async () => {
    const { h, insp, big } = await oneGoodOneBig();
    expect((await seal(h, insp.id)).status).toBe(409);
    expect(h.storage.objects.has(big.s3_key)).toBe(true);
    expect(h.store.frames).toHaveLength(2);
  });

  it('a seal that loses the claim deletes nothing', async () => {
    const { h, insp, big } = await oneGoodOneBig();
    h.store.sealInspection = async () => null;
    expect((await seal(h, insp.id, { allowPartial: true })).status).toBe(409);
    expect(h.storage.objects.has(big.s3_key)).toBe(true);
    expect(h.storage.objects.size).toBe(2);
  });

  it('a winning seal drops the row first and deletes the object afterwards', async () => {
    const { h, insp, good, big } = await oneGoodOneBig();
    const real = h.store.sealInspection.bind(h.store);
    let presentAtClaim: boolean | null = null;
    h.store.sealInspection = async (id, input) => {
      presentAtClaim = h.storage.objects.has(big.s3_key);
      expect(input.keepIds).toEqual([good.id]);
      return real(id, input);
    };
    const r = await seal(h, insp.id, { allowPartial: true });
    expect(r.status).toBe(200);
    expect(presentAtClaim).toBe(true);
    expect(h.storage.objects.has(big.s3_key)).toBe(false);
    expect(h.storage.objects.has(good.s3_key)).toBe(true);
    expect(h.store.frames.map((f) => f.id)).toEqual([good.id]);
  });
});

describe('a committed seal is not lost when the database cannot be read back', () => {
  it('answers 200 with the sealed inspection and deletes the removed objects', async () => {
    const h = seeded();
    const { insp, rows } = await register(h, 2);
    h.storage.put(rows[0]!.s3_key, 1000);
    h.storage.put(rows[1]!.s3_key, 1001);

    // The real Store over a Data API whose rpc commits and whose reads of `inspections` then fail.
    const commit = h.store.sealInspection.bind(h.store);
    const failed = { data: null, error: { message: 'connection reset' } };
    const query = { select: () => query, eq: () => query, single: async () => failed, maybeSingle: async () => failed };
    const db = {
      rpc: async (_name: string, a: { p_id: string; p_rooms: string[]; p_keep: string[]; p_at: string }) => {
        const done = await commit(a.p_id, { rooms: a.p_rooms, keepIds: a.p_keep, at: a.p_at });
        return { data: done ? done.removedKeys : null, error: null };
      },
      from: () => query,
    };
    h.store.sealInspection = createPostgrestStore(db as never).sealInspection;

    const r = await seal(h, insp.id, { allowPartial: true });
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ id: insp.id, kind: 'MOVE_OUT', capturedAt: '2026-12-20T12:00:00.000Z', frameCount: 1, rooms: ['Kitchen'] });
    expect(h.storage.objects.has(rows[1]!.s3_key)).toBe(false);
    expect(h.storage.objects.has(rows[0]!.s3_key)).toBe(true);
  });
});

/** Lets the detached sweep run to its end (every fake resolves in microtasks). */
const settle = () => new Promise((r) => setTimeout(r, 0));

describe('late-upload orphans are swept once, after the frame URLs have expired', () => {
  const SEALED = Date.parse('2026-12-20T12:00:00.000Z');
  const wait = (UPLOAD_RULES.expirySeconds + UPLOAD_RULES.orphanSweepMarginSeconds) * 1000;

  async function sealedWithOrphan() {
    const h = seeded();
    const { insp, rows } = await register(h, 2);
    h.storage.put(rows[0]!.s3_key, 1000);
    expect((await seal(h, insp.id, { allowPartial: true })).status).toBe(200);
    // The URL of the removed frame is used after the seal.
    const orphan = rows[1]!.s3_key;
    h.storage.put(orphan, 1000);
    const elsewhere = [
      frameKey(T2, moveOut(h, T2).id, uuid('99999999'), 'image/jpeg'),
      frameKey(T1, uuid('44444444'), uuid('99999999'), 'image/jpeg'),
      issuePhotoKey(T1, uuid('99999999'), 'image/jpeg'),
    ];
    for (const k of elsewhere) h.storage.put(k, 1000);
    let clock = SEALED;
    h.deps.now = () => new Date(clock);
    const list = vi.spyOn(h.storage, 'list');
    const read = async (as: string = ids.ananya) => {
      const r = await h.call('GET', `/api/photos/${rows[0]!.id}`, { as });
      await settle();
      return r;
    };
    return { h, insp, kept: rows[0]!.s3_key, orphan, elsewhere, list, read, at: (ms: number) => (clock = SEALED + ms) };
  }

  it('deletes only objects of that inspection that have no frame row', async () => {
    const s = await sealedWithOrphan();
    s.at(wait + 1000);
    expect((await s.read()).status).toBe(200);
    expect(s.h.storage.objects.has(s.orphan)).toBe(false);
    expect(s.h.storage.objects.has(s.kept)).toBe(true);
    for (const k of s.elsewhere) expect(s.h.storage.objects.has(k)).toBe(true);
    expect(s.list).toHaveBeenCalledExactlyOnceWith(`t/${T1}/frames/${s.insp.id}/`);
    expect(s.insp.orphans_swept_at).toBe(new Date(SEALED + wait + 1000).toISOString());
  });

  it('does nothing while a frame URL could still be in use', async () => {
    const s = await sealedWithOrphan();
    s.at(wait - 1000);
    await s.read();
    expect(s.h.storage.objects.has(s.orphan)).toBe(true);
    expect(s.insp.orphans_swept_at ?? null).toBeNull();
  });

  it('parallel and repeated reads sweep once', async () => {
    const s = await sealedWithOrphan();
    s.at(wait + 1000);
    await Promise.all([s.read(), s.read(), s.read(), s.read()]);
    await s.read();
    expect(s.list).toHaveBeenCalledTimes(1);
  });

  it('a failed listing leaves the read working and can be tried again', async () => {
    const s = await sealedWithOrphan();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    s.list.mockRejectedValueOnce(new Error('AccessDenied'));
    s.at(wait + 1000);
    expect((await s.read()).status).toBe(200);
    expect(s.insp.orphans_swept_at).toBeNull();
    await s.read();
    expect(s.h.storage.objects.has(s.orphan)).toBe(false);
    warn.mockRestore();
  });

  it('a failed delete can be tried again', async () => {
    const s = await sealedWithOrphan();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(s.h.storage, 'remove').mockRejectedValueOnce(new Error('SlowDown'));
    s.at(wait + 1000);
    await s.read();
    expect(s.insp.orphans_swept_at).toBeNull();
    await s.read();
    expect(s.h.storage.objects.has(s.orphan)).toBe(false);
    warn.mockRestore();
  });

  it('the read does not wait for the sweep', async () => {
    const s = await sealedWithOrphan();
    s.list.mockReturnValue(new Promise<string[]>(() => {}));
    s.at(wait + 1000);
    expect((await s.read()).status).toBe(200);
  });

  it('deletes nothing when the database shows fewer frames than were sealed', async () => {
    const s = await sealedWithOrphan();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    s.h.store.listFrames = async () => [];
    s.at(wait + 1000);
    await s.read();
    expect(s.h.storage.objects.has(s.kept)).toBe(true);
    expect(s.h.storage.objects.has(s.orphan)).toBe(true);
    warn.mockRestore();
  });

  it('a caller who may not read the photo triggers nothing', async () => {
    const s = await sealedWithOrphan();
    s.at(wait + 1000);
    expect((await s.read(ids.vikram)).status).toBe(404);
    expect(s.list).not.toHaveBeenCalled();
  });
});

describe('S3 list', () => {
  it('follows continuation tokens and returns every key under the prefix', async () => {
    const seen: unknown[] = [];
    const client = {
      async send(command: ListObjectsV2Command) {
        expect(command).toBeInstanceOf(ListObjectsV2Command);
        seen.push(command.input);
        return command.input.ContinuationToken
          ? { Contents: [{ Key: 'p/c' }], IsTruncated: false }
          : { Contents: [{ Key: 'p/a' }, { Key: 'p/b' }], IsTruncated: true, NextContinuationToken: 'next' };
      },
    };
    const storage = createS3Storage({ bucket: 'b', region: 'us-east-1', client: client as unknown as S3Client });
    expect(await storage.list('p/')).toEqual(['p/a', 'p/b', 'p/c']);
    expect(seen).toEqual([
      { Bucket: 'b', Prefix: 'p/', ContinuationToken: undefined },
      { Bucket: 'b', Prefix: 'p/', ContinuationToken: 'next' },
    ]);
  });
});

describe('FRAME presign takes one exact size per frame', () => {
  const ask = (h: Harness, body: object) =>
    h.call('POST', '/api/uploads/presign', { as: ids.ananya, body: { purpose: 'FRAME', inspectionId: moveOut(h).id, ...body } });

  it('signs each URL with its own length, in order, and stores it as that frame\'s limit', async () => {
    const h = seeded();
    const sizes = [1234, 1, UPLOAD_RULES.maxBytes];
    const r = await ask(h, { sizes });
    expect(r.status).toBe(201);
    const urls = r.json as { id: string; key: string }[];
    expect(h.storage.presigned.map((p) => p.contentLength)).toEqual(sizes);
    expect(h.storage.presigned.map((p) => p.key)).toEqual(urls.map((u) => u.key));
    expect(urls.map((u) => h.store.frames.find((f) => f.id === u.id)!.max_bytes)).toEqual(sizes);
    expect(moveOut(h).requested_frames).toBe(3);
  });

  it('refuses a bad list and the old count/size shape, reserving nothing', async () => {
    const h = seeded();
    const bad = [
      {}, { sizes: [] }, { sizes: 1000 }, { sizes: [0] }, { sizes: [1.5] }, { sizes: ['10'] }, { sizes: [null] },
      { sizes: [10, UPLOAD_RULES.maxBytes + 1] },
      { sizes: Array.from({ length: UPLOAD_RULES.maxFramesPerInspection + 1 }, () => 10) },
      { count: 1, size: 1000 },
    ];
    for (const body of bad) expect((await ask(h, body)).status, JSON.stringify(body).slice(0, 80)).toBe(400);
    expect(h.storage.presigned).toHaveLength(0);
    expect(moveOut(h).requested_frames).toBe(0);
  });
});

describe('the orphan sweep migration (20261229100400)', () => {
  // The real proof is orphan-sweep.db.sh; this stops the column or the trigger exception from being lost.
  it('adds the column and lets only that column change on a sealed inspection', () => {
    const sql = readFileSync('migrations/20261229100400_orphan_sweep.sql', 'utf8').replace(/--.*$/gm, '');
    expect(sql).toMatch(/add column orphans_swept_at timestamptz;/);
    expect(sql).toMatch(/to_jsonb\(new\) - 'orphans_swept_at'\) is distinct from \(to_jsonb\(old\) - 'orphans_swept_at'/);
    expect(sql).toMatch(/set search_path = ''/);
    expect(sql).not.toMatch(/security definer|grant /i);
  });
});

describe('the real Store claims the sweep in one conditional update', () => {
  it('updates only an unclaimed row sealed before the cutoff, and releases only its own claim', async () => {
    const calls: unknown[][] = [];
    let rows: unknown[] = [{ id: 'i' }];
    const query: Record<string, unknown> = { then: (done: (v: unknown) => void) => done({ data: rows, error: null }) };
    for (const m of ['update', 'eq', 'is', 'lt', 'select']) query[m] = (...a: unknown[]) => (calls.push([m, ...a]), query);
    const store = createPostgrestStore({ from: (t: string) => (calls.push(['from', t]), query) } as never);

    expect(await store.claimOrphanSweep('i', 'now', 'cutoff')).toBe(true);
    expect(calls).toEqual([
      ['from', 'inspections'], ['update', { orphans_swept_at: 'now' }], ['eq', 'id', 'i'],
      ['is', 'orphans_swept_at', null], ['lt', 'captured_at', 'cutoff'], ['select', 'id'],
    ]);
    rows = [];
    expect(await store.claimOrphanSweep('i', 'now', 'cutoff')).toBe(false);
    calls.length = 0;
    await store.releaseOrphanSweep('i', 'now');
    expect(calls).toEqual([['from', 'inspections'], ['update', { orphans_swept_at: null }], ['eq', 'id', 'i'], ['eq', 'orphans_swept_at', 'now']]);
  });
});
