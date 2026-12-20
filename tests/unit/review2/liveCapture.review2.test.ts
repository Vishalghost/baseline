import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LiveCapture } from '../../../src/capture/liveCapture';

function fakeStream() {
  const t = { stop() {}, addEventListener() {} };
  return { getVideoTracks: () => [t], getTracks: () => [t] } as unknown as MediaStream;
}
class FakeOffscreen {
  constructor(public width: number, public height: number) {}
  getContext() { return { drawImage() {}, getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) }; }
  async convertToBlob() { return new Blob(['x']); }
}
let open!: () => void;
beforeEach(() => {
  vi.stubGlobal('OffscreenCanvas', FakeOffscreen);
  const gate = new Promise<void>((r) => (open = r));
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: async () => { await gate; return fakeStream(); } } });
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
});
afterEach(() => vi.unstubAllGlobals());

describe('LiveCapture ordering (review2)', () => {
  it('BUG: pause() called while start() is pending is lost; capture ends up running', async () => {
    const v = document.createElement('video');
    Object.defineProperty(v, 'play', { value: () => Promise.resolve() });
    const states: string[] = [];
    const lc = new LiveCapture({ room: 'Kitchen', video: v, onStateChange: (s) => states.push(s) });
    const started = lc.start();
    lc.pause();
    open();
    await started;
    expect(states[states.length - 1]).toBe('paused');
    await lc.stop();
  });
});
