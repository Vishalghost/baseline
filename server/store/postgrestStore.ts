// The real Store: the Data API as service_role (a SigV4-signed client, no key), which BYPASSES row level
// security. That is deliberate and safe only because every route checks the caller's session, role and
// membership before calling a method here (see docs/backend.md, "Auth matrix"). Never expose this client to the browser.
//
// Local stack: `createClient(url, { awsCredentialsProvider })` signs with placeholder credentials, so no AWS
// account is needed. Deployed: the signature comes from the environment's role (amplifygen3:Connect).
import { createClient } from '@aws-amplifygen3/backend-client-js';
import type {
  ContactRow, FindingRow, FrameRow, InspectionRow, InviteRow, IssueEventRow, IssueRow, PriceItemRow, ProfileRow,
  Store, TenancyRow,
} from '../types';

type Backend = ReturnType<typeof createClient>;
interface Failure { message: string; code?: string }
interface Result<T> { data: T | null; error: Failure | null }

export class StoreError extends Error {
  constructor(what: string, failure: Failure) {
    super(`${what}: ${failure.message}${failure.code ? ` (${failure.code})` : ''}`);
    this.name = 'StoreError';
  }
}

function ok<T>(what: string, res: Result<T>): T | null {
  if (res.error) throw new StoreError(what, res.error);
  return res.data;
}

function must<T>(what: string, res: Result<T>): T {
  const data = ok(what, res);
  if (data === null) throw new StoreError(what, { message: 'no row returned' });
  return data;
}

const first = <T>(rows: T[] | null): T | null => (rows && rows.length > 0 ? (rows[0] as T) : null);

function tenancyRow(r: Record<string, unknown>): TenancyRow {
  return { ...(r as unknown as TenancyRow), deposit_minor: Number(r.deposit_minor) };
}

function findingRow(r: Record<string, unknown>): FindingRow {
  return { ...(r as unknown as FindingRow), confidence: Number(r.confidence), amount_minor: Number(r.amount_minor) };
}

const priceRow = (r: Record<string, unknown>): PriceItemRow => ({ ...(r as unknown as PriceItemRow), unit_minor: Number(r.unit_minor) });

