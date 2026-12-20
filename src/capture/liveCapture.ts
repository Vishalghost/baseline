/**
 * Live camera capture (spec 8.1 Path A). Samples the getUserMedia stream; never records.
 * Also exports CaptureSession, the shared analyse/select/encode pipeline used by fileCapture.
 */
import { analyzeRgba, ANALYSIS_SIZE } from './scoring';
import { FrameSelector, type SelectorConfig } from './selector';
import {
  CaptureError,
  type CaptureResult,
  type CaptureSummary,
  type Decision,
  type Keyframe,
  type KeyframeMeta,
} from './types';

export const OUTPUT_LONG_EDGE = 1280;
export const JPEG_QUALITY = 0.8;
export const SAMPLE_INTERVAL_MS = 250;

type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
interface Surface {
  width: number;
  height: number;
  ctx: Ctx2D;
  toBlob(): Promise<Blob>;
}

/** A reusable canvas (OffscreenCanvas when available, else a DOM canvas). */
export function createSurface(w: number, h: number, willReadFrequently: boolean): Surface {
  if (typeof OffscreenCanvas !== 'undefined') {
    const c = new OffscreenCanvas(w, h);
    const ctx = c.getContext('2d', { willReadFrequently });
    if (ctx) {
      return {
        get width() { return c.width; },
        set width(v) { c.width = v; },
        get height() { return c.height; },
        set height(v) { c.height = v; },
        ctx,
        toBlob: () => c.convertToBlob({ type: 'image/jpeg', quality: JPEG_QUALITY }),
      };
    }
  }
  if (typeof document === 'undefined') {
    throw new CaptureError('unsupported', 'No canvas implementation available');
  }
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently });
  if (!ctx) throw new CaptureError('unsupported', 'Canvas 2D context unavailable');
  return {
    get width() { return c.width; },
    set width(v) { c.width = v; },
    get height() { return c.height; },
    set height(v) { c.height = v; },
    ctx,
    toBlob: () =>
      new Promise<Blob>((resolve, reject) =>
        c.toBlob(
          (b) => (b ? resolve(b) : reject(new CaptureError('capture-failed', 'toBlob returned null'))),
          'image/jpeg',
          JPEG_QUALITY,
        ),
      ),
  };
}

export async function sha256Hex(blob: Blob): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) return '';
  const digest = await subtle.digest('SHA-256', await blob.arrayBuffer());
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export interface SessionCallbacks {
  onFrame?: (frame: Keyframe) => void;
  /** A previously emitted frame was evicted by the budget. */
  onDropped?: (id: string) => void;
  /** Non-fatal errors (e.g. one frame failed to encode; the capture continues). */
  onError?: (e: CaptureError) => void;
}

/** Analyse + select + encode. Two canvases are reused for the whole session. */
export class CaptureSession {
  readonly selector: FrameSelector;
  private readonly analysis = createSurface(ANALYSIS_SIZE.width, ANALYSIS_SIZE.height, true);
  private readonly output = createSurface(OUTPUT_LONG_EDGE, OUTPUT_LONG_EDGE, false);
  private frames = new Map<string, Keyframe>();
  private pending: Promise<void>[] = [];
  private evicted = new Set<string>();
  private seq = 0;
  private error: unknown;

  constructor(room: string, config: Partial<SelectorConfig> = {}, private cb: SessionCallbacks = {}) {
    this.selector = new FrameSelector(room, config);
  }

  setRoom(room: string): void {
    this.selector.setRoom(room);
  }

