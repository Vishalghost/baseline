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
const makeVideo = () => {
  const v = document.createElement('video');
  Object.defineProperty(v, 'play', { value: () => Promise.resolve() });
  return v;
};

beforeEach(() => {
  vi.stubGlobal('OffscreenCanvas', FakeOffscreen);
  const gate = new Promise<void>((r) => (open = r));
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: async () => { await gate; return fakeStream(); } } });
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
});
afterEach(() => vi.unstubAllGlobals());

describe('LiveCapture lifecycle', () => {
  it('start() after stop() rejects with capture-failed', async () => {
    const lc = new LiveCapture({ room: 'Kitchen', video: makeVideo() });
    await lc.stop();
    await expect(lc.start()).rejects.toMatchObject({ code: 'capture-failed' });
  });

  it('pause() then resume() during a pending start ends running', async () => {
    const states: string[] = [];
    const lc = new LiveCapture({ room: 'Kitchen', video: makeVideo(), onStateChange: (s) => states.push(s) });
    const started = lc.start();
    lc.pause();
    lc.resume();
    open();
    await started;
    expect(states[states.length - 1]).toBe('running');
    await lc.stop();
  });

  it('a start paused while pending can be resumed afterwards', async () => {
    const states: string[] = [];
    const lc = new LiveCapture({ room: 'Kitchen', video: makeVideo(), onStateChange: (s) => states.push(s) });
    const started = lc.start();
    lc.pause();
    open();
    await started;
    expect(states).toEqual(['paused']);
    lc.resume();
    await Promise.resolve();
    expect(states[states.length - 1]).toBe('running');
    await lc.stop();
  });
});
