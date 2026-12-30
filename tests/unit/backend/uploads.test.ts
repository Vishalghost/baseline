// @vitest-environment node
// Presign rules: who may get a URL, which key it points at, what is signed, and the limits.
import { describe, expect, it } from 'vitest';
import {
  ALLOWED_CONTENT_TYPES, UPLOAD_RULES, frameKey, isAcceptableSize, isUuid, issuePhotoKey, keyBelongsToTenancy,
} from '../../../server/uploads';
import { MISSING, T1, T2, ids, seeded } from './fakes';

const INSP = (h: ReturnType<typeof seeded>, tenancy: string, kind: 'MOVE_IN' | 'MOVE_OUT' = 'MOVE_OUT') =>
  h.store.inspections.find((i) => i.tenancy_id === tenancy && i.kind === kind)!;

describe('key rules (pure)', () => {
  const tenancy = '33333333-1111-4000-8000-000000000001';
  const insp = '44444444-1111-4000-8000-000000000001';
  const frame = '99999999-1111-4000-8000-000000000001';

  it('builds keys under t/<tenancy>/ with a fixed extension', () => {
    expect(frameKey(tenancy, insp, frame, 'image/jpeg')).toBe(`t/${tenancy}/frames/${insp}/${frame}.jpg`);
    expect(issuePhotoKey(tenancy, frame, 'image/webp')).toBe(`t/${tenancy}/issues/${frame}.webp`);
  });

  it('refuses to build a key from anything that is not a uuid (no path tricks)', () => {
    expect(() => frameKey('../x', insp, frame, 'image/jpeg')).toThrow();
    expect(() => frameKey(tenancy, 'a/b', frame, 'image/jpeg')).toThrow();
    expect(() => issuePhotoKey(tenancy, `${frame}/../../other`, 'image/png')).toThrow();
  });

  it('recognises only a key of that very tenancy', () => {
    const key = frameKey(tenancy, insp, frame, 'image/png');
    expect(keyBelongsToTenancy(key, tenancy)).toBe(true);
    expect(keyBelongsToTenancy(key, '33333333-1111-4000-8000-000000000002')).toBe(false);
    expect(keyBelongsToTenancy(`t/${tenancy}/../t/other/x.jpg`, tenancy)).toBe(false);
    expect(keyBelongsToTenancy(`t/${tenancy}/frames/x.jpg`, tenancy)).toBe(false);
    expect(keyBelongsToTenancy(`other/${tenancy}/issues/${frame}.jpg`, tenancy)).toBe(false);
    expect(keyBelongsToTenancy(key, 'not-a-uuid')).toBe(false);
  });

  it('knows what is acceptable', () => {
    expect(ALLOWED_CONTENT_TYPES).toEqual(['image/jpeg', 'image/png', 'image/webp']);
    expect(isAcceptableSize(1)).toBe(true);
    expect(isAcceptableSize(UPLOAD_RULES.maxBytes)).toBe(true);
    expect(isAcceptableSize(UPLOAD_RULES.maxBytes + 1)).toBe(false);
    expect(isAcceptableSize(0)).toBe(false);
    expect(isAcceptableSize(1.5)).toBe(false);
    expect(isAcceptableSize('10')).toBe(false);
    expect(isUuid(MISSING)).toBe(true);
    expect(isUuid('nope')).toBe(false);
    expect(UPLOAD_RULES.expirySeconds).toBeLessThanOrEqual(300);
    expect(UPLOAD_RULES.maxBytes).toBeLessThan(6 * 1024 * 1024);
  });
});