  /** Score one source frame at time tMs; if kept, encodes it in the background. */
  offer(
    source: CanvasImageSource,
    srcW: number,
    srcH: number,
    tMs: number,
    opts: { picked?: boolean } = {},
  ): Decision {
    if (!(srcW > 0 && srcH > 0)) throw new CaptureError('capture-failed', 'Source has no size yet');
    const portrait = srcH > srcW;
    const aw = portrait ? ANALYSIS_SIZE.height : ANALYSIS_SIZE.width;
    const ah = portrait ? ANALYSIS_SIZE.width : ANALYSIS_SIZE.height;
    if (this.analysis.width !== aw) this.analysis.width = aw;
    if (this.analysis.height !== ah) this.analysis.height = ah;
    this.analysis.ctx.drawImage(source, 0, 0, aw, ah);
    const a = analyzeRgba(this.analysis.ctx.getImageData(0, 0, aw, ah));

    const res = this.selector.consider({ t: tMs, sharpness: a.sharpness, luma: a.luma, thumb: a.thumb }, { picked: opts.picked });
    for (const id of res.dropped) this.evict(id);
    if (!res.keep || !res.id || res.score === undefined || res.reason === undefined) return res;

    const scale = Math.min(1, OUTPUT_LONG_EDGE / Math.max(srcW, srcH));
    const ow = Math.max(1, Math.round(srcW * scale));
    const oh = Math.max(1, Math.round(srcH * scale));
    if (this.output.width !== ow) this.output.width = ow;
    if (this.output.height !== oh) this.output.height = oh;
    this.output.ctx.drawImage(source, 0, 0, ow, oh);
    // toBlob snapshots the bitmap at call time, so the canvas can be reused straight away.
    const blobP = this.output.toBlob();
    const base = {
      id: res.id,
      room: this.selector.currentRoom,
      seq: this.seq++,
      capturedAt: Date.now(),
      t: tMs,
      width: ow,
      height: oh,
      sharpness: a.sharpness,
      novelty: res.novelty,
      luma: a.luma,
      score: res.score,
      reason: res.reason as KeyframeMeta['reason'],
    };
    const job = (async () => {
      const blob = await blobP;
      const sha256 = await sha256Hex(blob);
      if (this.evicted.has(base.id)) return;
      const frame: Keyframe = { blob, meta: { ...base, bytes: blob.size, sha256 } };
      this.frames.set(base.id, frame);
      this.cb.onFrame?.(frame);
    })().catch((e) => {
      this.error ??= e;
      // The frame was never emitted: make the selector forget it so the summary stays truthful.
      this.selector.forget(base.id);
      this.cb.onError?.(new CaptureError('capture-failed', 'Frame encoding failed', { cause: e }));
    });
    this.pending.push(job);
    return res;
  }

  private evict(id: string): void {
    this.evicted.add(id);
    if (this.frames.delete(id)) this.cb.onDropped?.(id);
  }

  summary(): CaptureSummary {
    return this.selector.summary();
  }

  /** Wait for encodes and return the surviving frames in capture order. */
  async finish(): Promise<CaptureResult> {
    await Promise.all(this.pending);
    this.pending = [];
    if (this.error && this.frames.size === 0) {
      throw new CaptureError('capture-failed', 'Frame encoding failed', { cause: this.error });
    }
    const frames = [...this.frames.values()].sort((x, y) => x.meta.seq - y.meta.seq);
    return { frames, summary: this.selector.summary() };
  }
}

const IN_APP_UA = /FBAN|FBAV|FB_IAB|Instagram|Line\/|MicroMessenger|Snapchat|TikTok|Twitter|GSA\/|; wv\)/i;

export function isInAppBrowser(ua: string = globalThis.navigator?.userAgent ?? ''): boolean {
  return IN_APP_UA.test(ua);
}

export function mapGetUserMediaError(e: unknown): CaptureError {
  const name = (e as { name?: string } | null)?.name ?? '';
  if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') {
    // In-app browsers usually surface a block as NotAllowedError too.
    if (isInAppBrowser()) {
      return new CaptureError('in-app-browser', 'Camera blocked; open this page in Safari or Chrome', { cause: e });
    }
    return new CaptureError('permission-denied', 'Camera permission denied', { cause: e });
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') {
    return new CaptureError('no-camera', 'No usable camera found', { cause: e });
  }
  return new CaptureError('capture-failed', 'Could not start the camera', { cause: e });
}

export interface LiveCaptureOptions extends SessionCallbacks {
  room: string;
  /** Existing <video>; if omitted a detached one is created. Must be muted + playsinline. */
  video?: HTMLVideoElement;
  config?: Partial<SelectorConfig>;
  onStateChange?: (state: 'running' | 'paused' | 'stopped') => void;
  /** Called with each decision, for UI feedback. */
  onSample?: (d: Decision) => void;
}

type WakeLockSentinelLike = { release(): Promise<void> };
type RvfcVideo = HTMLVideoElement & {
  requestVideoFrameCallback?: (cb: () => void) => number;
  cancelVideoFrameCallback?: (h: number) => void;
};

export class LiveCapture {
  private session: CaptureSession;
  private video: RvfcVideo;
  private stream: MediaStream | null = null;
  private wakeLock: WakeLockSentinelLike | null = null;
  private state: 'idle' | 'starting' | 'running' | 'paused' | 'stopped' = 'idle';
  /** Bumped whenever the capture is stopped; async steps re-check it after every await. */
  private gen = 0;
  private startPromise: Promise<void> | null = null;
  private manualPause = false;
  private lastSampleAt = -Infinity;
  private rvfcHandle: number | null = null;
  private rafHandle: number | null = null;
  private readonly onVisibility = () => {
    if (document.hidden) this.suspend(true);
    else if (!this.manualPause) void this.resumeInternal();
  };

