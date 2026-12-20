import type { GrayImage } from '../../../src/capture/types';

export function gray(w: number, h: number, f: (x: number, y: number) => number): GrayImage {
  const data = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data[y * w + x] = f(x, y);
  return { data, width: w, height: h };
}
export const flat = (w: number, h: number, v: number) => gray(w, h, () => v);
export const checker = (w: number, h: number, size = 1, lo = 40, hi = 220) =>
  gray(w, h, (x, y) => (((x / size) | 0) + ((y / size) | 0)) % 2 ? hi : lo);
/** Deterministic pseudo-random texture. */
export const noise = (w: number, h: number, seed = 1) => {
  let s = seed;
  return gray(w, h, () => ((s = (s * 1664525 + 1013904223) >>> 0) >>> 24));
};
export function boxBlur(img: GrayImage, passes = 1): GrayImage {
  let cur = img;
  for (let p = 0; p < passes; p++) {
    const { width: w, height: h } = cur;
    const src = cur;
    cur = gray(w, h, (x, y) => {
      let sum = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy;
        if (xx >= 0 && yy >= 0 && xx < w && yy < h) { sum += src.data[yy * w + xx]!; n++; }
      }
      return sum / n;
    });
  }
  return cur;
}
