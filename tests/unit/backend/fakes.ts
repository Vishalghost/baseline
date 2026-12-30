// In-memory stand-ins for the database, S3 and sign-in, so the route handlers run exactly as in production with
// no network. The fake Store enforces the same atomic rules the real one gets from SQL (forward-only status,
// one-time invite claim, frame cap), so route tests prove behaviour and not just wiring.
import { createApp } from '../../../server/app';
import { loadConfig, type Config } from '../../../server/config';
import type {
  ContactRow, Deps, FindingRow, FrameRow, InspectionRow, InviteRow, IssueEventRow, IssueRow, ModelCall,
  ObjectStorage, PriceItemRow, ProfileRow, Store, TenancyRow,
} from '../../../server/types';

export const ids = {
  ananya: 'user-ananya',
  vikram: 'user-vikram',
  rohan: 'user-rohan',
  priya: 'user-priya',
  maria: 'user-maria',
  jordan: 'user-jordan',
  nobody: 'user-without-profile',
} as const;

let counter = 0;
/** Deterministic, well-formed uuids: aaaaaaaa-0000-4000-8000-000000000001, ... */
export const uuid = (prefix = 'aaaaaaaa'): string => `${prefix}-0000-4000-8000-${String(++counter).padStart(12, '0')}`;

export class MemoryStore implements Store {
  profiles: ProfileRow[] = [];
  tenancies: TenancyRow[] = [];
  inspections: InspectionRow[] = [];
  frames: FrameRow[] = [];
  findings: FindingRow[] = [];
  prices: PriceItemRow[] = [];
  contacts: ContactRow[] = [];
  issues: IssueRow[] = [];
  events: IssueEventRow[] = [];
  invites: { id: string; tenancy_id: string; token_hash: string; created_by: string; expires_at: string; accepted_by: string | null }[] = [];
  usage = new Map<string, number>();
  /** Every call, so tests can assert what was (not) asked of the store. */
  calls: string[] = [];
  private clock = 0;
  private stamp = () => new Date(Date.UTC(2026, 11, 20, 12, 0, this.clock++)).toISOString();

