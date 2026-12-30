/** Gets the frames of one inspection stored, remembering per frame what is done so a retry sends only the rest. */
import { uploadAll, type Keyframe } from '../../capture';
import type { Actor } from '../../domain/actor';
import { api, MAX_UPLOAD_BYTES, type FrameContentType, type UploadUrl } from '../../lib/api';
import { ConflictError } from '../../lib/errors';

/** URLs live five minutes. Timed from when we got one, so a wrong device clock does not matter. */
const REUSE_MS = 4 * 60_000;

interface Slot {
  upload: UploadUrl;
  reuseUntil: number;
  done: boolean;
}

/** Keyed by inspection id and frame id. Keep one for as long as the frames are on screen. */
export type UploadCache = Map<string, Slot>;

export interface RoomFrame {
  room: string;
  frame: Keyframe;
}

// Camera frames are JPEG; a blob with no usable type is sent as one.
const typeOf = (blob: Blob): FrameContentType => (blob.type === 'image/png' || blob.type === 'image/webp' ? blob.type : 'image/jpeg');

/**
 * Resolves with the list to seal once every frame is stored, and rejects if any is not. `real` is false for the
 * mock, which gives no headers: nothing is sent then.
 */
export async function uploadFrames(
  actor: Actor,
  inspectionId: string,
  items: readonly RoomFrame[],
  cache: UploadCache,
  onProgress: (done: number, total: number) => void,
): Promise<{ frames: { id: string; room: string }[]; real: boolean }> {
  const tooBig = items.find((i) => i.frame.blob.size > MAX_UPLOAD_BYTES);
  if (tooBig) throw new Error(`A photo in ${tooBig.room} is too large to upload. Remove it to continue.`);

  const keyOf = (i: RoomFrame) => `${inspectionId}/${i.frame.meta.id}`;
  const remember = (item: RoomFrame, upload: UploadUrl) =>
    cache.set(keyOf(item), { upload, reuseUntil: Date.now() + REUSE_MS, done: !upload.headers });
  const need = items.filter((i) => !cache.has(keyOf(i)));
  // A frame that has an id keeps it: only its URL is signed again, which costs nothing from the budget.
  const stale = items.filter((i) => {
    const slot = cache.get(keyOf(i));
    return slot && !slot.done && Date.now() >= slot.reuseUntil;
  });
  if (stale.length > 0) {
    try {
      const urls = await api.renewUploadUrls(actor, inspectionId, stale.map((i) => cache.get(keyOf(i))!.upload.id));
      stale.forEach((item, n) => remember(item, urls[n]!));
    } catch (e) {
      // The server no longer knows these ids: forget them, so the next try (not this one) asks for new ones.
      if (e instanceof ConflictError) stale.forEach((i) => cache.delete(keyOf(i)));
      throw e;
    }
  }
  for (const type of new Set(need.map((i) => typeOf(i.frame.blob)))) {
    const group = need.filter((i) => typeOf(i.frame.blob) === type);
    const urls = await api.requestUploadUrls(actor, inspectionId, group.map((i) => i.frame.blob.size), type);
    group.forEach((item, n) => remember(item, urls[n]!));
  }

  const slots = items.map((i) => ({ ...i, key: keyOf(i), slot: cache.get(keyOf(i))! }));
  const real = slots.some((s) => s.slot.upload.headers);
  const pending = slots.filter((s) => !s.slot.done);
  if (pending.length > 0) {
    let done = slots.length - pending.length;
    onProgress(done, slots.length);
    const result = await uploadAll(
      pending.map((s) => ({ id: s.key, blob: s.frame.blob, target: { url: s.slot.upload.url, headers: s.slot.upload.headers } })),
      {
        existsIsSuccess: true,
        onStatus: (key, status, error) => {
          if (status === 'done') {
            cache.get(key)!.done = true;
            onProgress(++done, slots.length);
          }
          // S3 no longer accepts this URL: sign the frame again next time.
          if (error?.status === 403) cache.get(key)!.reuseUntil = 0;
        },
      },
    );
    const failed = result.failed.length;
    if (failed > 0) {
      throw new Error(
        failed === 1
          ? '1 photo did not upload. Trying again sends only that one.'
          : `${failed} photos did not upload. Trying again sends only those.`,
      );
    }
  }
  return { frames: slots.map((s) => ({ id: s.slot.upload.id, room: s.room })), real };
}
