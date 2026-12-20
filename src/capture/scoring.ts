/** Pure image scoring functions. No DOM. Spec section 8.2. */
import type { GrayImage, RgbaImage } from './types';

/** Analysis resolution (landscape). Portrait frames swap the axes. */
export const ANALYSIS_SIZE = { width: 160, height: 90 } as const;
/** Thumbnail resolution used for scene-change comparison (landscape). */
export const THUMB_SIZE = { width: 32, height: 18 } as const;

/** RGBA to grayscale using Rec. 601 luma. */
export function toGrayscale(img: RgbaImage): GrayImage {
  const { data, width, height } = img;
  const n = width * height;
  if (data.length < n * 4) throw new RangeError('RGBA data shorter than width*height*4');
  const out = new Uint8ClampedArray(n);
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    // Bounds: data.length >= n*4 is checked above, and p+2 < n*4.
    out[i] = 0.299 * data[p]! + 0.587 * data[p + 1]! + 0.114 * data[p + 2]!;
  }
  return { data: out, width, height };
}

/** Box-filter resize. Upscaling degrades to nearest neighbour. */
export function downsample(src: GrayImage, dw: number, dh: number): GrayImage {
  if (!Number.isInteger(dw) || !Number.isInteger(dh) || dw < 1 || dh < 1) {
    throw new RangeError('target size must be positive integers');
  }
  const { data, width: sw, height: sh } = src;
  if (sw < 1 || sh < 1) throw new RangeError('empty source image');
  if (data.length < sw * sh) throw new RangeError('data shorter than width*height');
  const out = new Uint8ClampedArray(dw * dh);
  for (let dy = 0; dy < dh; dy++) {
    const y0 = Math.min(sh - 1, Math.floor((dy * sh) / dh));
    const y1 = Math.min(sh, Math.max(y0 + 1, Math.floor(((dy + 1) * sh) / dh)));
    for (let dx = 0; dx < dw; dx++) {
      const x0 = Math.min(sw - 1, Math.floor((dx * sw) / dw));
      const x1 = Math.min(sw, Math.max(x0 + 1, Math.floor(((dx + 1) * sw) / dw)));
      let sum = 0;
      for (let y = y0; y < y1; y++) {
        const row = y * sw;
        for (let x = x0; x < x1; x++) sum += data[row + x]!; // y<sh, x<sw by the clamps above; data.length checked below
      }
      out[dy * dw + dx] = sum / ((y1 - y0) * (x1 - x0));
    }
  }
  return { data: out, width: dw, height: dh };
}

/** Mean luma, 0 to 255. Empty image gives 0. */
export function meanLuma(img: GrayImage): number {
  const n = img.width * img.height;
  if (n === 0) return 0;
  if (img.data.length < n) throw new RangeError('data shorter than width*height');
  let sum = 0;
  for (let i = 0; i < n; i++) sum += img.data[i]!; // i < n <= data.length
  return sum / n;
}

/**
 * Variance of the 3x3 Laplacian (0 1 0 / 1 -4 1 / 0 1 0) over interior pixels.
 * Blur lowers it. Images smaller than 3x3 have no interior and return 0.
 */
export function laplacianVariance(img: GrayImage): number {
  const { data, width: w, height: h } = img;
  if (w < 3 || h < 3) return 0;
  if (data.length < w * h) throw new RangeError('data shorter than width*height');
  let sum = 0;
  let sumSq = 0;
  let count = 0;
  for (let y = 1; y < h - 1; y++) {
    const row = y * w;
    for (let x = 1; x < w - 1; x++) {
      const i = row + x;
      // Interior pixel: i-w >= 0 and i+w < w*h <= data.length.
      const v = data[i - w]! + data[i - 1]! + data[i + 1]! + data[i + w]! - 4 * data[i]!;
      sum += v;
      sumSq += v * v;
      count++;
    }
  }
  const mean = sum / count;
  return Math.max(0, sumSq / count - mean * mean);
}

/** Mean absolute pixel difference (0 to 255). Images must have the same size. */
export function frameDiff(a: GrayImage, b: GrayImage): number {
  if (a.width !== b.width || a.height !== b.height) {
    throw new RangeError('frameDiff requires images of equal size');
  }
  const n = a.width * a.height;
  if (n === 0) return 0;
  if (a.data.length < n || b.data.length < n) throw new RangeError('data shorter than width*height');
  let sum = 0;
  for (let i = 0; i < n; i++) sum += Math.abs(a.data[i]! - b.data[i]!); // i < n <= both lengths
  return sum / n;
}

/** Median of a list; 0 for an empty list. */
export function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((x, y) => x - y);
  const mid = s.length >> 1;
  // length > 0 here, so mid and mid-1 (when even, mid >= 1) are in range.
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

export interface FrameAnalysis {
  sharpness: number;
  luma: number;
  thumb: GrayImage;
}

/** Analyse a frame already drawn at analysis resolution (RGBA from getImageData). */
export function analyzeRgba(img: RgbaImage): FrameAnalysis {
  const gray = toGrayscale(img);
  const portrait = img.height > img.width;
  const tw = portrait ? THUMB_SIZE.height : THUMB_SIZE.width;
  const th = portrait ? THUMB_SIZE.width : THUMB_SIZE.height;
  return {
    sharpness: laplacianVariance(gray),
    luma: meanLuma(gray),
    thumb: downsample(gray, tw, th),
  };
}
