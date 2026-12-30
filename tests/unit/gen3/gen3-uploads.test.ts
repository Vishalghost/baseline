// The browser adapter's upload and seal calls (fetch is stubbed; nothing is sent).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { gen3Api, putToSignedUrl } from '../../../src/lib/gen3Api';

const actor = { userId: 'u', role: 'landlord' as const };
const signed = { 'Content-Type': 'image/jpeg', 'Content-Length': '1000', 'If-None-Match': '*' };

afterEach(() => vi.unstubAllGlobals());

describe('N4 the signed headers reach the PUT', () => {
  it('requestUploadUrls sends the exact sizes and type and returns id and headers with each URL', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify([{ id: 'f', key: 'k', url: 'https://s3.test/k', expiresAt: 'e', headers: signed }]), { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    const [u] = await gen3Api.requestUploadUrls(actor, 'i', [1000], 'image/png');
    expect(u).toMatchObject({ id: 'f', headers: signed });
    const sent = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, { body: string }])[1].body);
    expect(sent).toEqual({ purpose: 'FRAME', inspectionId: 'i', sizes: [1000], contentType: 'image/png' });
  });

  it('renewUploadUrls asks for the same frames again', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify([{ id: 'f', key: 'k', url: 'u2', expiresAt: 'e', headers: signed }]), { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    const [u] = await gen3Api.renewUploadUrls(actor, 'i', ['f']);
    expect(u).toMatchObject({ id: 'f', url: 'u2', headers: signed });
    const sent = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, { body: string }])[1].body);
    expect(sent).toEqual({ purpose: 'FRAME_RETRY', inspectionId: 'i', frameIds: ['f'] });
  });

  it('sealInspection sends the frames to seal', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: 'i' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const frames = [{ id: 'f', room: 'Kitchen' }];
    await gen3Api.sealInspection(actor, 'i', { rooms: ['Kitchen'], frames });
    const sent = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, { body: string }])[1].body);
    expect(sent).toEqual({ rooms: ['Kitchen'], frames, allowPartial: false });
  });

  it('putToSignedUrl PUTs to the URL with exactly the signed headers, including If-None-Match', async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const blob = new Blob([new Uint8Array(1000)], { type: 'image/jpeg' });
    await putToSignedUrl({ url: 'https://s3.test/k', headers: signed }, blob);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, { method: string; headers: Record<string, string>; body: Blob }];
    expect(url).toBe('https://s3.test/k');
    expect(init.method).toBe('PUT');
    expect(init.headers).toEqual(signed);
    expect(init.body).toBe(blob);
  });
});

describe('N6 sealing can choose to drop frames that did not arrive', () => {
  it('sends allowPartial only when asked', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: 'i' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await gen3Api.sealInspection(actor, 'i', { rooms: ['Kitchen'] });
    await gen3Api.sealInspection(actor, 'i', { rooms: ['Kitchen'], allowPartial: true } as never);
    const bodies = fetchMock.mock.calls.map((c) => JSON.parse((c as unknown as [string, { body: string }])[1].body));
    expect(bodies[0]).toMatchObject({ rooms: ['Kitchen'], allowPartial: false });
    expect(bodies[1]).toMatchObject({ rooms: ['Kitchen'], allowPartial: true });
  });

  it('a 409 from the server keeps its message, which names the choice the client has', async () => {
    vi.stubGlobal('fetch', async () =>
      new Response(JSON.stringify({ error: { code: 'CONFLICT', message: '2 of 4 frames have not finished uploading. Wait and try again, or seal with only the 2 that finished (allowPartial).' } }), { status: 409 }),
    );
    await expect(gen3Api.sealInspection(actor, 'i', { rooms: ['K'] })).rejects.toThrow(/allowPartial/);
  });
});
