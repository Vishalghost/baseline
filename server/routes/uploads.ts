// Uploads go straight from the browser to S3 with a presigned PUT, so no image passes through the app's compute
// (which caps a request body at 6 MB). This file hands out the URLs and, later, short-lived read URLs.
//
// What is enforced, and where:
//   - WHO: the caller's role and membership are checked here, before a URL is signed.
//   - WHERE: the key is built by the server from checked uuids, always under t/<tenancy id>/.
//   - WHAT: the content type is signed (S3 refuses a PUT with another Content-Type) and must be a JPEG, PNG or WebP.
//   - HOW BIG: the client declares each object's exact length (`sizes` for frames, `size` for an issue photo) and
//     it is signed as Content-Length, so S3 refuses any other size. Sealing still HEADs every object: one over its
//     limit is left out of the sealed set and deleted after the seal is won.
//   - HOW LONG: the URL expires in five minutes.
import { Hono } from 'hono';
import { conflict, forbidden, HttpError, invalid, notFound } from '../errors';
import type { ErrorCode } from '../errors';
import { inspectionDto } from '../dto';
import { startOrphanSweep } from '../orphanSweep';
import { parseBody, requireRole, tenancyFor, uuidOr404, type AppEnv, type Ctx } from '../http';
import { presignBody, sealInspectionBody } from '../schemas';
import { UPLOAD_RULES, frameKey, issuePhotoKey, type AllowedContentType } from '../uploads';
import type { Caller, Deps, InspectionRow, ObjectStorage, TenancyRow } from '../types';
import { requireOpen } from './tenancies';

const limited = (m: string) => new HttpError('RATE_LIMITED' satisfies ErrorCode, m);