  constructor(private opts: LiveCaptureOptions) {
    this.session = new CaptureSession(opts.room, opts.config, opts);
    const v = opts.video ?? document.createElement('video');
    v.muted = true;
    v.autoplay = true;
    v.playsInline = true;
    v.setAttribute('playsinline', '');
    this.video = v as RvfcVideo;
  }

  /** Must be called from a user gesture. Rejects with a typed CaptureError. Concurrent calls share one start. */
  start(): Promise<void> {
    if (this.state === 'starting' && this.startPromise) return this.startPromise;
    if (this.state === 'stopped') {
      return Promise.reject(new CaptureError('capture-failed', 'This capture was stopped; create a new one to record again'));
    }
    if (this.state !== 'idle') return Promise.resolve();
    this.state = 'starting';
    const p = this.doStart(this.gen).finally(() => {
      if (this.startPromise === p) this.startPromise = null;
    });
    this.startPromise = p;
    return p;
  }

  private async doStart(gen: number): Promise<void> {
    const fail = (e: unknown): never => {
      if (gen === this.gen) {
        // Not stopped meanwhile: allow a retry from idle.
        this.releaseStream();
        document.removeEventListener('visibilitychange', this.onVisibility);
        this.state = 'idle';
      }
      throw e;
    };
    if (typeof window !== 'undefined' && window.isSecureContext === false) {
      fail(new CaptureError('insecure-context', 'Camera access requires HTTPS'));
    }
    const md = globalThis.navigator?.mediaDevices;
    if (!md?.getUserMedia) {
      fail(
        isInAppBrowser()
          ? new CaptureError('in-app-browser', 'Camera unavailable in this in-app browser; open in Safari or Chrome')
          : new CaptureError('unsupported', 'getUserMedia is not supported'),
      );
    }
    let stream: MediaStream;
    try {
      stream = await this.getStream();
    } catch (e) {
      return fail(mapGetUserMediaError(e));
    }
    if (gen !== this.gen) {
      stream.getTracks().forEach((t) => t.stop());
      throw new CaptureError('capture-failed', 'Capture was stopped before the camera started');
    }
    this.attachStream(stream);
    // Registered before play() resolves so a tab switch during startup is not missed.
    document.addEventListener('visibilitychange', this.onVisibility);
    this.video.srcObject = stream;
    try {
      await this.video.play();
    } catch (e) {
      if (gen !== this.gen) throw new CaptureError('capture-failed', 'Capture was stopped before the camera started');
      return fail(new CaptureError('capture-failed', 'Video element could not start playback', { cause: e }));
    }
    if (gen !== this.gen) throw new CaptureError('capture-failed', 'Capture was stopped before the camera started');
    if (this.manualPause) {
      // pause() arrived while the camera was starting: honour it instead of sampling.
      this.state = 'paused';
      this.opts.onStateChange?.('paused');
      return;
    }
    this.state = 'running';
    this.opts.onStateChange?.('running');
    if (document.hidden) {
      this.suspend(true);
      return;
    }
    this.scheduleNext();
    await this.acquireWakeLock();
  }

