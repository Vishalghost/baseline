// Shared types for the /api server: database rows, the repository (`Store`) the routes talk to, and the
// services they depend on. Routes never import the Postgres client, the S3 SDK or Bedrock directly; they get
// these interfaces through `Deps`, so tests inject fakes and the real wiring lives in deps.ts.
import type { IssueCategory, Trade, TriageResult } from '../src/lib/triage';

export type Role = 'landlord' | 'tenant';
export type Country = 'IN' | 'US';
export type Currency = 'INR' | 'USD';
export type InspectionKind = 'MOVE_IN' | 'MOVE_OUT';
export type TenancyStatus = 'ACTIVE' | 'MOVE_OUT_REVIEW' | 'REPORT_ISSUED';
export type FindingStatus = 'PENDING' | 'CONFIRMED' | 'REJECTED';
export type IssueStatus = 'NEW' | 'ACKNOWLEDGED' | 'FIXER_CALLED' | 'RESOLVED';
export type FrameKind = 'FRAME' | 'ISSUE_PHOTO';

/** The signed-in person making a request: identity from the session, role from the profiles table. */
export interface Caller {
  userId: string;
  role: Role;
  name: string;
  country: Country;
  phone: string | null;
}

/** What the session says about the caller, before the profile lookup. */
export interface SessionUser {
  userId: string;
  email?: string;
  name?: string;
}

/** Verifies the request's session. Real: createServerAuth. Tests: a fake that maps a header to a user. */
export type Authenticator = (request: Request) => Promise<SessionUser | null>;

export interface ProfileRow {
  user_id: string;
  role: Role;
  display_name: string;
  country: Country;
  phone: string | null;
}

export interface TenancyRow {
  id: string;
  landlord_id: string;
  tenant_id: string | null;
  tenant_email: string;
  tenant_name: string | null;
  address: string;
  unit: string;
  country: Country;
  state: string | null;
  currency: Currency;
  deposit_minor: number;
  status: TenancyStatus;
  issued_at: string | null;
}

export interface InspectionRow {
  id: string;
  tenancy_id: string;
  kind: InspectionKind;
  recorder_id: string;
  captured_at: string | null;
  frame_count: number;
  requested_frames: number;
  rooms: string[];
  /** When late uploads were swept from the bucket (server-only bookkeeping, never sent to the browser). */
  orphans_swept_at?: string | null;
}

export interface FrameRow {
  id: string;
  tenancy_id: string;
  kind: FrameKind;
  inspection_id: string | null;
  uploader_id: string;
  s3_key: string;
  content_type: string;
  max_bytes: number;
  attached_at: string | null;
  created_at?: string;
  /** Set by the seal, for a sealed inspection frame whose room was given. */
  room?: string | null;
}

export interface AiOriginal {
  verdict: string;
  reason: string;
  confidence: number;
}

export interface FindingRow {
  id: string;
  tenancy_id: string;
  room: string;
  feature: string;
  verdict: 'DAMAGE' | 'NORMAL_WEAR' | 'NOT_COMPARABLE';
  reason: string;
  confidence: number;
  status: FindingStatus;
  scene: 'wall' | 'floor' | 'counter' | 'window';
  move_in_at: string;
  move_out_at: string;
  price_item_id: string | null;
  price_label: string | null;
  amount_minor: number;
  ai_original: AiOriginal;
  dispute_reason: string | null;
  disputed_at: string | null;
}

export interface PriceItemRow {
  id: string;
  owner_id: string;
  label: string;
  unit_minor: number;
  currency: Currency;
}

export interface ContactRow {
  id: string;
  owner_id: string;
  name: string;
  trade: Trade;
  country: Country;
  phone: string;
}

export interface IssueRow {
  id: string;
  tenancy_id: string;
  reporter_id: string;
  room: string;
  title: string;
  description: string;
  photo_key: string | null;
  status: IssueStatus;
  /** Full triage including the landlord-only assessment. Stripped by dto.ts for a tenant. */
  triage: TriageResult;
  read_by_landlord: boolean;
  read_by_tenant: boolean;
  created_at: string;
}

export interface IssueEventRow {
  id: string;
  issue_id: string;
  kind: 'REPORTED' | 'STATUS' | 'MESSAGE';
  by_role: Role;
  by_user_id: string;
  by_name: string;
  status: IssueStatus | null;
  note: string | null;
  fixer_name: string | null;
  fixer_trade: Trade | null;
  body: string | null;
  created_at: string;
}