  async getProfile(userId: string) {
    return this.profiles.find((p) => p.user_id === userId) ?? null;
  }
  async getTenancy(id: string) {
    return this.tenancies.find((t) => t.id === id) ?? null;
  }
  async createTenancy(input: Parameters<Store['createTenancy']>[0]) {
    const tenancy: TenancyRow = { ...input, id: uuid('33333333'), tenant_id: null, tenant_name: null, status: 'ACTIVE', issued_at: null };
    this.tenancies.push(tenancy);
    const inspections = (['MOVE_IN', 'MOVE_OUT'] as const).map((kind) => this.newInspection(tenancy.id, kind, input.landlord_id));
    return { tenancy, inspections };
  }
  private newInspection(tenancyId: string, kind: InspectionRow['kind'], recorder: string): InspectionRow {
    const i: InspectionRow = {
      id: uuid('44444444'), tenancy_id: tenancyId, kind, recorder_id: recorder, captured_at: null, frame_count: 0, requested_frames: 0, rooms: [],
    };
    this.inspections.push(i);
    return i;
  }
  async bindTenant(tenancyId: string, userId: string, name: string) {
    const t = this.tenancies.find((x) => x.id === tenancyId);
    if (!t || t.tenant_id) return false;
    t.tenant_id = userId;
    t.tenant_name = name;
    return true;
  }
  async markReportIssued(tenancyId: string, at: string) {
    const t = this.tenancies.find((x) => x.id === tenancyId);
    if (!t || t.status === 'REPORT_ISSUED') return false;
    t.status = 'REPORT_ISSUED';
    t.issued_at = at;
    return true;
  }
  async listInspections(tenancyId: string) {
    return this.inspections.filter((i) => i.tenancy_id === tenancyId);
  }
  async getInspection(id: string) {
    return this.inspections.find((i) => i.id === id) ?? null;
  }
  async createInspection(tenancyId: string, kind: InspectionRow['kind'], recorderId: string) {
    return this.newInspection(tenancyId, kind, recorderId);
  }
  /** Mirrors register_frames: no await, so a seal cannot run between the reserve and the insert. */
  async registerFrames(inspectionId: string, rows: Parameters<Store['registerFrames']>[1], max: number) {
    const i = this.inspections.find((x) => x.id === inspectionId);
    if (!i || i.captured_at || i.requested_frames + rows.length > max) return null;
    i.requested_frames += rows.length;
    for (const r of rows) this.frames.push({ ...r, attached_at: null, created_at: this.stamp() });
    return i.requested_frames;
  }
  /** Mirrors seal_inspection: one synchronous step, keeps exactly keepIds, returns the removed keys. */
  async sealInspection(id: string, input: Parameters<Store['sealInspection']>[1]) {
    const i = this.inspections.find((x) => x.id === id);
    if (!i || i.captured_at) return null;
    const mine = this.frames.filter((f) => f.inspection_id === id);
    const keep = new Set(input.keepIds);
    if (keep.size < 1 || mine.filter((f) => keep.has(f.id)).length !== keep.size) return null;
    const removed = mine.filter((f) => !keep.has(f.id));
    this.frames = this.frames.filter((f) => !removed.includes(f));
    const rooms = input.frameRooms;
    if (rooms) for (const f of mine) if (keep.has(f.id)) f.room = rooms[f.id] ?? null;
    Object.assign(i, { captured_at: input.at, frame_count: keep.size, rooms: input.rooms });
    return { removedKeys: removed.map((f) => f.s3_key) };
  }
  /** Mirrors the single conditional UPDATE: no await, and only a long-enough-sealed, unclaimed row matches. */
  async claimOrphanSweep(id: string, at: string, sealedBefore: string) {
    const i = this.inspections.find((x) => x.id === id);
    if (!i?.captured_at || i.orphans_swept_at || Date.parse(i.captured_at) >= Date.parse(sealedBefore)) return false;
    i.orphans_swept_at = at;
    return true;
  }
  async releaseOrphanSweep(id: string, at: string) {
    const i = this.inspections.find((x) => x.id === id);
    if (i && i.orphans_swept_at === at) i.orphans_swept_at = null;
  }
  /** Mirrors the frames_locked_after_seal trigger. */
  private assertOpen(inspectionId: string | null) {
    if (inspectionId && this.inspections.find((x) => x.id === inspectionId)?.captured_at) {
      throw new Error('This inspection is sealed, so its frames can no longer change.');
    }
  }
  async insertFrames(rows: Parameters<Store['insertFrames']>[0]) {
    for (const r of rows) this.assertOpen(r.inspection_id);
    for (const r of rows) this.frames.push({ ...r, attached_at: null, created_at: this.stamp() });
  }
  async getFrame(id: string) {
    return this.frames.find((f) => f.id === id) ?? null;
  }
  async listFrames(inspectionId: string) {
    return this.frames.filter((f) => f.inspection_id === inspectionId);
  }
  async deleteFrames(idsToDelete: string[]) {
    for (const f of this.frames.filter((x) => idsToDelete.includes(x.id))) this.assertOpen(f.inspection_id);
    this.frames = this.frames.filter((f) => !idsToDelete.includes(f.id));
  }
  /** Mirrors claim_issue_photo. No await between the counts and the push, so parallel requests are serialised like the advisory lock does. */
  async claimIssuePhoto(row: Parameters<Store['claimIssuePhoto']>[0], limits: Parameters<Store['claimIssuePhoto']>[1]) {
    const mine = this.frames.filter((f) => f.kind === 'ISSUE_PHOTO' && f.uploader_id === row.uploader_id);
    const open = mine.filter((f) => f.tenancy_id === row.tenancy_id && !f.attached_at && (f.created_at ?? '') >= limits.freshSince).length;
    if (open >= limits.maxUnattached) return 'UNATTACHED' as const;
    if (mine.filter((f) => (f.created_at ?? '') >= limits.dayStart).length >= limits.maxPerDay) return 'DAY' as const;
    // The database stamps now(); the route's clock is freshSince plus the window, so tests that move the clock stay consistent.
    const now = new Date(Date.parse(limits.freshSince) + (300 + 60) * 1000).toISOString();
    this.frames.push({ ...row, attached_at: null, created_at: now });
    return 'OK' as const;
  }
  async attachFrame(id: string) {
    const f = this.frames.find((x) => x.id === id);
    if (!f || f.attached_at) return false;
    f.attached_at = this.stamp();
    return true;
  }
  async getFinding(id: string) {
    return this.findings.find((f) => f.id === id) ?? null;
  }
  async listFindings(tenancyId: string) {
    return this.findings.filter((f) => f.tenancy_id === tenancyId);
  }
  async updateFinding(id: string, patch: Parameters<Store['updateFinding']>[1]) {
    const f = this.findings.find((x) => x.id === id);
    if (!f) return null;
    // Mirrors update_finding_if_open: nothing changes once the report is issued.
    if (this.tenancies.find((t) => t.id === f.tenancy_id)?.status === 'REPORT_ISSUED') return null;
    Object.assign(f, patch);
    return f;
  }
  async disputeFinding(id: string, reason: string, at: string) {
    const f = this.findings.find((x) => x.id === id);
    if (!f || f.status !== 'CONFIRMED' || f.dispute_reason !== null) return null;
    f.dispute_reason = reason;
    f.disputed_at = at;
    return f;
  }
  async getPriceItem(id: string) {
    return this.prices.find((p) => p.id === id) ?? null;
  }
  async listPriceItems(ownerId: string) {
    return this.prices.filter((p) => p.owner_id === ownerId);
  }
  async getContact(id: string) {
    return this.contacts.find((c) => c.id === id) ?? null;
  }
  async insertIssue(row: Parameters<Store['insertIssue']>[0]) {
    const i: IssueRow = { ...row, id: uuid('66666666'), created_at: this.stamp() };
    this.issues.push(i);
    return i;
  }
  async getIssue(id: string) {
    return this.issues.find((i) => i.id === id) ?? null;
  }
  async listIssues(filter: Parameters<Store['listIssues']>[0]) {
    const mine = new Set(this.tenancies.filter((t) => !filter.landlordId || t.landlord_id === filter.landlordId).map((t) => t.id));
    return this.issues.filter(
      (i) =>
        (!filter.landlordId || mine.has(i.tenancy_id)) &&
        (!filter.reporterId || i.reporter_id === filter.reporterId) &&
        (!filter.tenancyId || i.tenancy_id === filter.tenancyId),
    );
  }
  async updateIssueStatus(id: string, from: IssueRow['status'], to: IssueRow['status'], flags: { read_by_landlord: boolean; read_by_tenant: boolean }) {
    const i = this.issues.find((x) => x.id === id);
    if (!i || i.status !== from) return null;
    Object.assign(i, flags, { status: to });
    return i;
  }
  async setIssueRead(id: string, flags: Partial<{ read_by_landlord: boolean; read_by_tenant: boolean }>) {
    const i = this.issues.find((x) => x.id === id);
    if (i) Object.assign(i, flags);
  }
  async setIssueTriage(id: string, triage: IssueRow['triage']) {
    const i = this.issues.find((x) => x.id === id);
    if (i) i.triage = triage;
  }
  async insertEvent(row: Parameters<Store['insertEvent']>[0]) {
    const e: IssueEventRow = { ...row, id: uuid('77777777'), created_at: this.stamp() };
    this.events.push(e);
    return e;
  }
  async listEvents(issueIds: string[]) {
    return this.events.filter((e) => issueIds.includes(e.issue_id));
  }
  async createInvite(input: { tenancyId: string; tokenHash: string; createdBy: string; expiresAt: string }): Promise<InviteRow> {
    const row = { id: uuid('88888888'), tenancy_id: input.tenancyId, token_hash: input.tokenHash, created_by: input.createdBy, expires_at: input.expiresAt, accepted_by: null };
    this.invites.push(row);
    return { id: row.id, tenancy_id: row.tenancy_id, expires_at: row.expires_at };
  }
  async claimInvite(tokenHash: string, userId: string, now: string) {
    const inv = this.invites.find((i) => i.token_hash === tokenHash && !i.accepted_by && i.expires_at > now);
    if (!inv) return null;
    inv.accepted_by = userId;
    return { id: inv.id, tenancy_id: inv.tenancy_id, expires_at: inv.expires_at };
  }
  async releaseInvite(inviteId: string) {
    const inv = this.invites.find((i) => i.id === inviteId);
    if (inv) inv.accepted_by = null;
  }
  /** Global model calls today (mirrors bedrock_usage_global). */
  globalUsage = 0;
  async claimBedrockCall(userId: string, cap: number, globalCap: number) {
    this.calls.push('claimBedrockCall');
    // Mirrors bedrock_claim_call: a cap below 1 is false before anything is counted; the global cap takes the user's claim back.
    if (cap < 1 || globalCap < 1) return false;
    const n = this.usage.get(userId) ?? 0;
    if (n >= cap || this.globalUsage >= globalCap) return false;
    this.usage.set(userId, n + 1);
    this.globalUsage += 1;
    return true;
  }
}

