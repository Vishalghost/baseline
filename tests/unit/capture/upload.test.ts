import { describe, expect, it, vi } from 'vitest';
import { UploadError, uploadAll, uploadBlob } from '../../../src/capture/upload';

const blob = new Blob([new Uint8Array(100)], { type: 'image/jpeg' });
const target = { url: 'https://s3.example/put?sig=1' };
const ok = () => new Response(null, { status: 200 });
const st = (s: number) => new Response(null, { status: s });
const sleep = vi.fn(async () => {});

describe('uploadBlob', () => {
  it('PUTs the blob with content type and reports progress', async () => {
    const fetch = vi.fn(async () => ok());
    const onProgress = vi.fn();
    await uploadBlob(blob, target, { fetch, sleep, onProgress });
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(target.url);
    expect(init.method).toBe('PUT');
    expect((init.headers as Record<string, string>)['Content-Type']).toBe('image/jpeg');
    expect(init.body).toBe(blob);
    expect(onProgress.mock.calls).toEqual([[0, 100], [100, 100]]);
  });
  it('POSTs multipart with fields before the file', async () => {
    const fetch = vi.fn(async () => ok());
    await uploadBlob(blob, { url: 'u', method: 'POST', fields: { key: 'k', policy: 'p' } }, { fetch, sleep });
    const init = (fetch.mock.calls[0] as unknown as [string, RequestInit])[1];
    const keys = [...(init.body as FormData).keys()];
    expect(keys).toEqual(['key', 'policy', 'file']);
  });
  it('retries 5xx with exponential backoff then succeeds', async () => {
    const s = vi.fn<(ms: number) => Promise<void>>(async () => {});
    const fetch = vi.fn().mockResolvedValueOnce(st(503)).mockResolvedValueOnce(st(500)).mockResolvedValueOnce(ok());
    const onRetry = vi.fn();
    await uploadBlob(blob, target, { fetch, sleep: s, backoffMs: 100, onRetry });
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(s.mock.calls.map((c) => c[0])).toEqual([100, 200]);
    expect(onRetry).toHaveBeenCalledTimes(2);
  });
  it('retries network errors', async () => {
    const fetch = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(ok());
    await uploadBlob(blob, target, { fetch, sleep });
    expect(fetch).toHaveBeenCalledTimes(2);
  });
  it('gives up after 1 + 3 attempts', async () => {
    const fetch = vi.fn(async () => st(502));
    const err = await uploadBlob(blob, target, { fetch, sleep }).catch((e) => e);
    expect(err).toBeInstanceOf(UploadError);
    expect(err).toMatchObject({ code: 'upload-failed', status: 502, attempts: 4 });
    expect(fetch).toHaveBeenCalledTimes(4);
  });
  it('fails after repeated network errors with no status', async () => {
    const fetch = vi.fn(async () => { throw new TypeError('offline'); });
    const err = await uploadBlob(blob, target, { fetch, sleep, retries: 1 }).catch((e) => e);
    expect(err.status).toBeUndefined();
    expect(fetch).toHaveBeenCalledTimes(2);
  });
  it.each([400, 401, 403, 404])('does not retry %i', async (code) => {
    const fetch = vi.fn(async () => st(code));
    const err = await uploadBlob(blob, target, { fetch, sleep }).catch((e) => e);
    expect(err).toMatchObject({ status: code, attempts: 1 });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it('retries 429 and 408', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(st(429)).mockResolvedValueOnce(st(408)).mockResolvedValueOnce(ok());
    await uploadBlob(blob, target, { fetch, sleep });
    expect(fetch).toHaveBeenCalledTimes(3);
  });
  it('does not retry an abort', async () => {
    const fetch = vi.fn(async () => { throw Object.assign(new Error('x'), { name: 'AbortError' }); });
    await expect(uploadBlob(blob, target, { fetch, sleep })).rejects.toThrow(/aborted/i);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe('uploadAll', () => {
  const items = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `i${i}`, blob, target: { url: `u${i}` } }));
  it('respects concurrency 4 and reports aggregate progress', async () => {
    let active = 0, peak = 0;
    const fetch = vi.fn(async () => {
      active++; peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 5));
      active--;
      return ok();
    });
    const onProgress = vi.fn();
    const r = await uploadAll(items(10), { fetch, sleep, onProgress });
    expect(peak).toBe(4);
    expect(r.succeeded.length).toBe(10);
    expect(r.failed).toEqual([]);
    expect(onProgress).toHaveBeenLastCalledWith(1000, 1000);
  });
  it('reports per-item status and collects failures without rejecting', async () => {
    const fetch = vi.fn(async (url: string) => (url === 'u1' ? st(403) : ok()));
    const events: string[] = [];
    const r = await uploadAll(items(3), { fetch: fetch as unknown as typeof globalThis.fetch, sleep, onStatus: (id, s) => events.push(`${id}:${s}`) });
    expect(r.succeeded.sort()).toEqual(['i0', 'i2']);
    expect(r.failed.map((f) => f.id)).toEqual(['i1']);
    expect(events).toContain('i1:failed');
    expect(events).toContain('i0:done');
  });
  it('emits retrying status', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(st(500)).mockResolvedValue(ok());
    const events: string[] = [];
    await uploadAll(items(1), { fetch, sleep, onStatus: (_id, s) => events.push(s) });
    expect(events).toEqual(['queued', 'uploading', 'retrying', 'done']);
  });
  it('handles an empty list', async () => {
    expect(await uploadAll([], {})).toEqual({ succeeded: [], failed: [] });
  });
});

describe('412 from a write-once URL', () => {
  it('is a failure by default', async () => {
    const fetch = vi.fn(async () => st(412));
    await expect(uploadBlob(blob, target, { fetch, sleep })).rejects.toMatchObject({ status: 412 });
  });
  it('counts as success when the caller says the key is its own, including after a lost response', async () => {
    const fetch = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(st(412));
    const onProgress = vi.fn();
    await uploadBlob(blob, target, { fetch, sleep, onProgress, existsIsSuccess: true });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(onProgress).toHaveBeenLastCalledWith(100, 100);
  });
  it('is passed through by uploadAll', async () => {
    const fetch = vi.fn(async () => st(412));
    const r = await uploadAll([{ id: 'a', blob, target }], { fetch, sleep, existsIsSuccess: true });
    expect(r).toEqual({ succeeded: ['a'], failed: [] });
  });
});