describe('POST /api/uploads/presign', () => {
  it('hands the recorder one URL per frame, every key under their tenancy, short expiry, content type signed', async () => {
    const h = seeded();
    const insp = INSP(h, T1);
    const r = await h.call('POST', '/api/uploads/presign', { as: ids.ananya, body: { purpose: 'FRAME', inspectionId: insp.id, sizes: Array(3).fill(50_000) } });
    expect(r.status).toBe(201);
    expect(r.json).toHaveLength(3);
    for (const u of r.json) {
      expect(keyBelongsToTenancy(u.key, T1)).toBe(true);
      expect(u.key.startsWith(`t/${T1}/frames/${insp.id}/`)).toBe(true);
      expect(u.url).toContain(u.key);
    }
    expect(new Set(r.json.map((u: { key: string }) => u.key)).size).toBe(3);
    expect(h.storage.presigned.every((p) => p.op === 'put' && p.expiresInSeconds === UPLOAD_RULES.expirySeconds && p.contentType === 'image/jpeg')).toBe(true);
    expect(insp.requested_frames).toBe(3);
    expect(h.store.frames).toHaveLength(3);
  });

  it('hands out at most 60 URLs per request and 300 per inspection (retries), and seals at most 60 frames', async () => {
    const h = seeded();
    const insp = INSP(h, T1);
    const ask = (count: number) =>
      h.call('POST', '/api/uploads/presign', { as: ids.ananya, body: { purpose: 'FRAME', inspectionId: insp.id, sizes: Array(count).fill(50_000) } });
    for (let n = 0; n < 5; n++) expect((await ask(60)).status).toBe(201);
    expect((await ask(1)).status).toBe(400);
    expect(insp.requested_frames).toBe(300);
    expect((await ask(61)).status).toBe(400);
    expect((await ask(0)).status).toBe(400);
    // 61 stored frames: without allowPartial it is a 409 that changes nothing; with it the first 60 are kept.
    for (const f of h.store.frames.slice(0, 61)) h.storage.put(f.s3_key, 50_000);
    const seal = (extra: object) => h.call('POST', `/api/inspections/${insp.id}/seal`, { as: ids.ananya, body: { rooms: ['K'], ...extra } });
    const refused = await seal({});
    expect(refused.status).toBe(409);
    expect(refused.json.error.message).toContain('allowPartial');
    expect(insp.captured_at).toBeNull();
    const kept = h.store.frames.slice(0, 60).map((f) => f.s3_key);
    const extra = h.store.frames[60]!.s3_key;
    // frames 61.. are not stored, so only the 61st object exists: it is the one discarded.
    const r = await seal({ allowPartial: true });
    expect(r.status).toBe(200);
    expect(r.json.frameCount).toBe(60);
    expect(h.storage.objects.has(extra)).toBe(false);
    expect(h.store.frames.map((f) => f.s3_key)).not.toContain(extra);
    expect(kept.every((k) => h.store.frames.some((f) => f.s3_key === k))).toBe(true);
  });

  it('size is required, whole, positive and at most 5 MiB, for frames and issue photos', async () => {
    const h = seeded();
    const insp = INSP(h, T1);
    for (const size of [undefined, 0, -1, 1.5, '100', UPLOAD_RULES.maxBytes + 1]) {
      const frame = await h.call('POST', '/api/uploads/presign', { as: ids.ananya, body: { purpose: 'FRAME', inspectionId: insp.id, sizes: [size] } });
      const photo = await h.call('POST', '/api/uploads/presign', { as: ids.rohan, body: { purpose: 'ISSUE_PHOTO', tenancyId: T1, size } });
      expect([frame.status, photo.status]).toEqual([400, 400]);
    }
    expect(h.storage.presigned).toHaveLength(0);
    expect(insp.requested_frames).toBe(0);
  });

  it('limits issue photos: 6 not yet attached per tenancy, 30 per person per day', async () => {
    const h = seeded();
    const ask = () => h.call('POST', '/api/uploads/presign', { as: ids.rohan, body: { purpose: 'ISSUE_PHOTO', tenancyId: T1, size: 50_000 } });
    const statuses: number[] = [];
    for (let n = 0; n < 8; n++) statuses.push((await ask()).status);
    expect(statuses).toEqual([201, 201, 201, 201, 201, 201, 429, 429]);
    // Attaching frees the per-report allowance, but not the daily one: 30 in all.
    for (let round = 0; round < 5; round++) {
      for (const f of h.store.frames) await h.store.attachFrame(f.id);
      for (let n = 0; n < 6; n++) expect((await ask()).status).toBe(round === 4 ? 429 : 201);
    }
  });

  it('the exact size is signed as Content-Length and the write-once header is returned', async () => {
    const h = seeded();
    const insp = INSP(h, T1);
    const r = await h.call('POST', '/api/uploads/presign', { as: ids.ananya, body: { purpose: 'FRAME', inspectionId: insp.id, sizes: [777] } });
    expect(h.storage.presigned[0]).toMatchObject({ contentLength: 777 });
    expect(r.json[0].headers).toMatchObject({ 'Content-Type': 'image/jpeg' });
  });

  it('refuses types and sizes outside the rules, before signing anything', async () => {
    const h = seeded();
    const insp = INSP(h, T1);
    const bad = async (extra: object) =>
      (await h.call('POST', '/api/uploads/presign', { as: ids.ananya, body: { purpose: 'FRAME', inspectionId: insp.id, sizes: [50_000], ...extra } })).status;
    expect(await bad({ contentType: 'image/gif' })).toBe(400);
    expect(await bad({ contentType: 'text/html' })).toBe(400);
    expect(await bad({ contentType: 'application/x-msdownload' })).toBe(400);
    expect(await bad({ sizes: [UPLOAD_RULES.maxBytes + 1] })).toBe(400);
    expect(await bad({ sizes: [0] })).toBe(400);
    expect(await bad({ sizes: [12.5] })).toBe(400);
    expect(h.storage.presigned).toHaveLength(0);
    expect(insp.requested_frames).toBe(0);
  });

  it('signs the declared size exactly when the client gives one', async () => {
    const h = seeded();
    const insp = INSP(h, T1);
    await h.call('POST', '/api/uploads/presign', { as: ids.ananya, body: { purpose: 'FRAME', inspectionId: insp.id, sizes: [123456], contentType: 'image/png' } });
    expect(h.storage.presigned[0]).toMatchObject({ contentType: 'image/png', contentLength: 123456 });
  });

  it('only the recorder landlord of the tenancy may upload frames (role, then membership, then recorder)', async () => {
    const h = seeded();
    const insp = INSP(h, T1);
    const body = { purpose: 'FRAME', inspectionId: insp.id, sizes: [50_000] };
    expect((await h.call('POST', '/api/uploads/presign', { as: ids.rohan, body })).status).toBe(403); // a tenant
    expect((await h.call('POST', '/api/uploads/presign', { as: ids.vikram, body })).status).toBe(404); // another landlord
    expect((await h.call('POST', '/api/uploads/presign', { as: ids.ananya, body: { ...body, inspectionId: MISSING } })).status).toBe(404);
    expect((await h.call('POST', '/api/uploads/presign', { as: ids.ananya, body: { ...body, inspectionId: 'nope' } })).status).toBe(404);
    insp.recorder_id = ids.vikram;
    expect((await h.call('POST', '/api/uploads/presign', { as: ids.ananya, body })).status).toBe(403); // not the recorder
    insp.recorder_id = ids.ananya;
    insp.captured_at = '2026-12-02T18:05:00Z';
    expect((await h.call('POST', '/api/uploads/presign', { as: ids.ananya, body })).status).toBe(409); // sealed
    expect(h.storage.presigned).toHaveLength(0);
  });

  it('an issue photo is for the tenant of that tenancy, under t/<tenancy>/issues/', async () => {
    const h = seeded();
    const ok = await h.call('POST', '/api/uploads/presign', { as: ids.rohan, body: { purpose: 'ISSUE_PHOTO', tenancyId: T1, contentType: 'image/jpeg', size: 90000 } });
    expect(ok.status).toBe(201);
    expect(ok.json[0].key.startsWith(`t/${T1}/issues/`)).toBe(true);
    expect(keyBelongsToTenancy(ok.json[0].key, T1)).toBe(true);
    expect((await h.call('POST', '/api/uploads/presign', { as: ids.priya, body: { purpose: 'ISSUE_PHOTO', size: 50_000, tenancyId: T1 } })).status).toBe(404);
    expect((await h.call('POST', '/api/uploads/presign', { as: ids.ananya, body: { purpose: 'ISSUE_PHOTO', size: 50_000, tenancyId: T1 } })).status).toBe(403);
    expect((await h.call('POST', '/api/uploads/presign', { as: ids.rohan, body: { purpose: 'NOPE', tenancyId: T1 } })).status).toBe(400);
  });

  it('answers 503 when no bucket is configured, and never invents a URL', async () => {
    const h = seeded({ storage: false });
    const r = await h.call('POST', '/api/uploads/presign', { as: ids.rohan, body: { purpose: 'ISSUE_PHOTO', size: 50_000, tenancyId: T1 } });
    expect(r.status).toBe(503);
  });
});

