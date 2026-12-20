/** File-picker fallback (spec 8.1 Path B): images, or a video file sampled via <video> + canvas. */
import { CaptureSession, type SessionCallbacks } from './liveCapture';
import type { SelectorConfig } from './selector';
import { CaptureError, type CaptureResult, type RejectedFile } from './types';

export const VIDEO_STEP_SECONDS = 0.5;

export interface FileCaptureOptions extends SessionCallbacks {
  room: string;
  config?: Partial<SelectorConfig>;
  signal?: AbortSignal;
  /** 0..1 progress across all files. */
  onProgress?: (fraction: number) => void;
  /** Max time to wait for a video to load or seek, ms. */
  timeoutMs?: number;
}

function waitFor(target: EventTarget, ok: string, timeoutMs: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new CaptureError('capture-failed', 'Aborted'));
      return;
    }
    const cleanup = () => {
      clearTimeout(timer);
      target.removeEventListener(ok, onOk);
      target.removeEventListener('error', onErr);
      signal?.removeEventListener('abort', onAbort);
    };
    const onOk = () => { cleanup(); resolve(); };
    const onErr = () => { cleanup(); reject(new CaptureError('decode-failed', 'Could not decode the video file')); };
    const onAbort = () => { cleanup(); reject(new CaptureError('capture-failed', 'Aborted')); };
    const timer = setTimeout(() => {
      cleanup();
      reject(new CaptureError('decode-failed', `Timed out waiting for "${ok}"`));
    }, timeoutMs);
    target.addEventListener(ok, onOk);
    target.addEventListener('error', onErr);
    signal?.addEventListener('abort', onAbort);
  });
}

async function sampleVideo(
  file: File,
  session: CaptureSession,
  timeoutMs: number,
  signal: AbortSignal | undefined,
  onFraction: (f: number) => void,
): Promise<void> {
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.setAttribute('playsinline', '');
  video.preload = 'auto';
  try {
    const loaded = waitFor(video, 'loadeddata', timeoutMs, signal);
    video.src = url;
    await loaded; // seeking is only reliable after loadeddata
    const duration = video.duration;
    if (!Number.isFinite(duration) || duration <= 0 || !video.videoWidth) {
      throw new CaptureError('decode-failed', 'Video has no readable frames');
    }
    for (let t = 0; t < duration; t += VIDEO_STEP_SECONDS) {
      if (signal?.aborted) throw new CaptureError('capture-failed', 'Aborted');
      const seeked = waitFor(video, 'seeked', timeoutMs, signal);
      video.currentTime = t;
      await seeked;
      session.offer(video, video.videoWidth, video.videoHeight, t * 1000);
      onFraction(Math.min(1, t / duration));
    }
  } finally {
    URL.revokeObjectURL(url);
    video.removeAttribute('src');
    video.load();
  }
}

/**
 * Process picked files. Images are kept as chosen (re-encoded to 1280 px JPEG, EXIF stripped);
 * videos are sampled every 0.5 s through the same scoring as the live path.
 */
export async function captureFromFiles(files: readonly File[], opts: FileCaptureOptions): Promise<CaptureResult> {
  const timeoutMs = opts.timeoutMs ?? 15000;
  const session = new CaptureSession(opts.room, opts.config, opts);
  const rejected: RejectedFile[] = [];
  const aborted = () => new CaptureError('capture-failed', 'Aborted');
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    if (!file) continue;
    if (opts.signal?.aborted) throw aborted();
    const base = i / files.length;
    const span = 1 / files.length;
    try {
      if (file.type.startsWith('video/')) {
        await sampleVideo(file, session, timeoutMs, opts.signal, (f) => opts.onProgress?.(base + f * span));
      } else if (file.type.startsWith('image/')) {
        let bmp: ImageBitmap;
        try {
          bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
        } catch (e) {
          throw new CaptureError('decode-failed', `Could not decode image ${file.name}`, { cause: e });
        }
        try {
          // Picked photos skip sharpness/novelty gating; only exposure can reject, and it is reported.
          const d = session.offer(bmp, bmp.width, bmp.height, i * session.selector.config.minIntervalMs, {
            picked: true,
          });
          if (!d.keep) rejected.push({ name: file.name, reason: d.reason as RejectedFile['reason'] });
        } finally {
          bmp.close();
        }
      } else {
        rejected.push({ name: file.name, reason: 'unsupported-type' });
      }
    } catch (e) {
      if (opts.signal?.aborted) throw aborted();
      const error = e instanceof CaptureError ? e : new CaptureError('decode-failed', `Could not process ${file.name}`, { cause: e });
      rejected.push({ name: file.name, reason: 'decode-failed', error });
    }
    opts.onProgress?.((i + 1) / files.length);
  }
  const result = await session.finish();
  return { ...result, rejected };
}