/** An in-memory bucket: tests "upload" by calling put(), and every presign is recorded. */
export class MemoryStorage implements ObjectStorage {
  objects = new Map<string, number>();
  presigned: { op: 'put' | 'get'; key: string; contentType?: string; contentLength?: number; expiresInSeconds: number }[] = [];
  put(key: string, size: number): void {
    this.objects.set(key, size);
  }
  async presignPut(i: { key: string; contentType: string; contentLength?: number; expiresInSeconds: number }) {
    this.presigned.push({ op: 'put', ...i });
    return { url: `https://bucket.test/${i.key}?sig=put`, expiresAt: '2026-12-20T12:05:00.000Z', headers: { 'Content-Type': i.contentType } };
  }
  async presignGet(i: { key: string; expiresInSeconds: number }) {
    this.presigned.push({ op: 'get', ...i });
    return { url: `https://bucket.test/${i.key}?sig=get`, expiresAt: '2026-12-20T12:05:00.000Z' };
  }
  async head(key: string) {
    const size = this.objects.get(key);
    return size === undefined ? null : { size };
  }
  async remove(key: string) {
    this.objects.delete(key);
  }
  async list(prefix: string) {
    return [...this.objects.keys()].filter((k) => k.startsWith(prefix));
  }
}

export interface Harness {
  store: MemoryStore;
  storage: MemoryStorage;
  deps: Deps;
  modelFactory: { calls: number };
  /** A request as a signed-in user (`x-test-user` header), or anonymous when `as` is omitted. */
  call: (method: string, path: string, opts?: { as?: string; body?: unknown; headers?: Record<string, string>; raw?: string }) => Promise<{ status: number; json: Json }>;
}