  private getStream(): Promise<MediaStream> {
    const md = globalThis.navigator?.mediaDevices;
    if (!md?.getUserMedia) return Promise.reject(new CaptureError('unsupported', 'getUserMedia is not supported'));
    return md.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
    });
  }

  setRoom(room: string): void {
    this.session.setRoom(room);
  }

  pause(): void {
    this.manualPause = true;
    this.suspend();
  }

  resume(): void {
    this.manualPause = false;
    if (!document.hidden) void this.resumeInternal();
  }

  /** Stop the camera and return the surviving frames. Safe to call after a stream error or mid-start. */
  async stop(): Promise<CaptureResult> {
    const wasStopped = this.state === 'stopped';
    this.state = 'stopped';
    this.gen++;
    this.cancelScheduled();
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.releaseStream(); // idempotent: always runs
    if (!wasStopped) this.opts.onStateChange?.('stopped');
    return this.session.finish();
  }

  get summary(): CaptureSummary {
    return this.session.summary();
  }

  private attachStream(stream: MediaStream): void {
    this.stream = stream;
    for (const track of stream.getVideoTracks()) {
      track.addEventListener('ended', () => {
        if (this.stream === stream) this.onStreamEnded();
      });
    }
  }

  /** Pauses sampling. With releaseCamera (tab hidden) the tracks are stopped too; resume re-acquires them. */
  private suspend(releaseCamera = false): void {
    if (this.state === 'running') {
      this.cancelScheduled();
      this.releaseWakeLock();
      this.state = 'paused';
      this.opts.onStateChange?.('paused');
    } else if (this.state !== 'paused') {
      return;
    }
    if (releaseCamera) this.releaseStream();
  }

  private async resumeInternal(): Promise<void> {
    if (this.state !== 'paused') return;
    const gen = this.gen;
    this.state = 'running';
    this.opts.onStateChange?.('running');
    this.cancelScheduled();
    if (!this.stream) {
      // The camera was released while the tab was hidden: get it back.
      let stream: MediaStream;
      try {
        stream = await this.getStream();
      } catch (e) {
        if (gen !== this.gen) return;
        this.state = 'stopped';
        this.gen++;
        document.removeEventListener('visibilitychange', this.onVisibility);
        this.opts.onStateChange?.('stopped');
        this.opts.onError?.(e instanceof CaptureError ? e : mapGetUserMediaError(e));
        return;
      }
      if (gen !== this.gen || this.state !== 'running' || this.stream) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      this.attachStream(stream);
      this.video.srcObject = stream;
    }
    await this.video.play().catch(() => undefined);
    if (gen !== this.gen || this.state !== 'running') return;
    this.scheduleNext();
    await this.acquireWakeLock();
  }

  private onStreamEnded(): void {
    if (this.state === 'stopped') return;
    this.state = 'stopped';
    this.gen++;
    this.cancelScheduled();
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.releaseStream();
    this.opts.onStateChange?.('stopped');
    this.opts.onError?.(new CaptureError('stream-ended', 'Camera stream ended; frames captured so far are kept'));
  }

  private scheduleNext(): void {
    if (this.state !== 'running') return;
    this.cancelScheduled(); // never run two tick loops
    const tick = () => {
      this.rvfcHandle = null;
      this.rafHandle = null;
      if (this.state !== 'running') return;
      const now = performance.now();
      if (now - this.lastSampleAt >= SAMPLE_INTERVAL_MS && this.video.readyState >= 2) {
        this.lastSampleAt = now;
        try {
          const d = this.session.offer(this.video, this.video.videoWidth, this.video.videoHeight, now);
          this.opts.onSample?.(d);
        } catch (e) {
          if (e instanceof CaptureError && e.code === 'capture-failed') {
            // Video not sized yet; try again on the next frame.
          } else {
            this.opts.onError?.(new CaptureError('capture-failed', 'Frame sampling failed', { cause: e }));
          }
        }
      }
      this.scheduleNext();
    };
    if (typeof this.video.requestVideoFrameCallback === 'function') {
      this.rvfcHandle = this.video.requestVideoFrameCallback(tick);
    } else {
      this.rafHandle = requestAnimationFrame(tick);
    }
  }

  private cancelScheduled(): void {
    if (this.rvfcHandle !== null) this.video.cancelVideoFrameCallback?.(this.rvfcHandle);
    if (this.rafHandle !== null) cancelAnimationFrame(this.rafHandle);
    this.rvfcHandle = null;
    this.rafHandle = null;
  }

  private async acquireWakeLock(): Promise<void> {
    let sentinel: WakeLockSentinelLike | null;
    try {
      const wl = (globalThis.navigator as Navigator & {
        wakeLock?: { request(t: 'screen'): Promise<WakeLockSentinelLike> };
      }).wakeLock;
      sentinel = (await wl?.request('screen')) ?? null;
    } catch {
      sentinel = null; // best effort
    }
    if (!sentinel) return;
    if (this.state !== 'running') {
      void sentinel.release().catch(() => undefined); // suspended/stopped while requesting
      return;
    }
    this.releaseWakeLock(); // never orphan an older sentinel
    this.wakeLock = sentinel;
  }

  private releaseWakeLock(): void {
    const wl = this.wakeLock;
    this.wakeLock = null;
    void wl?.release().catch(() => undefined);
  }

  private releaseStream(): void {
    this.releaseWakeLock();
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.video.srcObject = null;
  }
}

export function startLiveCapture(opts: LiveCaptureOptions): Promise<LiveCapture> {
  const lc = new LiveCapture(opts);
  return lc.start().then(() => lc);
}
