import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { captureFromFiles } from '../../../src/capture/fileCapture';
import { CaptureSession } from '../../../src/capture/liveCapture';

/** What the "camera" currently shows, painted by the fake 2D context. */
let pattern: 'noise' | 'smooth' = 'noise';
let failBlob = false;

function fillRgba(w: number, h: number) {
  const d = new Uint8ClampedArray(w * h * 4);
  let s = 7;
  for (let i = 0; i < w * h; i++) {
    const v = pattern === 'noise' ? ((s = (s * 1664525 + 1013904223) >>> 0) >>> 24) : 100 + ((i % w) >> 4); // gentle ramp
    d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v;
    d[i * 4 + 3] = 255;
  }
  return { data: d, width: w, height: h };
}

class FakeOffscreen {
  constructor(public width: number, public height: number) {}
  getContext() {
    return {
      drawImage: () => undefined,
      getImageData: (_x: number, _y: number, w: number, h: number) => fillRgba(w, h),
    };
  }
  async convertToBlob() {
    if (failBlob) throw new Error('encode failed');
    return new Blob([new Uint8Array(10)], { type: 'image/jpeg' });
  }
}

beforeEach(() => {
  pattern = 'noise';
  failBlob = false;
  vi.stubGlobal('OffscreenCanvas', FakeOffscreen);
  vi.stubGlobal('createImageBitmap', async () => ({ width: 1600, height: 1200, close() {} }));
});
afterEach(() => vi.unstubAllGlobals());

const src = {} as CanvasImageSource;

describe('CaptureSession / captureFromFiles (review)', () => {
  it('BUG: summary counts frames whose encode failed (phantom frames)', async () => {
    const s = new CaptureSession('Kitchen');
    s.offer(src, 1600, 1200, 0); // kept, encodes fine
    failBlob = true;
    s.setRoom('Bedroom');
    s.offer(src, 1600, 1200, 1000); // kept by selector (room change), encode throws
    failBlob = false;
    const r = await s.finish();
    expect(r.frames.length).toBe(1);
    expect(r.summary.total).toBe(r.frames.length); // actual: 2
  });

  it('BUG: a user-picked photo that is smooth (blank wall) is silently discarded', async () => {
    const files = [new File(['a'], 'a.jpg', { type: 'image/jpeg' }), new File(['b'], 'b.jpg', { type: 'image/jpeg' })];
    let n = 0;
    vi.stubGlobal('createImageBitmap', async () => {
      pattern = n++ === 0 ? 'noise' : 'smooth';
      return { width: 1600, height: 1200, close() {} };
    });
    const r = await captureFromFiles(files, { room: 'Hallway' });
    // Both photos were explicitly chosen; the code comment says "staleMs forces a keep".
    expect(r.frames.length).toBe(2); // actual: 1, no warning, no error
  });
});
