// @vitest-environment node
// Independent review of the security fixes. Every test states the CORRECT behaviour, so a failure is a bug.
import { describe, expect, it, vi } from 'vitest';
// Loaded by path so the app tsconfig (no Node types) does not pull the server into its program.
/* eslint-disable @typescript-eslint/no-explicit-any */
const load = (path: string): Promise<any> => import(/* @vite-ignore */ path);
const { createS3Storage } = await load('../../../server/s3');
const { sanitizeModelText } = await load('../../../server/triageService');
const { T1, ids, seeded } = await load('../backend/fakes');

const photo = (h: any) =>
  h.call('POST', '/api/uploads/presign', { as: ids.rohan, body: { purpose: 'ISSUE_PHOTO', tenancyId: T1, size: 1000 } });
const moveOut = (h: any) => h.store.inspections.find((i: any) => i.tenancy_id === T1 && i.kind === 'MOVE_OUT');
const frames = async (h: any, count: number) =>
  (await h.call('POST', '/api/uploads/presign', { as: ids.ananya, body: { purpose: 'FRAME', inspectionId: moveOut(h).id, sizes: Array(count).fill(1000) } }))
    .json;
const seal = (h: any, extra: object = {}) =>
  h.call('POST', `/api/inspections/${moveOut(h).id}/seal`, { as: ids.ananya, body: { rooms: ['Kitchen'], ...extra } });

describe('BE-03 photo caps', () => {
  it('N1 photos that were never uploaded do not lock the tenant out forever', async () => {
    const h = seeded();
    for (let n = 0; n < 6; n++) await photo(h); // six failed or abandoned uploads
    h.deps.now = () => new Date('2027-03-01T12:00:00.000Z'); // months later, every URL long expired
    expect((await photo(h)).status).toBe(201);
  });

  it('N2 parallel requests cannot exceed the unattached-photo cap', async () => {
    const h = seeded();
    const statuses = await Promise.all(Array.from({ length: 50 }, async () => (await photo(h)).status));
    expect(statuses.filter((s: number) => s === 201).length).toBeLessThanOrEqual(6);
  });
});

describe('BE-02 retry budget', () => {
  it('N3 one extra uploaded frame beyond 60 does not make the inspection unsealable', async () => {
    const h = seeded();
    const all: any[] = [...(await frames(h, 60)), ...(await frames(h, 1))]; // a "lost" upload is re-requested
    for (const u of all) h.storage.put(u.key, 1000); // ...but the original had arrived after all
    expect((await seal(h, { allowPartial: true })).status).toBe(200);
  });
});

describe('gen3 adapter', () => {
  it('N4 returns the signed headers with each frame upload URL (the PUT fails without If-None-Match)', async () => {
    vi.stubGlobal('fetch', async () =>
      new Response(JSON.stringify([{ id: 'f', key: 'k', url: 'u', expiresAt: 'e', headers: { 'If-None-Match': '*' } }]), { status: 201 }),
    );
    const { gen3Api } = await load('../../../src/lib/gen3Api');
    const [u] = await gen3Api.requestUploadUrls({ userId: 'u', role: 'landlord' }, 'i', [10]);
    vi.unstubAllGlobals();
    expect(u).toHaveProperty('headers');
  });
});

describe('BE-09 landlord AI note', () => {
  it.each([
    ['bare domain link', 'Pay the deposit at evil-pay.com/claim now', 'evil-pay.com'],
    ['short link', 'Open bit.ly/x9Qz to approve', 'bit.ly'],
    ['UPI id', 'Send the fee to plumberfix@okaxis today', '@okaxis'],
  ])('N5 strips a %s', (_n: string, input: string, leaked: string) => {
    expect(sanitizeModelText(input)).not.toContain(leaked);
  });
});

describe('BE-03 signature (control: passes)', () => {
  it('signs content-length into the real presigned URL', async () => {
    vi.stubEnv('AWS_ACCESS_KEY_ID', 'AKIAFAKEFAKEFAKEFAKE');
    vi.stubEnv('AWS_SECRET_ACCESS_KEY', 'fake-secret');
    const s = createS3Storage({ bucket: 'b-test', region: 'us-east-1' });
    const { url } = await s.presignPut({ key: 't/a/issues/b.jpg', contentType: 'image/jpeg', contentLength: 12, expiresInSeconds: 60 });
    expect(new URL(url).searchParams.get('X-Amz-SignedHeaders')).toBe('content-length;content-type;host;if-none-match');
    vi.unstubAllEnvs();
  });
});
