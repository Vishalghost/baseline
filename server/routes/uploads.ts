// Uploads go straight from the browser to S3 with a presigned PUT, so no image passes through the app's compute
// (which caps a request body at 6 MB). This file hands out the URLs and, later, short-lived read URLs.
//
// What is enforced, and where:
//   - WHO: the caller's role and membership are checked here, before a URL is signed.
//   - WHERE: the key is built by the server from checked uuids, always under t/<tenancy id>/.
//   - WHAT: the content type is signed (S3 refuses a PUT with another Content-Type) and must be a JPEG, PNG or WebP.
//   - HOW BIG: when the client declares `size`, the exact Content-Length is signed, so S3 refuses any other size.
//     A presigned PUT cannot express "at most N bytes" on its own, so sealing HEADs every object and drops
//     (and deletes) any that is over the limit. Switching to a presigned POST would make the limit hard.
//   - HOW LONG: the URL expires in five minutes.
import { Hono } from 'hono';
import { conflict, forbidden, HttpError, invalid, notFound } from '../errors';
import type { ErrorCode } from '../errors';
import { inspectionDto } from '../dto';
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
    if (i.captured_at) throw conflict('This inspection is sealed.');
  }

  app.post('/uploads/presign', async (c: Ctx) => {
    const caller = c.get('caller');
    const body = await parseBody(c, presignBody);
    const storage = storageOrFail();
    const expiresInSeconds = UPLOAD_RULES.expirySeconds;
    const type = body.contentType as AllowedContentType;

    if (body.purpose === 'FRAME') {
      requireRole(caller, 'landlord');
      const { i, t } = await inspectionFor(caller, body.inspectionId);
      requireRecorder(caller, i);
      requireOpen(t);
      // Retries are allowed (a lost upload needs a fresh URL), so the URL budget is larger than the sealed maximum.
      // The sealed maximum is enforced at seal.
      const budget = UPLOAD_RULES.maxPresignedFramesPerInspection;
      if (i.requested_frames + body.count > budget) {
        throw invalid(`Too many upload URLs were requested for this inspection (at most ${budget}). Seal it with the frames that finished.`);
      }
      const frames = Array.from({ length: body.count }, () => {
        const id = deps.randomUuid();
        return { id, key: frameKey(t.id, i.id, id, type) };
      });
      // Reserve and insert in one atomic call: it waits for a seal in progress and then refuses.
      const total = await store.registerFrames(
        i.id,
        frames.map((f) => ({
          id: f.id, tenancy_id: t.id, kind: 'FRAME' as const, inspection_id: i.id, uploader_id: caller.userId,
          s3_key: f.key, content_type: type, max_bytes: body.size,
        })),
        budget,
      );
      if (total === null) throw conflict('This inspection can take no more frames.');
      const urls = await Promise.all(
        frames.map(async (f) => {
          const put = await storage.presignPut({ key: f.key, contentType: type, contentLength: body.size, expiresInSeconds });
          return { id: f.id, key: f.key, url: put.url, expiresAt: put.expiresAt, headers: put.headers };
        }),
      );
      return c.json(urls, 201);
    }

    // ISSUE_PHOTO: the tenant of the tenancy attaches one image to a problem report.
    requireRole(caller, 'tenant');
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

  // Landlord, recorder only: fixes the frame count to what is really in S3 and makes the inspection read-only.
  app.post('/inspections/:id/seal', async (c) => {
    const caller = c.get('caller');
    requireRole(caller, 'landlord');
    const { i, t } = await inspectionFor(caller, c.req.param('id'));
    requireRecorder(caller, i);
    requireOpen(t);
    if (i.requested_frames < 1) throw invalid('Add at least one frame before sealing.');
    const { rooms, allowPartial } = await parseBody(c, sealInspectionBody);
    const storage = storageOrFail();

    const frames = await store.listFrames(i.id);
    const checked = await Promise.all(
      frames.map(async (f) => {
        const head = await storage.head(f.s3_key);
        const tooBig = head !== null && head.size > f.max_bytes;
        return { frame: f, ok: head !== null && head.size >= 1 && !tooBig, tooBig };
      }),
    );
    // An object over its limit is deleted at once (it must not stay in the bucket), and counts as not uploaded.
    await Promise.all(checked.filter((x) => x.tooBig).map((x) => storage.remove(x.frame.s3_key)));
    let good = checked.filter((x) => x.ok);
    const missing = checked.filter((x) => !x.ok);

    // Decide what to keep WITHOUT changing anything yet. Nothing is deleted from the database or the bucket until
    // the atomic seal below has been won, so a losing seal (another tab) cannot damage a sealed inspection.
    // Up to 120 URLs may be issued (a lost upload is re-requested), so more than 60 objects can arrive: with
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
    const result = await store.sealInspection(i.id, { rooms, keepIds: good.map((x) => x.frame.id), at: deps.now().toISOString() });
    if (!result) throw conflict('This inspection was sealed or changed while sealing. Reload and try again.');
    // Only now, after the seal has committed, delete the objects of the rows it removed. Best effort: a failure
    // leaves an orphan object with no row, which no read URL can reach.
    await Promise.allSettled(result.removedKeys.map((key) => storage.remove(key)));
    const sealed = result.inspection;
    return c.json(inspectionDto(sealed));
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
    const { url, expiresAt } = await storageOrFail().presignGet({ key: frame.s3_key, expiresInSeconds: UPLOAD_RULES.readExpirySeconds });
    return c.json({ url, expiresAt });
  });

  return app;
}