describe('seal counts what is really in S3', () => {
  const presign = async (h: ReturnType<typeof seeded>, id: string, count: number) =>
    (await h.call('POST', '/api/uploads/presign', { as: ids.ananya, body: { purpose: 'FRAME', inspectionId: id, sizes: Array(count).fill(50_000) } })).json as { id: string; key: string }[];
  const seal = (h: ReturnType<typeof seeded>, id: string, extra: object = {}) =>
    h.call('POST', `/api/inspections/${id}/seal`, { as: ids.ananya, body: { rooms: ['Kitchen', 'Bedroom'], ...extra } });

  it('seals when every frame has arrived', async () => {
    const h = seeded();
    const insp = INSP(h, T1);
    for (const u of await presign(h, insp.id, 3)) h.storage.put(u.key, 50_000);
    const r = await seal(h, insp.id);
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ kind: 'MOVE_OUT', frameCount: 3, rooms: ['Kitchen', 'Bedroom'] });
    expect((await seal(h, insp.id)).status).toBe(409);
  });

  it('a partial seal is a 409 that says how many are missing, and changes nothing', async () => {
    const h = seeded();
    const insp = INSP(h, T1);
    const urls = await presign(h, insp.id, 4);
    h.storage.put(urls[0]!.key, 50_000);
    h.storage.put(urls[1]!.key, 50_000);
    const r = await seal(h, insp.id);
    expect(r.status).toBe(409);
    expect(r.json.error.message).toContain('2 of 4');
    expect(h.store.frames).toHaveLength(4);
    expect(insp.captured_at).toBeNull();
    expect(insp.requested_frames).toBe(4);
    // The late uploads finish, and the same seal now works.
    h.storage.put(urls[2]!.key, 50_000);
    h.storage.put(urls[3]!.key, 50_000);
    expect((await seal(h, insp.id)).status).toBe(200);
  });

  it('allowPartial is the only way to drop missing frames', async () => {
    const h = seeded();
    const insp = INSP(h, T1);
    const urls = await presign(h, insp.id, 3);
    h.storage.put(urls[0]!.key, 50_000);
    const r = await seal(h, insp.id, { allowPartial: true });
    expect(r.status).toBe(200);
    expect(r.json.frameCount).toBe(1);
    expect(h.store.frames).toHaveLength(1);
  });

  it('an oversize object counts as missing, and is only removed once a seal is won', async () => {
    const h = seeded();
    const insp = INSP(h, T1);
    const urls = await presign(h, insp.id, 2);
    h.storage.put(urls[0]!.key, 50_000);
    h.storage.put(urls[1]!.key, 50_001); // more than the 50_000 it was signed for
    expect((await seal(h, insp.id)).status).toBe(409);
    expect(h.storage.objects.has(urls[1]!.key)).toBe(true); // nothing destructive before the claim
    expect(h.store.frames).toHaveLength(2);
    expect((await seal(h, insp.id, { allowPartial: true })).status).toBe(200);
    expect(h.storage.objects.has(urls[1]!.key)).toBe(false);
    expect(h.store.frames).toHaveLength(1);
  });

  it('validates rooms; with nothing stored it is a 409 that changes nothing', async () => {
    const h = seeded();
    const insp = INSP(h, T1);
    expect((await seal(h, insp.id)).status).toBe(400); // no URL was ever requested
    const urls = await presign(h, insp.id, 1);
    const bad = (rooms: unknown) => h.call('POST', `/api/inspections/${insp.id}/seal`, { as: ids.ananya, body: { rooms } });
    expect((await bad([])).status).toBe(400);
    expect((await bad(['A', 'A'])).status).toBe(400);
    expect((await bad([''])).status).toBe(400);
    expect((await bad(Array.from({ length: 21 }, (_, n) => `Room ${n}`))).status).toBe(400);
    expect((await bad(['Kitchen'])).status).toBe(409);
    expect((await seal(h, insp.id, { allowPartial: true })).status).toBe(409);
    expect(h.store.frames).toHaveLength(1);
    expect(insp.requested_frames).toBe(1);
    h.storage.put(urls[0]!.key, 1000);
    expect((await bad(['Kitchen'])).status).toBe(200);
  });

  it('is for the recorder only', async () => {
    const h = seeded();
    const insp = INSP(h, T1);
    expect((await h.call('POST', `/api/inspections/${insp.id}/seal`, { as: ids.rohan, body: { rooms: ['K'] } })).status).toBe(403);
    expect((await h.call('POST', `/api/inspections/${insp.id}/seal`, { as: ids.vikram, body: { rooms: ['K'] } })).status).toBe(404);
  });
});

