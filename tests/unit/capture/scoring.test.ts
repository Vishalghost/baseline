import { describe, expect, it } from 'vitest';
import {
  analyzeRgba, downsample, frameDiff, laplacianVariance, meanLuma, median, toGrayscale,
} from '../../../src/capture/scoring';
import { boxBlur, checker, flat, gray, noise } from './helpers';

describe('toGrayscale', () => {
  it('converts RGBA with Rec.601 weights', () => {
    const g = toGrayscale({ width: 4, height: 1, data: new Uint8ClampedArray([255,0,0,255, 0,255,0,255, 0,0,255,255, 255,255,255,255]) });
    expect(Array.from(g.data)).toEqual([76, 150, 29, 255]);
  });
  it('rejects short data', () => {
    expect(() => toGrayscale({ width: 2, height: 2, data: new Uint8ClampedArray(4) })).toThrow(RangeError);
  });
  it('handles 1x1', () => {
    expect(toGrayscale({ width: 1, height: 1, data: new Uint8ClampedArray([10, 10, 10, 255]) }).data[0]).toBe(10);
  });
});

describe('downsample', () => {
  it('averages boxes', () => {
    const g = gray(4, 4, (x) => (x < 2 ? 0 : 100));
    const d = downsample(g, 2, 2);
    expect(Array.from(d.data)).toEqual([0, 100, 0, 100]);
  });
  it('keeps a flat image flat', () => {
    expect(Array.from(downsample(flat(160, 90, 77), 32, 18).data).every((v) => v === 77)).toBe(true);
  });
  it('upscales by nearest neighbour and handles 1x1 sources', () => {
    const d = downsample(flat(1, 1, 9), 3, 2);
    expect(d.width).toBe(3);
    expect(Array.from(d.data)).toEqual([9, 9, 9, 9, 9, 9]);
  });
  it('rejects bad sizes', () => {
    expect(() => downsample(flat(4, 4, 0), 0, 2)).toThrow(RangeError);
    expect(() => downsample(flat(4, 4, 0), 1.5, 2)).toThrow(RangeError);
  });
  it('handles non-divisible sizes', () => {
    const d = downsample(noise(161, 91), 32, 18);
    expect(d.data.length).toBe(32 * 18);
  });
});

describe('meanLuma', () => {
  it('computes the mean', () => {
    expect(meanLuma(flat(5, 5, 200))).toBe(200);
    expect(meanLuma(gray(2, 1, (x) => (x ? 100 : 0)))).toBe(50);
  });
  it('is 0 for empty', () => {
    expect(meanLuma({ data: new Uint8ClampedArray(0), width: 0, height: 0 })).toBe(0);
  });
});

describe('laplacianVariance', () => {
  it('is 0 for a flat image', () => {
    expect(laplacianVariance(flat(160, 90, 128))).toBe(0);
  });
  it('is 0 for images smaller than 3x3, including 1x1', () => {
    expect(laplacianVariance(flat(1, 1, 5))).toBe(0);
    expect(laplacianVariance(flat(2, 9, 5))).toBe(0);
  });
  it('is 0 for a linear ramp (second derivative is zero)', () => {
    expect(laplacianVariance(gray(20, 20, (x) => x * 5))).toBeCloseTo(0, 6);
  });
  it('is high for a checkerboard', () => {
    expect(laplacianVariance(checker(64, 64))).toBeGreaterThan(1000);
  });
  it('drops monotonically with blur', () => {
    const sharp = noise(160, 90);
    const v0 = laplacianVariance(sharp);
    const v1 = laplacianVariance(boxBlur(sharp, 1));
    const v3 = laplacianVariance(boxBlur(sharp, 3));
    expect(v0).toBeGreaterThan(v1);
    expect(v1).toBeGreaterThan(v3);
    expect(v3).toBeLessThan(v0 * 0.1);
  });
  it('matches a hand-computed 3x3', () => {
    // center 10, neighbours 0 -> lap = -40, single interior pixel, variance 0 (n=1).
    const g = gray(3, 3, (x, y) => (x === 1 && y === 1 ? 10 : 0));
    expect(laplacianVariance(g)).toBe(0);
    // 4 interior pixels: 5x3? use 4x3: two interior pixels with laps a,b -> var=((a-b)/2)^2
    const g2 = gray(4, 3, (x, y) => (x === 1 && y === 1 ? 10 : 0));
    // interior (1,1): -40; (2,1): +10 -> mean -15, var 625
    expect(laplacianVariance(g2)).toBeCloseTo(625, 6);
  });
  it('rejects short data', () => {
    expect(() => laplacianVariance({ data: new Uint8ClampedArray(3), width: 4, height: 4 })).toThrow(RangeError);
  });
});

describe('frameDiff', () => {
  it('is 0 for identical frames', () => {
    const a = noise(32, 18);
    expect(frameDiff(a, a)).toBe(0);
    expect(frameDiff(a, { ...a, data: new Uint8ClampedArray(a.data) })).toBe(0);
  });
  it('is the mean absolute difference', () => {
    expect(frameDiff(flat(32, 18, 10), flat(32, 18, 70))).toBe(60);
    expect(frameDiff(flat(32, 18, 70), flat(32, 18, 10))).toBe(60);
  });
  it('is large for a shifted texture and small for a slight brightness change', () => {
    const a = noise(32, 18, 3);
    const shifted = gray(32, 18, (x, y) => a.data[y * 32 + ((x + 5) % 32)]!);
    expect(frameDiff(a, shifted)).toBeGreaterThan(30);
    const bright = gray(32, 18, (x, y) => a.data[y * 32 + x]! + 3);
    expect(frameDiff(a, bright)).toBeLessThan(4);
  });
  it('handles 1x1 and rejects size mismatch', () => {
    expect(frameDiff(flat(1, 1, 0), flat(1, 1, 255))).toBe(255);
    expect(() => frameDiff(flat(2, 2, 0), flat(3, 2, 0))).toThrow(RangeError);
  });
});

describe('median', () => {
  it('works for odd, even and empty', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
    expect(median([])).toBe(0);
    expect(median([7])).toBe(7);
  });
  it('does not mutate input', () => {
    const a = [3, 1, 2];
    median(a);
    expect(a).toEqual([3, 1, 2]);
  });
});

describe('analyzeRgba', () => {
  const rgba = (w: number, h: number, f: (x: number, y: number) => number) => {
    const d = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4; const v = f(x, y); d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255;
    }
    return { data: d, width: w, height: h };
  };
  it('returns landscape and portrait thumbs', () => {
    const l = analyzeRgba(rgba(160, 90, (x) => x));
    expect([l.thumb.width, l.thumb.height]).toEqual([32, 18]);
    const p = analyzeRgba(rgba(90, 160, (x) => x));
    expect([p.thumb.width, p.thumb.height]).toEqual([18, 32]);
  });
  it('reports luma and sharpness', () => {
    const a = analyzeRgba(rgba(160, 90, () => 100));
    expect(a.luma).toBe(100);
    expect(a.sharpness).toBe(0);
  });
});
