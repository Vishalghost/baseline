/** Upload blobs to caller-supplied presigned URLs with retries and progress. Spec 8.3. */
import { CaptureError } from './types';

export interface UploadTarget {
  url: string;
  /** Default PUT. POST with `fields` sends multipart/form-data (S3 presigned POST). */
  method?: 'PUT' | 'POST';
  headers?: Record<string, string>;
  /** Presigned POST form fields; appended before the file. */
  fields?: Record<string, string>;
}

export interface UploadOptions {
  /** Retries after the first attempt. Default 3. */
  retries?: number;
  /** Base backoff in ms (doubles per retry). Default 500. */
  backoffMs?: number;
  signal?: AbortSignal;
  /**
   * Treat HTTP 412 as success. Only for write-once URLs (If-None-Match: *) whose key was made for this blob
   * alone, where "already exists" means an earlier attempt arrived and its response was lost.
   */
  existsIsSuccess?: boolean;
  /** fetch has no upload progress events: called with (0,total) at start and (total,total) on success. */
  onProgress?: (loaded: number, total: number) => void;
  onRetry?: (attempt: number, reason: string) => void;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

export class UploadError extends CaptureError {
  readonly status: number | undefined;
  readonly attempts: number;
  constructor(message: string, attempts: number, status?: number, cause?: unknown) {
    super('upload-failed', message, { cause });
    this.name = 'UploadError';
    this.attempts = attempts;
    this.status = status;
  }
}

function abortableSleep(sleep: (ms: number) => Promise<void>, ms: number, signal?: AbortSignal): Promise<void> {
  if (!signal) return sleep(ms);
  return new Promise<void>((resolve, reject) => {
    const onAbort = () => reject(new UploadError('Upload aborted', 0, undefined));
    if (signal.aborted) return onAbort();
    signal.addEventListener('abort', onAbort, { once: true });
    sleep(ms).then(
      () => { signal.removeEventListener('abort', onAbort); resolve(); },
      (e) => { signal.removeEventListener('abort', onAbort); reject(e); },
    );
  });
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function retryableStatus(s: number): boolean {
  return s >= 500 || s === 408 || s === 429;
}

function buildRequest(blob: Blob, t: UploadTarget): RequestInit {
  const method = t.method ?? 'PUT';
  if (method === 'POST' && t.fields) {
    const form = new FormData();
    for (const [k, v] of Object.entries(t.fields)) form.append(k, v);
    form.append('file', blob); // S3 requires the file to be the last field
    return { method, headers: t.headers, body: form };
  }
  return { method, headers: { 'Content-Type': blob.type || 'image/jpeg', ...t.headers }, body: blob };
}

/** Upload one blob. Retries on network errors, 5xx, 408 and 429; never on other 4xx. */
export async function uploadBlob(blob: Blob, target: UploadTarget, opts: UploadOptions = {}): Promise<void> {
  const retries = opts.retries ?? 3;
  const backoff = opts.backoffMs ?? 500;
  const doFetch = opts.fetch ?? globalThis.fetch.bind(globalThis);
  const sleep = opts.sleep ?? defaultSleep;
  const total = blob.size;
  opts.onProgress?.(0, total);

  let lastReason = '';
  let lastStatus: number | undefined;
  let lastCause: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (opts.signal?.aborted) throw new UploadError('Upload aborted', attempt, undefined);
    if (attempt > 0) {
      opts.onRetry?.(attempt, lastReason);
      try {
        await abortableSleep(sleep, backoff * 2 ** (attempt - 1), opts.signal);
      } catch (e) {
        if (e instanceof UploadError) throw new UploadError('Upload aborted', attempt, undefined, e);
        throw e;
      }
    }
    try {
      const res = await doFetch(target.url, { ...buildRequest(blob, target), signal: opts.signal ?? null });
      if (res.ok || (res.status === 412 && opts.existsIsSuccess)) {
        opts.onProgress?.(total, total);
        return;
      }
      lastStatus = res.status;
      lastReason = `HTTP ${res.status}`;
      lastCause = undefined;
      if (!retryableStatus(res.status)) {
        throw new UploadError(`Upload rejected: ${lastReason}`, attempt + 1, res.status);
      }
    } catch (e) {
      if (e instanceof UploadError) throw e;
      if ((e as { name?: string } | null)?.name === 'AbortError') {
        throw new UploadError('Upload aborted', attempt + 1, undefined, e);
      }
      lastStatus = undefined;
      lastReason = 'network error';
      lastCause = e;
    }
  }
  throw new UploadError(`Upload failed after ${retries + 1} attempts: ${lastReason}`, retries + 1, lastStatus, lastCause);
}

export interface UploadItem {
  id: string;
  blob: Blob;
  target: UploadTarget;
}

export type UploadStatus = 'queued' | 'uploading' | 'retrying' | 'done' | 'failed';

export interface UploadAllOptions extends Omit<UploadOptions, 'onProgress' | 'onRetry'> {
  /** Default 4. */
  concurrency?: number;
  onStatus?: (id: string, status: UploadStatus, error?: UploadError) => void;
  /** Aggregate progress across all items, in bytes. */
  onProgress?: (loaded: number, total: number) => void;
}

export interface UploadAllResult {
  succeeded: string[];
  failed: { id: string; error: UploadError }[];
}

/** Upload all items with bounded concurrency. Never rejects for item failures; inspect the result. */
export async function uploadAll(items: readonly UploadItem[], opts: UploadAllOptions = {}): Promise<UploadAllResult> {
  const concurrency = Math.max(1, opts.concurrency ?? 4);
  const total = items.reduce((n, i) => n + i.blob.size, 0);
  const loaded = new Map<string, number>();
  const report = () => {
    let sum = 0;
    for (const v of loaded.values()) sum += v;
    opts.onProgress?.(sum, total);
  };
  const result: UploadAllResult = { succeeded: [], failed: [] };
  let next = 0;
  for (const i of items) opts.onStatus?.(i.id, 'queued');

  const worker = async () => {
    for (;;) {
      const item = items[next++];
      if (!item) return;
      opts.onStatus?.(item.id, 'uploading');
      try {
        await uploadBlob(item.blob, item.target, {
          ...opts,
          onProgress: (l) => {
            loaded.set(item.id, l);
            report();
          },
          onRetry: () => opts.onStatus?.(item.id, 'retrying'),
        });
        result.succeeded.push(item.id);
        opts.onStatus?.(item.id, 'done');
      } catch (e) {
        const error = e instanceof UploadError ? e : new UploadError('Upload failed', 0, undefined, e);
        result.failed.push({ id: item.id, error });
        opts.onStatus?.(item.id, 'failed', error);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
  return result;
}