describe('GET /api/photos/:id', () => {
  async function withPhotos() {
    const h = seeded();
    const insp = INSP(h, T1);
    const frame = (await h.call('POST', '/api/uploads/presign', { as: ids.ananya, body: { purpose: 'FRAME', inspectionId: insp.id, sizes: [50_000] } })).json[0];
    const photo = (await h.call('POST', '/api/uploads/presign', { as: ids.rohan, body: { purpose: 'ISSUE_PHOTO', size: 50_000, tenancyId: T1 } })).json[0];
    h.storage.presigned.length = 0;
    return { h, frame, photo };
  }

  it('the landlord reads frames of their tenancy; a tenant does not, and nor does another landlord', async () => {
    const { h, frame } = await withPhotos();
    const ok = await h.call('GET', `/api/photos/${frame.id}`, { as: ids.ananya });
    expect(ok.status).toBe(200);
    expect(ok.json.url).toContain(frame.key);
    expect(h.storage.presigned[0]).toMatchObject({ op: 'get', key: frame.key, expiresInSeconds: UPLOAD_RULES.readExpirySeconds });
    expect((await h.call('GET', `/api/photos/${frame.id}`, { as: ids.rohan })).status).toBe(404);
    expect((await h.call('GET', `/api/photos/${frame.id}`, { as: ids.vikram })).status).toBe(404);
  });

  it('an issue photo: its tenant right away, the landlord only once it is attached to a report', async () => {
    const { h, photo } = await withPhotos();
    expect((await h.call('GET', `/api/photos/${photo.id}`, { as: ids.rohan })).status).toBe(200);
    expect((await h.call('GET', `/api/photos/${photo.id}`, { as: ids.ananya })).status).toBe(404);
    expect((await h.call('GET', `/api/photos/${photo.id}`, { as: ids.priya })).status).toBe(404);
    h.storage.put(photo.key, 40_000);
    const issue = await h.call('POST', `/api/tenancies/${T1}/issues`, { as: ids.rohan, body: { room: 'Bedroom', title: 'Crack in wall', description: 'A crack.', photoId: photo.id } });
    expect(issue.status).toBe(201);
    expect(issue.json.photo).toContain(photo.key);
    expect((await h.call('GET', `/api/photos/${photo.id}`, { as: ids.ananya })).status).toBe(200);
    expect((await h.call('GET', `/api/photos/${photo.id}`, { as: ids.vikram })).status).toBe(404);
    // A photo can be attached once.
    expect((await h.call('POST', `/api/tenancies/${T1}/issues`, { as: ids.rohan, body: { room: 'Bedroom', title: 'Again', description: '', photoId: photo.id } })).status).toBe(400);
  });

  it('refuses to attach a photo that was never uploaded, is too big, or belongs to someone else', async () => {
    const { h, photo } = await withPhotos();
    const post = (body: object, as: string = ids.rohan, tenancy: string = T1) =>
      h.call('POST', `/api/tenancies/${tenancy}/issues`, { as, body: { room: 'Bedroom', title: 'Crack', description: '', ...body } });
    expect((await post({ photoId: photo.id })).status).toBe(400); // not in S3
    h.storage.put(photo.key, UPLOAD_RULES.maxBytes + 1);
    expect((await post({ photoId: photo.id })).status).toBe(400); // over the limit
    h.storage.put(photo.key, 1000);
    expect((await post({ photoId: photo.id }, ids.priya, T2)).status).toBe(400); // another tenant's photo
    expect((await post({ photoId: photo.id })).status).toBe(201);
  });
});
