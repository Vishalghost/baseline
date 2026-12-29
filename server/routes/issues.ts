// Maintenance issues: the tenant reports, the landlord triages and updates, both talk on the timeline.
//
// Tenants have no SELECT on the issues tables, so everything a tenant sees comes from here, through dto.ts,
// which removes triage.assessment. Cross-role writes (a tenant report, a landlord status with a fixer, a
// message to the other side) are all here and all check the session, the role and the membership first.
import { Hono } from 'hono';
import { conflict, invalid, notFound } from '../errors';
import { issueDto, type IssueDto } from '../dto';
import { parseBody, requireRole, tenancyFor, uuidOr404, type AppEnv } from '../http';
import { createIssueBody, issueMessageBody, issueStatusBody } from '../schemas';
import { inCurrency, retriage, runTriage } from '../triageService';
import { UPLOAD_RULES } from '../uploads';
import type { Caller, Deps, IssueRow, IssueStatus, Trade } from '../types';

export const ISSUE_STATUS_ORDER: readonly IssueStatus[] = ['NEW', 'ACKNOWLEDGED', 'FIXER_CALLED', 'RESOLVED'];

export function issueRoutes(deps: Deps): Hono<AppEnv> {
  const app = new Hono<AppEnv>();
  const { store } = deps;
  const log = (message: string) => console.warn(`[triage] ${message}`);

  /** The issue if the caller may see it: the landlord of its tenancy, or the tenant who reported it. */
  async function issueFor(caller: Caller, id: string): Promise<IssueRow> {
    const i = await store.getIssue(uuidOr404(id));
    if (!i) throw notFound();
    const t = await store.getTenancy(i.tenancy_id);
    const ok = t && (caller.role === 'landlord' ? t.landlord_id === caller.userId : t.tenant_id === caller.userId && i.reporter_id === caller.userId);
    if (!ok) throw notFound();
    return i;
  }

  async function photoUrl(i: IssueRow): Promise<string | null> {
    if (!i.photo_key || !deps.storage) return null;
    return (await deps.storage.presignGet({ key: i.photo_key, expiresInSeconds: UPLOAD_RULES.readExpirySeconds })).url;
  }

  async function dtos(caller: Caller, issues: IssueRow[]): Promise<IssueDto[]> {
    const events = issues.length ? await store.listEvents(issues.map((i) => i.id)) : [];
    return Promise.all(issues.map(async (i) => issueDto(caller, i, events, await photoUrl(i))));
  }

  const one = async (caller: Caller, id: string): Promise<IssueDto> => {
    const fresh = await store.getIssue(id);
    if (!fresh) throw notFound();
    return (await dtos(caller, [fresh]))[0]!;
  };

  // Tenant: report a problem. Triage runs here, on the server, and the landlord's assessment is stored with it.
  app.post('/tenancies/:id/issues', async (c) => {
    const caller = c.get('caller');
    requireRole(caller, 'tenant');
    const t = await tenancyFor(deps, caller, c.req.param('id'));
    const body = await parseBody(c, createIssueBody);

    let photoKey: string | null = null;
    let photoFrameId: string | null = null;
    if (body.photoId) {
      const bad = () => invalid('That photo could not be used. Try another one.');
      if (!/^[0-9a-f-]{36}$/i.test(body.photoId)) throw bad();
      const frame = await store.getFrame(body.photoId);
      if (!frame || frame.kind !== 'ISSUE_PHOTO' || frame.tenancy_id !== t.id || frame.uploader_id !== caller.userId || frame.attached_at) throw bad();
      // The browser must really have uploaded it, and within the size limit.
      const head = deps.storage ? await deps.storage.head(frame.s3_key) : null;
      if (head && head.size > frame.max_bytes && deps.storage) {
        // Over its limit: do not leave it in the bucket.
        await deps.storage.remove(frame.s3_key);
        throw bad();
      }
      if (!head) throw bad();
      photoKey = frame.s3_key;
      photoFrameId = frame.id;
    }

    // The estimate is based on the landlord's own price list when an item fits (never a model's number).
    const priceItems = inCurrency(await store.listPriceItems(t.landlord_id), t.currency);
    const triage = await runTriage(
      deps,
      { title: body.title, description: body.description, room: body.room, country: t.country, currency: t.currency, priceItems, userId: caller.userId },
      log,
    );
    const issue = await store.insertIssue({
      tenancy_id: t.id, reporter_id: caller.userId, room: body.room, title: body.title, description: body.description,
      photo_key: photoKey, status: 'NEW', triage, read_by_landlord: false, read_by_tenant: true,
    });
    if (photoFrameId) await store.attachFrame(photoFrameId);
    await store.insertEvent({
      issue_id: issue.id, kind: 'REPORTED', by_role: 'tenant', by_user_id: caller.userId, by_name: caller.name,
      status: null, note: null, fixer_name: null, fixer_trade: null, body: null,
    });
    return c.json(await one(caller, issue.id), 201);
  });

  // Landlord: every issue on their tenancies. Tenant: only their own. Newest first.
  app.get('/issues', async (c) => {
    const caller = c.get('caller');
    const tenancyId = c.req.query('tenancyId');
    if (tenancyId !== undefined) await tenancyFor(deps, caller, tenancyId);
    const issues = await store.listIssues(
      caller.role === 'landlord' ? { landlordId: caller.userId, tenancyId } : { reporterId: caller.userId, tenancyId },
    );
    issues.sort((a, b) => b.created_at.localeCompare(a.created_at));
    return c.json(await dtos(caller, issues));
  });

  // Landlord: issues not yet opened. Tenant: their own issues with an update they have not opened.
  app.get('/issues/unread-count', async (c) => {
    const caller = c.get('caller');
    const issues = await store.listIssues(caller.role === 'landlord' ? { landlordId: caller.userId } : { reporterId: caller.userId });
    const unread = issues.filter((i) => (caller.role === 'landlord' ? !i.read_by_landlord : !i.read_by_tenant));
    return c.json({ count: unread.length });
  });

  app.get('/issues/:id', async (c) => {
    const caller = c.get('caller');
    const i = await issueFor(caller, c.req.param('id'));
    return c.json((await dtos(caller, [i]))[0]);
  });

  // Landlord: status only moves forward. A fixer may be named (by one of the landlord's own contacts) with FIXER_CALLED.
  app.post('/issues/:id/status', async (c) => {
    const caller = c.get('caller');
    requireRole(caller, 'landlord');
    const i = await issueFor(caller, c.req.param('id'));
    const { status, contactId, note } = await parseBody(c, issueStatusBody);
    const from = ISSUE_STATUS_ORDER.indexOf(i.status);
    const to = ISSUE_STATUS_ORDER.indexOf(status);
    if (to <= from) throw conflict('An issue can only move forward, and cannot go back to an earlier status.');
    let fixer: { name: string; trade: Trade } | null = null;
    if (contactId !== undefined) {
      if (status !== 'FIXER_CALLED') throw invalid('A fixer can only be named when marking the fixer as called.');
      const contact = await store.getContact(uuidOr404(contactId));
      // Someone else's contact looks like a missing one. The tenant gets the name and trade, never the phone.
      if (!contact || contact.owner_id !== caller.userId) throw notFound();
      fixer = { name: contact.name, trade: contact.trade };
    }
    const updated = await store.updateIssueStatus(i.id, i.status, status, { read_by_landlord: true, read_by_tenant: false });
    if (!updated) throw conflict('An issue can only move forward, and cannot go back to an earlier status.');
    await store.insertEvent({
      issue_id: i.id, kind: 'STATUS', by_role: 'landlord', by_user_id: caller.userId, by_name: caller.name,
      status, note: note ? note : null, fixer_name: fixer?.name ?? null, fixer_trade: fixer?.trade ?? null, body: null,
    });
    return c.json(await one(caller, i.id));
  });

  // Landlord or the reporting tenant: a message on the timeline, unread for the other side.
  app.post('/issues/:id/messages', async (c) => {
    const caller = c.get('caller');
    const i = await issueFor(caller, c.req.param('id'));
    const { text } = await parseBody(c, issueMessageBody);
    await store.insertEvent({
      issue_id: i.id, kind: 'MESSAGE', by_role: caller.role, by_user_id: caller.userId, by_name: caller.name,
      status: null, note: null, fixer_name: null, fixer_trade: null, body: text,
    });
    await store.setIssueRead(
      i.id,
      caller.role === 'landlord' ? { read_by_landlord: true, read_by_tenant: false } : { read_by_tenant: true, read_by_landlord: false },
    );
    return c.json(await one(caller, i.id));
  });

  // Either role: clears that role's unread dot. Safe to repeat.
  app.post('/issues/:id/read', async (c) => {
    const caller = c.get('caller');
    const i = await issueFor(caller, c.req.param('id'));
    await store.setIssueRead(i.id, caller.role === 'landlord' ? { read_by_landlord: true } : { read_by_tenant: true });
    return c.json(await one(caller, i.id));
  });

  // Landlord: run triage again (a better rules pass, or the model when TRIAGE_MODE=bedrock). Counts against the daily cap.
  app.post('/issues/:id/triage', async (c) => {
    const caller = c.get('caller');
    requireRole(caller, 'landlord');
    const i = await issueFor(caller, c.req.param('id'));
    const t = await tenancyFor(deps, caller, i.tenancy_id);
    const priceItems = inCurrency(await store.listPriceItems(t.landlord_id), t.currency);
    const { triage, note } = await retriage(
      deps,
      { title: i.title, description: i.description, room: i.room, country: t.country, currency: t.currency, priceItems, userId: caller.userId },
      i.triage,
      log,
    );
    if (triage !== i.triage) await store.setIssueTriage(i.id, triage);
    return c.json({ ...(await one(caller, i.id)), note });
  });

  return app;
}
