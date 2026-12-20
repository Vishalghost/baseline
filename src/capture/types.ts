/** Shared types for the keyframe capture module (spec section 8). */

/** Grayscale image: one byte per pixel, row-major. */
export interface GrayImage {
  data: Uint8ClampedArray | Uint8Array;
  width: number;
  height: number;
}

/** ImageData-like RGBA image (4 bytes per pixel). Real ImageData satisfies this. */
export interface RgbaImage {
  data: Uint8ClampedArray | Uint8Array;
  width: number;
  height: number;
}

export type KeepReason = 'first' | 'scene-change' | 'room-change' | 'stale';
export type RejectReason = 'exposure' | 'lens-blocked' | 'blurry' | 'too-soon' | 'no-change';

export interface Decision {
  keep: boolean;
  reason: KeepReason | RejectReason;
  /** Mean abs difference vs the last kept thumbnail (0 to 255); 255 when there is none. */
  novelty: number;
  /** sharpness / rolling median (Infinity when there is no history yet). */
  sharpRatio: number;
}

export interface KeyframeMeta {
  id: string;
  room: string;
  /** Capture order, 0-based, at the time of capture (gaps appear if frames are dropped). */
  seq: number;
  /** Wall-clock ms (Date.now()) when captured. */
  capturedAt: number;
  /** Sample time in ms on the capture clock (live: performance.now(), file: video time). */
  t: number;
  width: number;
  height: number;
  bytes: number;
  sharpness: number;
  novelty: number;
  luma: number;
  score: number;
  reason: KeepReason;
  /** Lowercase hex SHA-256 of the JPEG bytes; empty string if crypto.subtle is unavailable. */
  sha256: string;
}

export interface Keyframe {
  blob: Blob;
  meta: KeyframeMeta;
}

export interface CaptureSummary {
  total: number;
  perRoom: Record<string, number>;
  warnings: string[];
}

/** A picked file that produced no frame. */
export interface RejectedFile {
  name: string;
  reason: RejectReason | 'decode-failed' | 'unsupported-type';
  /** Underlying error for decode failures. */
  error?: CaptureError;
}

export interface CaptureResult {
  frames: Keyframe[];
  summary: CaptureSummary;
  /** Picked files that were rejected (file capture only). */
  rejected?: RejectedFile[];
}

export type CaptureErrorCode =
  | 'permission-denied'
  | 'no-camera'
  | 'insecure-context'
  | 'unsupported'
  | 'in-app-browser'
  | 'stream-ended'
  | 'capture-failed'
  | 'decode-failed'
  | 'upload-failed';

export class CaptureError extends Error {
  readonly code: CaptureErrorCode;
  /** True when the UI should offer the file-picker path (Path B). */
  readonly offerFilePicker: boolean;
  constructor(code: CaptureErrorCode, message: string, options?: { cause?: unknown }) {
    super(message);
    this.name = 'CaptureError';
    this.code = code;
    this.offerFilePicker =
      code === 'permission-denied' ||
      code === 'no-camera' ||
      code === 'insecure-context' ||
      code === 'unsupported' ||
      code === 'in-app-browser';
    if (options && 'cause' in options) (this as { cause?: unknown }).cause = options.cause;
  }
}