export function createPostgrestStore(db: Backend): Store {
  return {
    async getProfile(userId) {
      return ok('getProfile', await db.from('profiles').select('*').eq('user_id', userId).maybeSingle()) as ProfileRow | null;
    },

    async getTenancy(id) {
      const r = ok('getTenancy', await db.from('tenancies').select('*').eq('id', id).maybeSingle());
      return r ? tenancyRow(r as Record<string, unknown>) : null;
    },

    async createTenancy(input) {
      const created = must('createTenancy', await db.from('tenancies').insert(input).select().single());
      const tenancy = tenancyRow(created as unknown as Record<string, unknown>);
      const res = await db
        .from('inspections')
        .insert((['MOVE_IN', 'MOVE_OUT'] as const).map((kind) => ({ tenancy_id: tenancy.id, kind, recorder_id: input.landlord_id })))
        .select();
      if (res.error) {
        // No transaction across two Data API calls: undo the first step so no half-made tenancy is left.
        await db.from('tenancies').delete().eq('id', tenancy.id);
        throw new StoreError('createTenancy inspections', res.error);
      }
      return { tenancy, inspections: (res.data ?? []) as unknown as InspectionRow[] };
    },

    async bindTenant(tenancyId, userId, name) {
      const rows = ok(
        'bindTenant',
        await db.from('tenancies').update({ tenant_id: userId, tenant_name: name }).eq('id', tenancyId).is('tenant_id', null).select('id'),
      );
      return (rows?.length ?? 0) > 0;
    },

    async markReportIssued(tenancyId, at) {
      const rows = ok(
        'markReportIssued',
        await db.from('tenancies').update({ status: 'REPORT_ISSUED', issued_at: at }).eq('id', tenancyId).neq('status', 'REPORT_ISSUED').select('id'),
      );
      return (rows?.length ?? 0) > 0;
    },

    async listInspections(tenancyId) {
      return (ok('listInspections', await db.from('inspections').select('*').eq('tenancy_id', tenancyId).order('kind')) ?? []) as unknown as InspectionRow[];
    },

    async getInspection(id) {
      return ok('getInspection', await db.from('inspections').select('*').eq('id', id).maybeSingle()) as InspectionRow | null;
    },

    async createInspection(tenancyId, kind, recorderId) {
      return must('createInspection', await db.from('inspections').insert({ tenancy_id: tenancyId, kind, recorder_id: recorderId }).select().single()) as unknown as InspectionRow;
    },

    async registerFrames(inspectionId, rows, max) {
      // One rpc = one transaction: reserve and insert cannot be split by a seal.
      const p_rows = rows.map((r) => ({
        id: r.id, tenancy_id: r.tenancy_id, uploader_id: r.uploader_id, s3_key: r.s3_key, content_type: r.content_type, max_bytes: r.max_bytes,
      }));
      const res = (await db.rpc('register_frames', { p_inspection: inspectionId, p_max: max, p_rows })) as Result<number | null>;
      const total = ok('registerFrames', res);
      return total === null || total === undefined ? null : Number(total);
    },

    async sealInspection(id, input) {
      const res = (await db.rpc('seal_inspection', {
        p_id: id, p_rooms: input.rooms, p_keep: input.keepIds, p_at: input.at, p_frame_rooms: input.frameRooms ?? null,
      })) as Result<string[] | null>;
      const removed = ok('sealInspection', res);
      // The seal has committed by now. Do not add a read here: a failed one would report a committed seal as an
      // error and lose the removed keys.
      return removed === null || removed === undefined ? null : { removedKeys: removed };
    },

    async claimOrphanSweep(id, at, sealedBefore) {
      // A single UPDATE: of two parallel requests only one finds the column still null.
      const rows = ok(
        'claimOrphanSweep',
        await db.from('inspections').update({ orphans_swept_at: at }).eq('id', id).is('orphans_swept_at', null).lt('captured_at', sealedBefore).select('id'),
      );
      return (rows?.length ?? 0) > 0;
    },

    async releaseOrphanSweep(id, at) {
      ok('releaseOrphanSweep', await db.from('inspections').update({ orphans_swept_at: null }).eq('id', id).eq('orphans_swept_at', at));
    },

    async insertFrames(rows) {
      if (rows.length === 0) return;
      ok('insertFrames', await db.from('frames').insert(rows));
    },

    async getFrame(id) {
      return ok('getFrame', await db.from('frames').select('*').eq('id', id).maybeSingle()) as FrameRow | null;
    },

    async listFrames(inspectionId) {
      // Up to 300 rows. The Data API may cap a response, so page until the exact count is in: a short read here would
      // make a seal refuse, or drop, frames that exist.
      const rows: FrameRow[] = [];
      for (;;) {
        const res = await db.from('frames').select('*', { count: 'exact' }).eq('inspection_id', inspectionId).order('created_at').order('id').range(rows.length, rows.length + 999);
        const page = (ok('listFrames', res) ?? []) as unknown as FrameRow[];
        rows.push(...page);
        if (page.length === 0 || rows.length >= (res.count ?? 0)) return rows;
      }
    },

    async deleteFrames(ids) {
      if (ids.length === 0) return;
      ok('deleteFrames', await db.from('frames').delete().in('id', ids));
    },

    async claimIssuePhoto(row, limits) {
      // One rpc = one transaction: the counts and the insert cannot be separated by another request.
      const res = (await db.rpc('claim_issue_photo', {
        p_id: row.id, p_tenancy: row.tenancy_id, p_user: row.uploader_id, p_key: row.s3_key, p_content_type: row.content_type,
        p_max_bytes: row.max_bytes, p_fresh_since: limits.freshSince, p_day_start: limits.dayStart,
        p_max_unattached: limits.maxUnattached, p_max_day: limits.maxPerDay,
      })) as Result<'OK' | 'UNATTACHED' | 'DAY'>;
      const out = ok('claimIssuePhoto', res);
      if (out !== 'OK' && out !== 'UNATTACHED' && out !== 'DAY') throw new StoreError('claimIssuePhoto', { message: `unexpected answer ${String(out)}` });
      return out;
    },

    async attachFrame(id) {
      const rows = ok(
        'attachFrame',
        await db.from('frames').update({ attached_at: new Date().toISOString() }).eq('id', id).is('attached_at', null).select('id'),
      );
      return (rows?.length ?? 0) > 0;
    },

    async getFinding(id) {
      const r = ok('getFinding', await db.from('findings').select('*').eq('id', id).maybeSingle());
      return r ? findingRow(r as Record<string, unknown>) : null;
    },

    async listFindings(tenancyId) {
      const rows = ok('listFindings', await db.from('findings').select('*').eq('tenancy_id', tenancyId).order('created_at').order('id')) ?? [];
      return (rows as Record<string, unknown>[]).map(findingRow);
    },

    async updateFinding(id, patch) {
      // One statement in the database: it updates only while the tenancy's report is not issued (see
      // update_finding_if_open), so the check and the write cannot be separated by "issue the report".
      const res = (await db.rpc('update_finding_if_open', { p_id: id, p_patch: patch })) as Result<Record<string, unknown>[] | Record<string, unknown>>;
      const data = ok('updateFinding', res);
      const r = Array.isArray(data) ? first(data) : data;
      return r ? findingRow(r) : null;
    },

    async disputeFinding(id, reason, at) {
      const rows = ok(
        'disputeFinding',
        await db.from('findings').update({ dispute_reason: reason, disputed_at: at }).eq('id', id).eq('status', 'CONFIRMED').is('dispute_reason', null).select(),
      );
      const r = first(rows as Record<string, unknown>[] | null);
      return r ? findingRow(r) : null;
    },

    async getPriceItem(id) {
      const r = ok('getPriceItem', await db.from('price_items').select('*').eq('id', id).maybeSingle());
      return r ? priceRow(r as Record<string, unknown>) : null;
    },

    async listPriceItems(ownerId) {
      const rows = ok('listPriceItems', await db.from('price_items').select('*').eq('owner_id', ownerId).order('created_at')) ?? [];
      return (rows as Record<string, unknown>[]).map(priceRow);
    },

    async getContact(id) {
      return ok('getContact', await db.from('contacts').select('*').eq('id', id).maybeSingle()) as ContactRow | null;
    },

    async insertIssue(row) {
      return must('insertIssue', await db.from('issues').insert(row).select().single()) as unknown as IssueRow;
    },

    async getIssue(id) {
      return ok('getIssue', await db.from('issues').select('*').eq('id', id).maybeSingle()) as IssueRow | null;
    },

    async listIssues(filter) {
      let tenancyIds: string[] | null = null;
      if (filter.landlordId) {
        let q = db.from('tenancies').select('id').eq('landlord_id', filter.landlordId);
        if (filter.tenancyId) q = q.eq('id', filter.tenancyId);
        tenancyIds = ((ok('listIssues tenancies', await q) ?? []) as { id: string }[]).map((t) => t.id);
        if (tenancyIds.length === 0) return [];
      }
      let q = db.from('issues').select('*').order('created_at', { ascending: false });
      if (tenancyIds) q = q.in('tenancy_id', tenancyIds);
      if (filter.reporterId) q = q.eq('reporter_id', filter.reporterId);
      if (filter.tenancyId && !filter.landlordId) q = q.eq('tenancy_id', filter.tenancyId);
      return (ok('listIssues', await q) ?? []) as unknown as IssueRow[];
    },

    async updateIssueStatus(id, fromStatus, to, flags) {
      const rows = ok(
        'updateIssueStatus',
        await db.from('issues').update({ status: to, ...flags }).eq('id', id).eq('status', fromStatus).select(),
      );
      return first(rows as unknown as IssueRow[] | null);
    },

    async setIssueRead(id, flags) {
      ok('setIssueRead', await db.from('issues').update(flags).eq('id', id));
    },

    async setIssueTriage(id, triage) {
      ok('setIssueTriage', await db.from('issues').update({ triage }).eq('id', id));
    },

    async insertEvent(row) {
      return must('insertEvent', await db.from('issue_events').insert(row).select().single()) as unknown as IssueEventRow;
    },

    async listEvents(issueIds) {
      if (issueIds.length === 0) return [];
      return (ok('listEvents', await db.from('issue_events').select('*').in('issue_id', issueIds).order('created_at').order('id')) ?? []) as unknown as IssueEventRow[];
    },

    async createInvite({ tenancyId, tokenHash, createdBy, expiresAt }) {
      return must(
        'createInvite',
        await db.from('invites').insert({ tenancy_id: tenancyId, token_hash: tokenHash, created_by: createdBy, expires_at: expiresAt }).select('id, tenancy_id, expires_at').single(),
      ) as unknown as InviteRow;
    },

    async claimInvite(tokenHash, userId, now) {
      const rows = ok(
        'claimInvite',
        await db
          .from('invites')
          .update({ accepted_by: userId, accepted_at: now })
          .eq('token_hash', tokenHash)
          .is('accepted_at', null)
          .gt('expires_at', now)
          .select('id, tenancy_id, expires_at'),
      );
      return first(rows as unknown as InviteRow[] | null);
    },

    async releaseInvite(inviteId) {
      ok('releaseInvite', await db.from('invites').update({ accepted_by: null, accepted_at: null }).eq('id', inviteId));
    },

    async claimBedrockCall(userId, cap, globalCap) {
      const res = (await db.rpc('bedrock_claim_call', { p_user: userId, p_cap: cap, p_global_cap: globalCap })) as Result<boolean>;
      return ok('claimBedrockCall', res) === true;
    },
  };
}
