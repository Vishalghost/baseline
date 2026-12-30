// A presigned PUT for a frame that the seal removed still works until it expires, so an object with no frames row
// can appear after sealing. Once no frame URL can still be live, this deletes such objects, once per inspection.
// Best effort: it runs detached from the request that triggers it, and a failure gives the claim back.
import { UPLOAD_RULES, framePrefix } from './uploads';
import type { Deps, ObjectStorage } from './types';

async function sweep({ store, now }: Pick<Deps, 'store' | 'now'>, storage: ObjectStorage, inspectionId: string): Promise<void> {
  const i = await store.getInspection(inspectionId);
  if (!i?.captured_at || i.orphans_swept_at) return;
  const at = now();
  const wait = (UPLOAD_RULES.expirySeconds + UPLOAD_RULES.orphanSweepMarginSeconds) * 1000;
  const sealedBefore = new Date(at.getTime() - wait).toISOString();
  if (Date.parse(i.captured_at) >= Date.parse(sealedBefore)) return;
  const claim = at.toISOString();
  if (!(await store.claimOrphanSweep(i.id, claim, sealedBefore))) return;
  try {
    const stored = await storage.list(framePrefix(i.tenancy_id, i.id));
    const rows = await store.listFrames(i.id);
    const known = new Set(rows.map((f) => f.s3_key));
    const orphans = stored.filter((key) => !known.has(key));
    // These objects are deposit evidence: if the database shows fewer frames than were sealed, trust neither.
    if (orphans.length > 0 && rows.length < Math.max(1, i.frame_count)) throw new Error('fewer frame rows than were sealed; nothing deleted');
    const results = await Promise.allSettled(orphans.map((key) => storage.remove(key)));
    const failed = results.find((r) => r.status === 'rejected');
    if (failed) throw failed.reason;
  } catch (e) {
    await store.releaseOrphanSweep(i.id, claim);
    throw e;
  }
}

/** Starts the sweep and returns at once. It never throws. */
export function startOrphanSweep(deps: Pick<Deps, 'store' | 'now'>, storage: ObjectStorage, inspectionId: string): void {
  sweep(deps, storage, inspectionId).catch((e: unknown) => console.warn('[api] orphan sweep failed for inspection', inspectionId, e));
}
