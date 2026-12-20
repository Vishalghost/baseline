import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LiveCapture } from '../../../src/capture/liveCapture';

/** Minimal fakes: jsdom has no getUserMedia, video playback, or wake lock. */
function fakeTrack() {
  const listeners: Record<string, (() => void)[]> = {};
  return {
    stopped: false,
    stop() { this.stopped = true; },
    addEventListener(n: string, f: () => void) { (listeners[n] ??= []).push(f); },
    fire(n: string) { listeners[n]?.forEach((f) => f()); },
  };
}
type Track = ReturnType<typeof fakeTrack>;
function fakeStream() {
  const t = fakeTrack();
  return { track: t, getVideoTracks: () => [t], getTracks: () => [t] } as unknown as MediaStream & { track: Track };
}

let streams: (MediaStream & { track: Track })[];
let locks: { released: boolean; release(): Promise<void> }[];
let gumGate: Promise<void> | null;

function makeVideo() {
  const v = document.createElement('video');
  Object.defineProperty(v, 'play', { value: () => Promise.resolve() });
  Object.defineProperty(v, 'readyState', { value: 4 });
  return v;
}

class FakeOffscreen {
  constructor(public width: number, public height: number) {}
  getContext() { return { drawImage() {}, getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) }; }
  async convertToBlob() { return new Blob(['x']); }
}

beforeEach(() => {
  vi.stubGlobal('OffscreenCanvas', FakeOffscreen);
  streams = [];
  locks = [];
  gumGate = null;
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: {
      getUserMedia: async () => {
        if (gumGate) await gumGate;
        const s = fakeStream();
        streams.push(s);
        return s;
      },
    },
  });
  Object.defineProperty(navigator, 'wakeLock', {
    configurable: true,
    value: {
      request: async () => {
        const l = { released: false, release: async () => { l.released = true; } };
        locks.push(l);
        return l;
      },
    },
  });
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
});
afterEach(() => vi.unstubAllGlobals());

describe('LiveCapture lifecycle (review)', () => {
  it('BUG: stop() while getUserMedia is pending must not leave the camera running', async () => {
    let open!: () => void;
    gumGate = new Promise<void>((r) => (open = r));
    const lc = new LiveCapture({ room: 'Kitchen', video: makeVideo() });
    const started = lc.start();
    await lc.stop(); // user navigates away / presses stop before the permission prompt resolves
    open();
    await started.catch(() => undefined);
    // Expected: any stream obtained after stop() is stopped.
    expect(streams.every((s) => s.track.stopped)).toBe(true);
  });

  it('BUG: two concurrent start() calls open two cameras and leak the first stream', async () => {
    const lc = new LiveCapture({ room: 'Kitchen', video: makeVideo() });
    await Promise.all([lc.start(), lc.start()]);
    expect(streams.length).toBe(1);
    await lc.stop();
    expect(streams.every((s) => s.track.stopped)).toBe(true);
  });

  it('BUG: stream "ended" then stop() must still release wake lock and tracks', async () => {
    const lc = new LiveCapture({ room: 'Kitchen', video: makeVideo(), onError: () => undefined });
    await lc.start();
    streams[0]!.track.fire('ended');
    await lc.stop();
    expect(locks.every((l) => l.released)).toBe(true); // screen would stay awake forever
  });

  it('BUG: pause() then resume() orphans the first wake-lock sentinel', async () => {
    const lc = new LiveCapture({ room: 'Kitchen', video: makeVideo() });
    await lc.start();
    lc.pause();
    lc.resume();
    await new Promise((r) => setTimeout(r, 10));
    await lc.stop();
    await new Promise((r) => setTimeout(r, 10));
    expect(locks.length).toBeGreaterThan(1);
    expect(locks.every((l) => l.released)).toBe(true);
  });
});
