// @vitest-environment node
// QA review of the Gen 3 backend: photo upload defects. Every test states the CORRECT behaviour.
import { describe, expect, it, vi } from 'vitest';
import { createS3Storage } from '../../../server/s3';
import { T1, ids, seeded } from '../backend/fakes';

// No injected client: this is the client production builds. The credentials are fake and nothing is sent.
vi.stubEnv('AWS_ACCESS_KEY_ID', 'AKIAFAKEFAKEFAKEFAKE');
vi.stubEnv('AWS_SECRET_ACCESS_KEY', 'fake-secret');
const storage = createS3Storage({ bucket: 'baseline-test-bucket', region: 'us-east-1' });
const put = () => storage.presignPut({ key: 't/a/issues/b.jpg', contentType: 'image/jpeg', contentLength: 1234, expiresInSeconds: 300 });

const openMoveOut = (h: ReturnType<typeof seeded>) => h.store.inspections.find((i) => i.tenancy_id === T1 && i.kind === 'MOVE_OUT')!;
const presignFrames = (h: ReturnType<typeof seeded>, inspectionId: string, count: number) =>
  h.call('POST', '/api/uploads/presign', { as: ids.ananya, body: { purpose: 'FRAME', inspectionId, sizes: Array(count).fill(1000) } });
const seal = (h: ReturnType<typeof seeded>, id: string) =>
  h.call('POST', `/api/inspections/${id}/seal`, { as: ids.ananya, body: { rooms: ['Kitchen'] } });

describe('presigned PUT URL (real SDK signer, offline)', () => {
  it('BE-01 does not bake the CRC32 of an empty body into the URL', async () => {
    const url = new URL((await put()).url);
    expect(url.searchParams.get('x-amz-checksum-crc32')).toBeNull();
    expect(url.searchParams.get('x-amz-sdk-checksum-algorithm')).toBeNull();
  });

  it('BE-04 is write-once (If-None-Match signed), so sealed evidence cannot be overwritten', async () => {
    const out = await put();
    expect(new URL(out.url).searchParams.get('X-Amz-SignedHeaders')).toContain('if-none-match');
  });
});

describe('sealing while uploads are still in flight', () => {
  it('BE-02 a too-early seal can be retried once the uploads finish', async () => {
    const h = seeded();
    const i = openMoveOut(h);
    const urls = (await presignFrames(h, i.id, 60)).json as { key: string }[];
    expect((await seal(h, i.id)).status).toBe(409); // "uploads still in progress" (manager decision BE-02: 409, state unchanged)
    for (const u of urls) h.storage.put(u.key, 1000); // the uploads now finish
    const retry = await seal(h, i.id);
    expect({ status: retry.status, message: retry.json.error?.message, rows: h.store.frames.length }).toEqual({ status: 200, message: undefined, rows: 60 });
  });

  it('BE-02b after a too-early seal the landlord can still get upload URLs', async () => {
    const h = seeded();
    const i = openMoveOut(h);
    await presignFrames(h, i.id, 60);
    await seal(h, i.id);
    expect((await presignFrames(h, i.id, 1)).status).toBe(201);
  });
});

describe('upload limits', () => {
  const issuePresign = (h: ReturnType<typeof seeded>, extra: object = {}) =>
    h.call('POST', '/api/uploads/presign', { as: ids.rohan, body: { purpose: 'ISSUE_PHOTO', tenancyId: T1, ...extra } });

  it('BE-03a refuses to sign a PUT of unbounded size', async () => {
    const h = seeded();
    const r = await issuePresign(h);
    expect({ status: r.status, signedLength: h.storage.presigned[0]?.contentLength }).toEqual({ status: 400, signedLength: undefined });
  });

  it('BE-03b caps how many issue-photo URLs one tenant can mint', async () => {
    const h = seeded();
    const statuses: number[] = [];
    for (let n = 0; n < 200; n++) statuses.push((await issuePresign(h, { size: 5_000_000 })).status);
    expect(statuses.filter((s) => s === 201).length).toBeLessThan(200);
  });

  it('BE-08 deletes an oversize issue photo when attaching it is refused (docs/backend.md section 4)', async () => {
    const h = seeded();
    const [u] = (await issuePresign(h, { size: 1000 })).json as { id: string; key: string }[];
    h.storage.put(u!.key, 50 * 1024 * 1024);
    const r = await h.call('POST', `/api/tenancies/${T1}/issues`, { as: ids.rohan, body: { room: 'Kitchen', title: 'Leak', photoId: u!.id } });
    expect(r.status).toBe(400);
    expect(h.storage.objects.has(u!.key)).toBe(false);
  });
});