export function uploadRoutes(deps: Deps): Hono<AppEnv> {
  const app = new Hono<AppEnv>();
  const { store } = deps;

  const storageOrFail = (): ObjectStorage => {
    if (!deps.storage) throw new HttpError('UNAVAILABLE', 'Photo storage is not set up yet.');
    return deps.storage;
  };

  async function inspectionFor(caller: Caller, id: string): Promise<{ i: InspectionRow; t: TenancyRow }> {
    const i = await store.getInspection(uuidOr404(id));
    if (!i) throw notFound();
    return { i, t: await tenancyFor(deps, caller, i.tenancy_id) };
  }

  function requireRecorder(caller: Caller, i: InspectionRow): void {
    if (i.recorder_id !== caller.userId) throw forbidden('Only the person recording can do that.');
  }

  function requireUnsealed(i: InspectionRow): void {
    if (i.captured_at) throw conflict('This inspection is sealed.');
  }

  /** True when a sealed inspection holds exactly the listed frames, each in the room given for it. */
  async function sealedAsListed(i: InspectionRow, listed: { id: string; room: string }[] | undefined): Promise<boolean> {
    if (!i.captured_at || !listed) return false;
    const stored = await store.listFrames(i.id);
    const roomOf = new Map(listed.map((f) => [f.id, f.room]));
    return stored.length === roomOf.size && stored.every((f) => roomOf.get(f.id) === f.room);
  }

  const signedPut = async (storage: ObjectStorage, f: { id: string; key: string; type: string; size: number }) => {
    const put = await storage.presignPut({ key: f.key, contentType: f.type, contentLength: f.size, expiresInSeconds: UPLOAD_RULES.expirySeconds });
    return { id: f.id, key: f.key, url: put.url, expiresAt: put.expiresAt, headers: put.headers };
  };

  app.post('/uploads/presign', async (c: Ctx) => {
    const caller = c.get('caller');
    const body = await parseBody(c, presignBody);
    const storage = storageOrFail();
    const expiresInSeconds = UPLOAD_RULES.expirySeconds;

    if (body.purpose !== 'ISSUE_PHOTO') {
      requireRole(caller, 'landlord');
      const { i, t } = await inspectionFor(caller, body.inspectionId);
      requireRecorder(caller, i);
      requireUnsealed(i);
      requireOpen(t);

      // A failed upload is signed again for the row it already has: same key, type and length, nothing reserved.
      // The key is write-once, so a frame that did arrive answers 412, which the client counts as uploaded.
      if (body.purpose === 'FRAME_RETRY') {
        const rows = new Map((await store.listFrames(i.id)).map((f) => [f.id, f]));
        const wanted = body.frameIds.map((id) => rows.get(id));
        if (wanted.some((f) => !f)) throw conflict('Some of those photos are not part of this inspection. Reload and try again.');
        return c.json(await Promise.all(wanted.map((f) => signedPut(storage, { id: f!.id, key: f!.s3_key, type: f!.content_type, size: f!.max_bytes }))), 201);
      }

      const type = body.contentType as AllowedContentType;
      // Retries are allowed (a lost upload needs a fresh URL), so the URL budget is larger than the sealed maximum.
      // The sealed maximum is enforced at seal.
      const budget = UPLOAD_RULES.maxPresignedFramesPerInspection;
      if (i.requested_frames + body.sizes.length > budget) {
        throw invalid(`Too many upload URLs were requested for this inspection (at most ${budget}). Seal it with the frames that finished.`);
      }
      const frames = body.sizes.map((size) => {
        const id = deps.randomUuid();
        return { id, size, key: frameKey(t.id, i.id, id, type) };
      });
      // Reserve and insert in one atomic call: it waits for a seal in progress and then refuses.
      const total = await store.registerFrames(
        i.id,
        frames.map((f) => ({
          id: f.id, tenancy_id: t.id, kind: 'FRAME' as const, inspection_id: i.id, uploader_id: caller.userId,
          s3_key: f.key, content_type: type, max_bytes: f.size,
        })),
        budget,
      );
      if (total === null) throw conflict('This inspection can take no more frames.');
      return c.json(await Promise.all(frames.map((f) => signedPut(storage, { ...f, type }))), 201);
    }

    // ISSUE_PHOTO: the tenant of the tenancy attaches one image to a problem report.
    requireRole(caller, 'tenant');
    const type = body.contentType as AllowedContentType;
    const t = await tenancyFor(deps, caller, body.tenancyId);
    // Limits on URLs handed out, so a tenant cannot mint unlimited write access to the bucket. The count and the
    // insert are ONE atomic database call, so parallel requests cannot all slip under the cap.
    const now = deps.now();
    const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();
    const freshSince = new Date(now.getTime() - UPLOAD_RULES.unattachedCountSeconds * 1000).toISOString();
    const id = deps.randomUuid();
    const key = issuePhotoKey(t.id, id, type);
    const claimed = await store.claimIssuePhoto(
      { id, tenancy_id: t.id, kind: 'ISSUE_PHOTO', inspection_id: null, uploader_id: caller.userId, s3_key: key, content_type: type, max_bytes: body.size },
      { freshSince, dayStart, maxUnattached: UPLOAD_RULES.maxUnattachedIssuePhotos, maxPerDay: UPLOAD_RULES.maxIssuePhotosPerUserPerDay },
    );
    if (claimed === 'UNATTACHED') throw limited(`You can add at most ${UPLOAD_RULES.maxUnattachedIssuePhotos} photos to a problem report.`);
    if (claimed === 'DAY') throw limited("You have reached today's photo limit. Try again tomorrow.");
    const put = await storage.presignPut({ key, contentType: type, contentLength: body.size, expiresInSeconds });
    return c.json([{ id, key, url: put.url, expiresAt: put.expiresAt, headers: put.headers }], 201);
  });

  // Landlord, recorder only: fixes the frame count to what is really in S3, records each listed frame's room and
  // makes the inspection read-only.
  app.post('/inspections/:id/seal', async (c) => {
    const caller = c.get('caller');
    requireRole(caller, 'landlord');
    const { i, t } = await inspectionFor(caller, c.req.param('id'));
    requireRecorder(caller, i);
    // The same seal asked again (its response was lost) is confirmed: 200 with the stored row, nothing read from or
    // removed from the bucket. It changes nothing, so it is answered even after the report was issued; refusing it
    // would tell the recorder that photos which are in the report were not saved.
    if (i.captured_at) {
      const again = sealInspectionBody.safeParse(await c.req.json().catch(() => null));
      if (again.success && (await sealedAsListed(i, again.data.frames))) return c.json(inspectionDto(i));
      requireUnsealed(i);
    }
    requireOpen(t);
    if (i.requested_frames < 1) throw invalid('Add at least one frame before sealing.');
    const { rooms, frames: listed, allowPartial } = await parseBody(c, sealInspectionBody);
    const storage = storageOrFail();

    // With a list, only the listed frames count: the rest (a photo the landlord removed) are never looked at and
    // go with the seal. A listed id that is not this inspection's frame refuses the whole request.
    const roomOf = listed && new Map(listed.map((f) => [f.id, f.room]));
    let frames = await store.listFrames(i.id);
    if (roomOf) {
      frames = frames.filter((f) => roomOf.has(f.id));
      if (frames.length !== roomOf.size) throw conflict('Some of those photos are not part of this inspection. Reload and try again.');
    }
    const checked = await Promise.all(
      frames.map(async (f) => {
        const head = await storage.head(f.s3_key);
        // An object over its limit counts as not uploaded: it is left out of the sealed set below.
        return { frame: f, ok: head !== null && head.size >= 1 && head.size <= f.max_bytes };
      }),
    );
    let good = checked.filter((x) => x.ok);
    const missing = checked.filter((x) => !x.ok);

    // Decide what to keep WITHOUT changing anything yet. Nothing is deleted from the database or the bucket until
    // the atomic seal below has been won, so a losing seal (another tab) cannot damage a sealed inspection.
    // Up to 300 URLs may be issued (a lost upload is re-requested), so more than 60 objects can arrive: with
    // allowPartial the first 60 are kept and the rest are discarded.
    const max = UPLOAD_RULES.maxFramesPerInspection;
    if (good.length > max && !allowPartial) {
      throw conflict(`${good.length} frames arrived but an inspection holds at most ${max}. Seal with allowPartial to keep the first ${max} and discard the rest.`);
    }
    good = good.slice(0, max);
    if (good.length < 1) {
      // Nothing is changed: the frames stay registered and the same URLs keep working until they expire.
      throw conflict('Uploads are still in progress. Try again in a moment.');
    }
    if (missing.length > 0 && !allowPartial) {
      throw conflict(`${missing.length} of ${checked.length} frames have not finished uploading. Wait and try again, or seal with only the ${good.length} that finished (allowPartial).`);
    }

    // One atomic claim: the database locks the inspection, refuses if it is already sealed, keeps exactly the
    // frames checked above, and removes every other row of it (a frame registered during the checks included).
    const keepIds = good.map((x) => x.frame.id);
    const at = deps.now().toISOString();
    const frameRooms = roomOf && Object.fromEntries(keepIds.map((id) => [id, roomOf.get(id)!]));
    const result = await store.sealInspection(i.id, { rooms, keepIds, at, frameRooms });
    if (!result) {
      // An identical request (a double tap, a retry) may have won the claim while this one was checking S3.
      const now = await store.getInspection(i.id);
      if (now && (await sealedAsListed(now, listed))) return c.json(inspectionDto(now));
      throw conflict('This inspection was sealed or changed while sealing. Reload and try again.');
    }
    // Only now, after the seal has committed, delete the objects of the rows it removed. Best effort: a failure
    // leaves an orphan object with no row, which no read URL can reach and the orphan sweep removes later.
    await Promise.allSettled(result.removedKeys.map((key) => storage.remove(key)));
    // The row as the database now holds it, built from what was just written rather than read back.
    return c.json(inspectionDto({ ...i, captured_at: at, frame_count: keepIds.length, rooms }));
  });

  // A short-lived read URL for one stored image, after a membership check.
  //   - an inspection frame: the landlord of the tenancy only;
  //   - an issue photo: its tenant (who uploaded it), or the landlord once it is attached to a reported issue.
  app.get('/photos/:id', async (c) => {
    const caller = c.get('caller');
    const frame = await store.getFrame(uuidOr404(c.req.param('id')));
    if (!frame) throw notFound();
    const t = await tenancyFor(deps, caller, frame.tenancy_id);
    const allowed =
      frame.kind === 'FRAME'
        ? caller.role === 'landlord' && t.landlord_id === caller.userId
        : caller.role === 'tenant'
          ? frame.uploader_id === caller.userId
          : frame.attached_at !== null;
    if (!allowed) throw notFound();
    const storage = storageOrFail();
    const { url, expiresAt } = await storage.presignGet({ key: frame.s3_key, expiresInSeconds: UPLOAD_RULES.readExpirySeconds });
    // Housekeeping for a sealed inspection, started only for an allowed reader and never awaited.
    if (frame.inspection_id) startOrphanSweep(deps, storage, frame.inspection_id);
    return c.json({ url, expiresAt });
  });

  return app;
}
