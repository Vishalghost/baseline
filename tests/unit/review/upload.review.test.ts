import { describe, expect, it } from 'vitest';
import { uploadBlob } from '../../../src/capture/upload';

describe('uploadBlob (review)', () => {
  it('BUG: abort during the backoff sleep is not honoured until the sleep ends', async () => {
    const ac = new AbortController();
    const fetchFn = (async () => new Response('', { status: 503 })) as typeof fetch;
    const never = () => new Promise<void>(() => undefined); // stands in for a 4 s backoff
    const p = uploadBlob(new Blob(['x']), { url: 'u' }, { fetch: fetchFn, sleep: never, signal: ac.signal });
    await new Promise((r) => setTimeout(r, 20));
    ac.abort();
    const outcome = await Promise.race([
      p.then(() => 'settled', () => 'settled'),
      new Promise((r) => setTimeout(() => r('hung'), 200)),
    ]);
    expect(outcome).toBe('settled'); // actual: hung
  });
});
