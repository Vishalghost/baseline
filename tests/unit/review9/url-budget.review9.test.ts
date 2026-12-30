// @vitest-environment node
// Review 9: the client's retries against the REAL /api routes. After two attempts in which S3 refused the PUTs
// (expired on a slow link, clock skew, a bucket or CORS mistake) the problem goes away. The third click must
// still be able to seal. docs/backend.md: "a seal is therefore possible for every state the server allowed".
import { afterEach, describe, expect, it, vi } from 'vitest';
import { uploadFrames, type UploadCache } from '../../../src/features/inspection/uploadFrames';
import { api, type UploadUrl } from '../../../src/lib/api';
// Loaded by a computed path so the app typecheck does not pull the server (and Node types) in, as in review6.
const load = (path: string) => import(/* @vite-ignore */ path);
const { T1, ids, seeded } = await load('../backend/fakes');

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('a full 60-frame inspection after two failed attempts', () => {
  it('can still be uploaded and sealed once S3 accepts uploads again', async () => {
    const h = seeded();
    const insp = h.store.inspections.find((i: { tenancy_id: string; kind: string }) => i.tenancy_id === T1 && i.kind === 'MOVE_OUT')!;
    vi.spyOn(api, 'requestUploadUrls').mockImplementation(async (_actor, inspectionId, sizes) => {
      const r = await h.call('POST', '/api/uploads/presign', { as: ids.ananya, body: { purpose: 'FRAME', inspectionId, sizes } });
      if (r.status !== 201) throw new Error(r.json.error.message);
      return r.json as UploadUrl[];
    });
    vi.spyOn(api, 'renewUploadUrls').mockImplementation(async (_actor, inspectionId, frameIds) => {
      const r = await h.call('POST', '/api/uploads/presign', { as: ids.ananya, body: { purpose: 'FRAME_RETRY', inspectionId, frameIds } });
      if (r.status !== 201) throw new Error(r.json.error.message);
      return r.json as UploadUrl[];
    });
    let s3Works = false;
    vi.stubGlobal('fetch', async (url: string, init: { body: Blob }) => {
      if (!s3Works) return new Response(null, { status: 403 });
      h.storage.put(new URL(url).pathname.slice(1), init.body.size);
      return new Response(null, { status: 200 });
    });
    const items = Array.from({ length: 60 }, (_, n) => ({
      room: 'Kitchen',
      frame: { blob: new Blob([new Uint8Array(10)], { type: 'image/jpeg' }), meta: { id: `p${n}` } } as never,
    }));
    const cache: UploadCache = new Map();
    const attempt = () => uploadFrames({ role: 'landlord', userId: ids.ananya }, insp.id, items, cache, () => {});

    await expect(attempt()).rejects.toThrow(/did not upload/);
    await expect(attempt()).rejects.toThrow(/did not upload/);
    s3Works = true;
    const stored = await attempt(); // today: "Too many upload URLs were requested for this inspection (at most 120)..."
    const seal = await h.call('POST', `/api/inspections/${insp.id}/seal`, {
      as: ids.ananya, body: { rooms: ['Kitchen'], frames: stored.frames },
    });
    expect(seal.status).toBe(200);
  });
});
