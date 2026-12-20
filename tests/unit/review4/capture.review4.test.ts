import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { captureFromFiles } from '../../../src/capture/fileCapture';
import { LiveCapture } from '../../../src/capture/liveCapture';

class FakeOffscreen {
  constructor(public width: number, public height: number) {}
  getContext() {
    return {
      drawImage() {},
      getImageData: (_x: number, _y: number, w: number, h: number) => {
        const d = new Uint8ClampedArray(w * h * 4);
        let s = 7;
        for (let i = 0; i < w * h; i++) {
          d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = (s = (s * 1664525 + 1013904223) >>> 0) >>> 24;
          d[i * 4 + 3] = 255;
        }
        return { data: d, width: w, height: h };
      },
    };
  }
  async convertToBlob() { return new Blob([new Uint8Array(10)], { type: 'image/jpeg' }); }
}

beforeEach(() => {
  vi.stubGlobal('OffscreenCanvas', FakeOffscreen);
  vi.stubGlobal('createImageBitmap', async () => ({ width: 1600, height: 1200, close() {} }));
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'mediaDevices');
  Reflect.deleteProperty(document, 'hidden');
});

describe('review4: camera lifecycle', () => {
  it('BUG: hiding the tab only pauses sampling; the camera tracks are never stopped (camera light stays on)', async () => {
    const stop = vi.fn();
    const track = { stop, addEventListener() {} };
    const stream = { getVideoTracks: () => [track], getTracks: () => [track] } as unknown as MediaStream;
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: async () => stream } });
    const video = document.createElement('video');
    Object.defineProperty(video, 'play', { value: () => Promise.resolve() });
    const lc = new LiveCapture({ room: 'Kitchen', video });
    await lc.start();
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
    await Promise.resolve();
    expect(stop).toHaveBeenCalled();
    await lc.stop();
  });
});

describe('review4: keyframe ids', () => {
  it('BUG: frame ids restart at f0 in every capture session, so two sessions for the same room collide (RoomRecorder keys by id, removeFrame filters by id)', async () => {
    const a = await captureFromFiles([new File(['a'], 'a.jpg', { type: 'image/jpeg' })], { room: 'Kitchen' });
    const b = await captureFromFiles([new File(['b'], 'b.jpg', { type: 'image/jpeg' })], { room: 'Kitchen' });
    expect(a.frames).toHaveLength(1);
    expect(b.frames).toHaveLength(1);
    expect(b.frames[0]!.meta.id).not.toBe(a.frames[0]!.meta.id);
  });
});