export interface InviteRow {
  id: string;
  tenancy_id: string;
  expires_at: string;
}

export type NewTenancy = Pick<
  TenancyRow,
  'landlord_id' | 'tenant_email' | 'address' | 'unit' | 'country' | 'state' | 'currency' | 'deposit_minor'
>;

export type NewIssue = Omit<IssueRow, 'id' | 'created_at'>;
export type NewIssueEvent = Omit<IssueEventRow, 'id' | 'created_at'>;
export type NewFrame = Omit<FrameRow, 'id' | 'attached_at' | 'created_at' | 'room'> & { id: string };

export interface IssueFilter {
  /** Issues on tenancies this landlord owns. */
  landlordId?: string;
  /** Issues this person reported. */
  reporterId?: string;
  tenancyId?: string;
}

/**
 * Everything the routes read and write. The real implementation (store/postgrestStore.ts) calls the Data API as
 * service_role, which bypasses RLS: so EVERY method here is a raw access, and the routes are responsible for
 * checking the caller's role and membership before using one. Tests use an in-memory fake.
 */
export interface Store {
  getProfile(userId: string): Promise<ProfileRow | null>;

  getTenancy(id: string): Promise<TenancyRow | null>;
  /** Creates the tenancy and its open MOVE_IN and MOVE_OUT inspections together (undone if the second step fails). */
  createTenancy(input: NewTenancy): Promise<{ tenancy: TenancyRow; inspections: InspectionRow[] }>;
  /** Binds the tenant to a tenancy that has none yet. False when someone is already bound. */
  bindTenant(tenancyId: string, userId: string, name: string): Promise<boolean>;
  /** ACTIVE or MOVE_OUT_REVIEW to REPORT_ISSUED. False when it was already issued. */
  markReportIssued(tenancyId: string, at: string): Promise<boolean>;

  listInspections(tenancyId: string): Promise<InspectionRow[]>;
  getInspection(id: string): Promise<InspectionRow | null>;
  createInspection(tenancyId: string, kind: InspectionKind, recorderId: string): Promise<InspectionRow>;
  /**
   * Reserves URLs for `rows` on an open inspection (at most `max` in total) and inserts the rows, in one atomic
   * call: it waits for a seal in progress and then refuses. Returns the new total, or null (nothing inserted) when
   * the inspection is sealed, missing or over budget.
   */
  registerFrames(inspectionId: string, rows: NewFrame[], max: number): Promise<number | null>;
  /**
   * Seals atomically: locks the inspection, refuses if it is already sealed or a kept id is not one of its frames,
   * removes every other frame row (late ones included), records `frameRooms` (frame id to room) on the kept rows,
   * sets captured_at, frame_count and rooms. Returns the s3
   * keys of the removed rows (delete those objects only after this returns), or null. Nothing is read back after
   * the commit, so a committed seal cannot be reported as a failure: the caller already knows what was written.
   */
  sealInspection(
    id: string,
    input: { rooms: string[]; keepIds: string[]; at: string; frameRooms?: Record<string, string> },
  ): Promise<{ removedKeys: string[] } | null>;
  /**
   * Claims the one orphan sweep of an inspection sealed before `sealedBefore`, in one statement. False when it is
   * not sealed that long, or already claimed.
   */
  claimOrphanSweep(id: string, at: string, sealedBefore: string): Promise<boolean>;
  /** Gives back the claim made at `at`, so a failed sweep can be tried again. */
  releaseOrphanSweep(id: string, at: string): Promise<void>;

  insertFrames(rows: NewFrame[]): Promise<void>;
  getFrame(id: string): Promise<FrameRow | null>;
  listFrames(inspectionId: string): Promise<FrameRow[]>;
  deleteFrames(ids: string[]): Promise<void>;
  /**
   * Registers one issue-photo row IF the person is within both limits, atomically (count and insert in one database
   * transaction, so parallel requests cannot all pass). Photos that were never attached and whose URL has expired
   * (created before `freshSince`) no longer count. Returns which limit refused, or 'OK' when the row was inserted.
   */
  claimIssuePhoto(
    row: NewFrame,
    limits: { freshSince: string; dayStart: string; maxUnattached: number; maxPerDay: number },
  ): Promise<'OK' | 'UNATTACHED' | 'DAY'>;
  /** Marks an unattached issue photo as attached. False when it was already attached. */
  attachFrame(id: string): Promise<boolean>;