const baseEnv = {
  AMPLIFY_BACKEND_URL: 'http://localhost:3001',
  AMPLIFY_BACKEND_PUBLISHABLE_KEY: 'hpk_v1.local',
  BUCKET_NAME: 'baseline-test-bucket',
  BUCKET_REGION: 'us-east-1',
};

// Test responses are probed freely (r.json[0].key, r.json.url ...), so they are loosely typed on purpose.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Json = any;

function parseJson(text: string): Json {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

export function seeded(opts: { env?: Record<string, string>; model?: ModelCall; storage?: boolean } = {}): Harness {
  const store = new MemoryStore();
  const storage = new MemoryStorage();
  const modelFactory = { calls: 0 };
  const config: Config = loadConfig({ ...baseEnv, ...opts.env });

  const profile = (user_id: string, role: ProfileRow['role'], display_name: string, country: ProfileRow['country'], phone: string | null = null) =>
    store.profiles.push({ user_id, role, display_name, country, phone });
  profile(ids.ananya, 'landlord', 'Ananya Rao', 'IN', '+919845012345');
  profile(ids.vikram, 'landlord', 'Vikram Menon', 'IN', '+919741012345');
  profile(ids.maria, 'landlord', 'Maria Alvarez', 'US', '+15125550134');
  profile(ids.rohan, 'tenant', 'Rohan Mehta', 'IN');
  profile(ids.priya, 'tenant', 'Priya Raman', 'IN');
  profile(ids.jordan, 'tenant', 'Jordan Lee', 'US');

  const ten = (over: Partial<TenancyRow> & Pick<TenancyRow, 'id' | 'landlord_id' | 'tenant_id'>): TenancyRow => {
    const t: TenancyRow = {
      tenant_email: 'x@example.com', tenant_name: null, address: '1 Test Road', unit: '', country: 'IN', state: null,
      currency: 'INR', deposit_minor: 10000000, status: 'ACTIVE', issued_at: null, ...over,
    };
    store.tenancies.push(t);
    return t;
  };
  // t1: Ananya + Rohan. t2: Ananya + Priya. t3: Vikram, no tenant yet. t4: Maria + Jordan in Austin.
  ten({ id: T1, landlord_id: ids.ananya, tenant_id: ids.rohan, tenant_name: 'Rohan Mehta' });
  ten({ id: T2, landlord_id: ids.ananya, tenant_id: ids.priya, tenant_name: 'Priya Raman' });
  ten({ id: T3, landlord_id: ids.vikram, tenant_id: null });
  ten({ id: T4, landlord_id: ids.maria, tenant_id: ids.jordan, tenant_name: 'Jordan Lee', country: 'US', state: 'TX', currency: 'USD', deposit_minor: 180000 });
  for (const t of store.tenancies) {
    store.inspections.push(
      { id: uuid('44444444'), tenancy_id: t.id, kind: 'MOVE_IN', recorder_id: t.landlord_id, captured_at: '2026-01-04T16:20:00Z', frame_count: 4, requested_frames: 4, rooms: ['Kitchen'] },
      { id: uuid('44444444'), tenancy_id: t.id, kind: 'MOVE_OUT', recorder_id: t.landlord_id, captured_at: null, frame_count: 0, requested_frames: 0, rooms: [] },
    );
  }

  store.prices.push(
    { id: P_REPAINT, owner_id: ids.ananya, label: 'Repaint wall section', unit_minor: 350000, currency: 'INR' },
    { id: P_SWITCH, owner_id: ids.ananya, label: 'Switchboard repair', unit_minor: 80000, currency: 'INR' },
    { id: P_VIKRAM, owner_id: ids.vikram, label: 'Chimney and hob deep clean', unit_minor: 220000, currency: 'INR' },
    { id: P_USD, owner_id: ids.maria, label: 'Repaint wall section', unit_minor: 15000, currency: 'USD' },
  );
  store.contacts.push(
    { id: C_PLUMBER, owner_id: ids.ananya, name: 'Suresh Kulkarni', trade: 'plumber', country: 'IN', phone: '+919845001234' },
    { id: C_VIKRAM, owner_id: ids.vikram, name: 'Ramesh Naik', trade: 'appliance technician', country: 'IN', phone: '+919741005678' },
  );
  const finding = (id: string, tenancy: string, status: FindingRow['status'], extra: Partial<FindingRow> = {}) =>
    store.findings.push({
      id, tenancy_id: tenancy, room: 'Living room', feature: 'North wall', verdict: 'DAMAGE', reason: 'A scuff.', confidence: 0.86, status,
      scene: 'wall', move_in_at: '2026-01-04T16:21:10Z', move_out_at: '2026-12-02T18:06:42Z', price_item_id: null, price_label: null,
      amount_minor: 0, ai_original: { verdict: 'DAMAGE', reason: 'A scuff.', confidence: 0.86 }, dispute_reason: null, disputed_at: null, ...extra,
    });
  finding(F_PENDING, T1, 'PENDING');
  finding(F_CONFIRMED, T1, 'CONFIRMED', { price_item_id: P_REPAINT, price_label: 'Repaint wall section', amount_minor: 350000 });
  finding(F_OTHER, T2, 'PENDING');

  const deps: Deps = {
    config,
    // A test user is identified by the x-test-user header; no header means signed out.
    authenticate: async (req) => {
      const u = req.headers.get('x-test-user');
      return u ? { userId: u } : null;
    },
    store,
    storage: opts.storage === false ? null : storage,
    createModelCall: () => {
      modelFactory.calls += 1;
      if (!opts.model) throw new Error('No model was expected to be built in this test.');
      return opts.model;
    },
    now: () => new Date('2026-12-20T12:00:00.000Z'),
    randomUuid: () => uuid('99999999'),
    randomToken: () => `token-${'x'.repeat(40)}-${++counter}`,
  };

  const app = createApp(deps);
  return {
    store, storage, deps, modelFactory,
    async call(method, path, o = {}) {
      const headers: Record<string, string> = { ...(o.headers ?? {}) };
      if (o.as) headers['x-test-user'] = o.as;
      let body: string | undefined = o.raw;
      if (o.body !== undefined) {
        body = JSON.stringify(o.body);
        headers['content-type'] ??= 'application/json';
      }
      const res = await app.request(path, { method, headers, body });
      const text = await res.text();
      const json = parseJson(text);
      return { status: res.status, json };
    },
  };
}

export const T1 = '33333333-1111-4000-8000-000000000001';
export const T2 = '33333333-1111-4000-8000-000000000002';
export const T3 = '33333333-1111-4000-8000-000000000003';
export const T4 = '33333333-1111-4000-8000-000000000004';
export const P_REPAINT = '11111111-1111-4000-8000-000000000001';
export const P_SWITCH = '11111111-1111-4000-8000-000000000002';
export const P_VIKRAM = '11111111-1111-4000-8000-000000000003';
export const P_USD = '11111111-1111-4000-8000-000000000004';
export const C_PLUMBER = '22222222-1111-4000-8000-000000000001';
export const C_VIKRAM = '22222222-1111-4000-8000-000000000002';
export const F_PENDING = '55555555-1111-4000-8000-000000000001';
export const F_CONFIRMED = '55555555-1111-4000-8000-000000000002';
export const F_OTHER = '55555555-1111-4000-8000-000000000003';
export const MISSING = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