  getFinding(id: string): Promise<FindingRow | null>;
  listFindings(tenancyId: string): Promise<FindingRow[]>;
  /** Updates ONLY if the tenancy's report has not been issued, in one statement. Null when it was issued or the finding is gone. */
  updateFinding(id: string, patch: Partial<Pick<FindingRow, 'status' | 'price_item_id' | 'price_label' | 'amount_minor'>>): Promise<FindingRow | null>;
  /** Sets the dispute on a CONFIRMED, not-yet-disputed finding. Null when it was already disputed. */
  disputeFinding(id: string, reason: string, at: string): Promise<FindingRow | null>;

  getPriceItem(id: string): Promise<PriceItemRow | null>;
  listPriceItems(ownerId: string): Promise<PriceItemRow[]>;
  getContact(id: string): Promise<ContactRow | null>;

  insertIssue(row: NewIssue): Promise<IssueRow>;
  getIssue(id: string): Promise<IssueRow | null>;
  listIssues(filter: IssueFilter): Promise<IssueRow[]>;
  /** Updates only when the current status still equals `fromStatus`, so two writers cannot both win. */
  updateIssueStatus(id: string, fromStatus: IssueStatus, to: IssueStatus, flags: { read_by_landlord: boolean; read_by_tenant: boolean }): Promise<IssueRow | null>;
  setIssueRead(id: string, flags: Partial<{ read_by_landlord: boolean; read_by_tenant: boolean }>): Promise<void>;
  setIssueTriage(id: string, triage: TriageResult): Promise<void>;
  insertEvent(row: NewIssueEvent): Promise<IssueEventRow>;
  listEvents(issueIds: string[]): Promise<IssueEventRow[]>;

  createInvite(input: { tenancyId: string; tokenHash: string; createdBy: string; expiresAt: string }): Promise<InviteRow>;
  /** Marks the invite used by this person if it exists, is unexpired and unused. Null otherwise (all three look alike). */
  claimInvite(tokenHash: string, userId: string, now: string): Promise<InviteRow | null>;
  /** Undoes a claim when the next step failed. */
  releaseInvite(inviteId: string): Promise<void>;

  /**
   * One model call for this user today, atomically: false when the user's cap OR the global cap for the day is
   * reached (a cap of 0 means never), and then nothing is counted.
   */
  claimBedrockCall(userId: string, cap: number, globalCap: number): Promise<boolean>;
}

export interface PresignedPut {
  url: string;
  expiresAt: string;
  /** Headers the client must send with the PUT. */
  headers: Record<string, string>;
}

export interface ObjectStorage {
  presignPut(input: { key: string; contentType: string; contentLength: number; expiresInSeconds: number }): Promise<PresignedPut>;
  presignGet(input: { key: string; expiresInSeconds: number }): Promise<{ url: string; expiresAt: string }>;
  /** Size in bytes, or null when the object is not there. */
  head(key: string): Promise<{ size: number } | null>;
  remove(key: string): Promise<void>;
  /** Every key that starts with `prefix`, all pages. */
  list(prefix: string): Promise<string[]>;
}

/** What the triage model is asked, and nothing else: never an id, an email or a phone. */
export interface TriagePrompt {
  title: string;
  description: string;
  room: string;
  country: Country;
}

/** Sends one prompt to a model and returns its raw text. The real one wraps Bedrock; tests pass a stub. */
export type ModelCall = (input: { system: string; prompt: string; signal: AbortSignal }) => Promise<string>;

export interface Deps {
  config: import('./config').Config;
  authenticate: Authenticator;
  store: Store;
  /** Null when no bucket is configured: upload routes then answer 503-style CONFLICT. */
  storage: ObjectStorage | null;
  /**
   * Creates the model caller. Called at most once per process and ONLY when TRIAGE_MODE is bedrock, so
   * rules mode never constructs a Bedrock client.
   */
  createModelCall: () => ModelCall;
  now: () => Date;
  randomUuid: () => string;
  randomToken: () => string;
}

export type { IssueCategory, Trade, TriageResult };
