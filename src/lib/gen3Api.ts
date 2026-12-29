// The real backend adapter: implements the `Api` interface against Amplify Gen 3.
//
// NOT wired in. src/lib/api.ts still exports the mock as `api`. The switch-over (docs/backend.md, "Switch-over
// plan") is one line there: `export const api = import.meta.env.VITE_BACKEND === 'gen3' ? gen3Api : mockApi`,
// plus taking `subscribe` from here when that flag is on.
//
// TODO(gen3): this file is excluded from the SPA typecheck and build (tsconfig.app.json "exclude") because
// two other developers are still changing the Api it implements. Check it with `npm run typecheck:gen3`.
//
// How it talks to the backend:
//   - Data API under RLS, with the signed-in user's JWT (publishable key only in the browser):
//       reads of the caller's own tenancies, price items, contacts, support tickets; writes of contacts and
//       support tickets. RLS lets a landlord touch only their own rows and a tenant none of them.
//   - /api (the Hono server on the same origin): everything that crosses roles or needs a trusted check:
//       tenancy and invite creation, invite accept, inspections and uploads, findings, the report, issues
//       (tenants have no read access to the issues tables), messages, home contacts.
//   - S3: images go straight from the browser by a presigned PUT from /api/uploads/presign.
//
// The browser session lives in a cookie on the app's own host (`sessionStore: 'cookie'`), which is what lets
// /api verify the caller with createServerAuth. The `actor` argument of every Api method is only a UI hint:
// the server derives the caller from the session and never trusts a user id sent by the browser.
import { createClient } from '@aws-amplifygen3/backend-client-js';
import type { Actor } from '../domain/actor';
import type { Role } from '../domain/roles';
import {
  MAX_SUBJECT, MAX_SUPPORT_MESSAGE, MIN_SUBJECT, normalizePhone,
  type Api, type Contact, type UploadUrl, type ContactInput, type Country, type HomeContacts, type Inspection, type Issue,
  type NewIssueInput, type NewTenancyInput, type PriceItem, type SupportTicket, type Tenancy,
} from './api';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from './errors';
import { TRADES, type Trade } from './triage';

// ---------------------------------------------------------------------------------------------
// Client

const env = import.meta.env as Record<string, string | undefined>;
// `local run` and every deployment set AMPLIFY_BACKEND_URL / AMPLIFY_BACKEND_PUBLISHABLE_KEY for the build;
// vite.config.ts must expose them (docs/backend.md, "Switch-over plan", step 2). Both are safe in browser code.
/** Same limit as the server (server/uploads.ts). */
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const BACKEND_URL = env.VITE_AMPLIFY_BACKEND_URL ?? env.AMPLIFY_BACKEND_URL ?? '';
const PUBLISHABLE_KEY = env.VITE_AMPLIFY_BACKEND_PUBLISHABLE_KEY ?? env.AMPLIFY_BACKEND_PUBLISHABLE_KEY ?? '';

type Backend = ReturnType<typeof createClient>;
let client: Backend | undefined;

/** One client for the page, created on first use. Call it only from browser code, never while rendering on a server. */
export function backend(): Backend {
  if (!client) {
    if (!BACKEND_URL || !PUBLISHABLE_KEY) throw new Error('The backend URL and publishable key are not configured.');
    // sessionStore 'cookie': keep the session where the /api server can read it.
    client = createClient(BACKEND_URL, PUBLISHABLE_KEY, { auth: { sessionStore: 'cookie' } });
  }
  return client;
}

// ---------------------------------------------------------------------------------------------
// Errors: the server's codes and Postgres/PostgREST codes onto the Api's typed errors.

function raise(code: string | undefined, message: string | undefined): never {
  switch (code) {
    case 'NOT_FOUND':
      throw new NotFoundError(message);
    case 'FORBIDDEN':
    case 'NO_PROFILE':
      throw new ForbiddenError(message);
    case 'UNAUTHORIZED':
      throw new ForbiddenError('Please sign in again.');
    case 'CONFLICT':
    case 'RATE_LIMITED':
      throw new ConflictError(message);
    case 'VALIDATION':
      throw new ValidationError(message);
    default:
      throw new Error(message ?? 'Something went wrong. Try again.');
  }
}

interface DataError { code?: string; message?: string }

/** Data API errors: an id that is not a uuid, or a row RLS hid, means "not found"; a refused write means conflict. */
function raiseData(error: DataError): never {
  if (error.code === '22P02') throw new NotFoundError();
  if (error.code === 'WRITE_CONFLICT' || error.code === '42501') throw new ForbiddenError();
  if (error.code === '23514' || error.code === '23505') throw new ConflictError(error.message);
  throw new Error(error.message ?? 'Something went wrong. Try again.');
}

async function http<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      credentials: 'same-origin',
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error("Can't reach the server. Check your connection and try again.");
  }
  const payload = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string } } | T | null;
  if (!res.ok) {
    const err = (payload as { error?: { code?: string; message?: string } } | null)?.error;
    raise(err?.code, err?.message);
  }
  if (method === 'POST') notify();
  return payload as T;
}

// ---------------------------------------------------------------------------------------------
// Polling. Gen 3 has no realtime, so screens refetch on a timer. `subscribe` has the same shape as the mock's
// `subscribe`, so `useLive` works unchanged: it refetches whenever a subscriber is called.

const POLL_MS = 5000;
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined;

function notify(): void {
  for (const cb of [...listeners]) cb();
}

const visible = () => typeof document === 'undefined' || document.visibilityState === 'visible';
const onWake = () => {
  if (visible()) notify();
};

/** Calls `cb` every 5 s while the page is visible, when it becomes visible or focused, and after any change made here. */
export function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  if (listeners.size === 1) {
    timer = setInterval(onWake, POLL_MS);
    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('focus', onWake);
  }
  return () => {
    listeners.delete(cb);
    if (listeners.size === 0) {
      if (timer !== undefined) clearInterval(timer);
      timer = undefined;
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('focus', onWake);
    }
  };
}

export const subscribeIssues = subscribe;
/** Data is on the server, so there is no browser-storage failure mode to report. */
export const storageStatus = (): 'saved' | 'memory-only' => 'saved';

// ---------------------------------------------------------------------------------------------
// Sign-in (beyond the Api: the mock has no real accounts)

export interface SignUpInput {
  email: string;
  password: string;
  name: string;
  role: Role;
  country: Country;
  /** E.164, optional. A landlord's phone is shown to their tenants. */
  phone?: string;
}

function toActor(userId: string, role: Role): Actor {
  return { userId, role };
}

async function currentUserId(): Promise<string | null> {
  const { data } = await backend().auth.getSession();
  return data.session?.user.id ?? null;
}

/** The signed-in person as an Actor (role from their profile), or null when signed out or not set up yet. */
export async function getActor(): Promise<Actor | null> {
  const id = await currentUserId();
  if (!id) return null;
  const { data, error } = await backend().from('profiles').select('role').eq('user_id', id).maybeSingle();
  if (error || !data) return null;
  return toActor(id, (data as { role: Role }).role);
}

/** Signed in, but no profile row yet (sign-up was cut short). The UI sends this person to the "complete your profile" form. */
export class ProfileRequiredError extends Error {
  readonly code = 'PROFILE_REQUIRED';
  constructor() {
    super('Finish setting up your profile to continue.');
    this.name = 'ProfileRequiredError';
  }
}

export interface ProfileInput {
  name: string;
  role: Role;
  country: Country;
  phone?: string;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const hasControlChars = (s: string) => [...s].some((ch) => {
  const c = ch.charCodeAt(0);
  return c < 0x20 || c === 0x7f;
});

/** Everything a profile needs, checked in the browser BEFORE any account is created. The database checks it again. */
function validateProfile(input: ProfileInput): { name: string; phone: string | null } {
  const name = input.name.trim();
  if (name.length < 1 || name.length > 80 || hasControlChars(name)) throw new ValidationError('Enter your name (up to 80 characters).');
  if (input.role !== 'landlord' && input.role !== 'tenant') throw new ValidationError('Choose landlord or tenant.');
  if (input.country !== 'IN' && input.country !== 'US') throw new ValidationError('Choose India or the United States.');
  const phone = input.phone ? normalizePhone(input.phone, input.country) : null;
  if (input.phone && !phone) throw new ValidationError('Enter a valid phone number for your country.');
  return { name, phone };
}

async function insertProfile(id: string, input: ProfileInput, v: { name: string; phone: string | null }): Promise<Actor> {
  const { error } = await backend()
    .from('profiles')
    .insert({ user_id: id, role: input.role, display_name: v.name, country: input.country, phone: v.phone });
  if (error) raiseData(error);
  notify();
  return toActor(id, input.role);
}

export const gen3Auth = {
  /**
   * Creates the account, then the profile row that fixes the role (it can never be changed afterwards).
   * The WHOLE input is validated first, so a bad phone or name never leaves an account without a profile.
   * If the profile step still fails (network), the person is signed in without a profile: the UI offers
   * `completeProfile` instead of asking them to sign up again.
   */
  async signUp(input: SignUpInput): Promise<Actor> {
    if (!EMAIL.test(input.email.trim())) throw new ValidationError('Enter a valid email address.');
    if (input.password.length < 10) throw new ValidationError('Use a password of at least 10 characters.');
    const v = validateProfile(input);
    const up = await backend().auth.signUp.email({ email: input.email.trim(), password: input.password, name: v.name });
    if (up.error) throw new ValidationError(up.error.message);
    const id = up.data?.user?.id ?? (await currentUserId());
    if (!id) throw new ConflictError('Check your email to confirm your address, then sign in.');
    return insertProfile(id, input, v);
  },

  /** Signed in with no profile yet: creates it. Same validation as sign-up. */
  async completeProfile(input: ProfileInput): Promise<Actor> {
    const id = await currentUserId();
    if (!id) throw new ForbiddenError('Please sign in again.');
    return insertProfile(id, input, validateProfile(input));
  },

  /** True when someone is signed in but has no profile row: show the "complete your profile" form. */
  async needsProfile(): Promise<boolean> {
    const id = await currentUserId();
    if (!id) return false;
    const { data } = await backend().from('profiles').select('user_id').eq('user_id', id).maybeSingle();
    return !data;
  },

  async signIn(email: string, password: string): Promise<Actor> {
    const r = await backend().auth.signIn.email({ email, password });
    if (r.error) throw new ValidationError('That email and password do not match.');
    const actor = await getActor();
    if (!actor) throw new ProfileRequiredError();
    notify();
    return actor;
  },

  async signOut(): Promise<void> {
    await backend().auth.signOut();
    notify();
  },

  /** Tenant: join a tenancy with the token from the invite link. The server checks it; nothing is decided here. */
  acceptInvite: (token: string) => http<Tenancy>('POST', '/invites/accept', { token }),
};

// ---------------------------------------------------------------------------------------------
// Mapping

interface InspectionRowJson { id: string; kind: Inspection['kind']; captured_at: string | null; frame_count: number; rooms: string[] }
interface TenancyRowJson {
  id: string; address: string; unit: string; tenant_name: string | null; tenant_email: string; deposit_minor: number;
  currency: Tenancy['currency']; country: Country; state: string | null; status: Tenancy['status']; created_at: string;
  inspections?: InspectionRowJson[];
}

const mapInspection = (i: InspectionRowJson): Inspection => ({
  id: i.id, kind: i.kind, capturedAt: i.captured_at, frameCount: i.frame_count, rooms: [...i.rooms],
});

const mapTenancy = (t: TenancyRowJson): Tenancy => ({
  id: t.id, address: t.address, unit: t.unit, tenantName: t.tenant_name ?? t.tenant_email, depositCents: Number(t.deposit_minor),
  currency: t.currency, country: t.country, state: t.state, status: t.status,
  inspections: (t.inspections ?? []).map(mapInspection),
});

const TENANCY_SELECT = '*, inspections(id, kind, captured_at, frame_count, rooms)';

interface ContactRowJson { id: string; name: string; trade: Trade; phone: string; country: Country }
const mapContact = (c: ContactRowJson): Contact => ({ id: c.id, name: c.name, trade: c.trade, phone: c.phone, country: c.country });

function requireLandlord(actor: Actor): void {
  if (actor.role !== 'landlord') throw new ForbiddenError('Only the landlord can do that.');
}

async function myCountry(): Promise<Country> {
  const id = await currentUserId();
  if (!id) return 'IN';
  const { data } = await backend().from('profiles').select('country').eq('user_id', id).maybeSingle();
  return ((data as { country?: Country } | null)?.country ?? 'IN') as Country;
}

const DATA_URL = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/i;

/** A downscaled photo as a data URL becomes a Blob that can be PUT to S3. */
function blobFromDataUrl(dataUrl: string): Blob {
  const m = DATA_URL.exec(dataUrl);
  if (!m) throw new ValidationError('That photo could not be used. Try another one.');
  const bin = atob(m[2]!);
  const bytes = new Uint8Array(bin.length);
  for (let n = 0; n < bin.length; n++) bytes[n] = bin.charCodeAt(n);
  return new Blob([bytes], { type: m[1]!.toLowerCase() });
}

/** What a frame upload needs: the URL and the exact headers it was signed with. Extends the Api's UploadUrl. */
export interface SignedUploadUrl extends UploadUrl {
  headers: Record<string, string>;
}

/**
 * PUTs a file to a presigned URL with EXACTLY the headers the server signed (Content-Type, Content-Length,
 * If-None-Match). Any other set makes S3 refuse the request. Browsers ignore a Content-Length set from script and
 * send the real one, which must equal the signed one.
 */
export function putToSignedUrl(upload: { url: string; headers: Record<string, string> }, body: Blob): Promise<Response> {
  return fetch(upload.url, { method: 'PUT', headers: upload.headers, body });
}

interface PresignedUpload { id: string; key: string; url: string; expiresAt: string; headers: Record<string, string> }

// ---------------------------------------------------------------------------------------------
// The adapter

export const gen3Api: Api = {
  listTenancies: async () => {
    const { data, error } = await backend().from('tenancies').select(TENANCY_SELECT).order('created_at', { ascending: true });
    if (error) raiseData(error);
    return ((data ?? []) as unknown as TenancyRowJson[]).map(mapTenancy);
  },

  getTenancy: async (_actor, tenancyId) => {
    const { data, error } = await backend().from('tenancies').select(TENANCY_SELECT).eq('id', tenancyId).maybeSingle();
    if (error) raiseData(error);
    if (!data) throw new NotFoundError();
    return mapTenancy(data as unknown as TenancyRowJson);
  },

  listFindings: (_actor, tenancyId) => http('GET', `/tenancies/${enc(tenancyId)}/findings`),
  getReport: (_actor, tenancyId) => http('GET', `/tenancies/${enc(tenancyId)}/report`),

  listPriceItems: async (actor) => {
    requireLandlord(actor);
    const { data, error } = await backend().from('price_items').select('id, label, unit_minor, currency').order('created_at');
    if (error) raiseData(error);
    return ((data ?? []) as unknown as { id: string; label: string; unit_minor: number; currency: PriceItem['currency'] }[]).map((p) => ({
      id: p.id, label: p.label, unitCents: Number(p.unit_minor), currency: p.currency,
    }));
  },

  confirmFinding: (_actor, findingId) => http('POST', `/findings/${enc(findingId)}/confirm`, {}),
  rejectFinding: (_actor, findingId) => http('POST', `/findings/${enc(findingId)}/reject`, {}),
  setFindingPriceItem: (_actor, findingId, priceItemId) => http('POST', `/findings/${enc(findingId)}/price-item`, { priceItemId }),
  issueReport: (_actor, tenancyId) => http('POST', `/tenancies/${enc(tenancyId)}/report/issue`, {}),
  disputeFinding: (_actor, findingId, reason) => http('POST', `/findings/${enc(findingId)}/dispute`, { reason }),

  createInspection: (_actor, tenancyId, kind) => http('POST', `/tenancies/${enc(tenancyId)}/inspections`, { kind }),

  // `size` is the exact byte length of every frame about to be uploaded: the server signs it as Content-Length and
  // S3 refuses a PUT of any other length. It is optional only to match the Api interface; callers that know the
  // encoded size should pass it. The default is the 5 MiB maximum, which a real frame will not match exactly:
  // see docs/backend.md (open decision: presigned POST, or request URLs after encoding).
  requestUploadUrls: async (_actor, inspectionId, count, size: number = MAX_UPLOAD_BYTES) => {
    const urls = await http<PresignedUpload[]>('POST', '/uploads/presign', { purpose: 'FRAME', inspectionId, count, size });
    // `headers` are part of the signature (Content-Type, Content-Length, If-None-Match): the PUT must send exactly
    // these, which is what `putToSignedUrl` does. Without If-None-Match S3 refuses the upload.
    return urls.map(({ key, url, expiresAt, headers }): SignedUploadUrl => ({ key, url, expiresAt, headers }));
  },

  // `allowPartial` is the only way to seal with fewer frames than were requested: without it, a frame that has not
  // finished uploading is a 409 ("wait and try again, or seal with only the N that finished"), and the caller
  // chooses by calling again with `allowPartial: true`.
  sealInspection: (_actor, inspectionId, input: { rooms: string[]; allowPartial?: boolean }) =>
    http('POST', `/inspections/${enc(inspectionId)}/seal`, { rooms: input.rooms, allowPartial: input.allowPartial === true }),

  createTenancy: (_actor, input: NewTenancyInput) =>
    http('POST', '/tenancies', {
      address: input.address, unit: input.unit, tenantEmail: input.tenantEmail, depositCents: input.depositCents,
      country: input.country, state: input.state ?? null, currency: input.currency,
    }),

  createInvite: (_actor, tenancyId) => http('POST', `/tenancies/${enc(tenancyId)}/invites`, {}),

  createIssue: async (actor, tenancyId, input: NewIssueInput) => {
    let photoId: string | null = null;
    if (input.photo) {
      const blob = blobFromDataUrl(input.photo);
      const [put] = await http<PresignedUpload[]>('POST', '/uploads/presign', {
        purpose: 'ISSUE_PHOTO', tenancyId, contentType: blob.type, size: blob.size,
      });
      if (!put) throw new Error('Could not start the photo upload.');
      // Straight to S3. The browser sets Content-Length from the Blob, which must match the signed size.
      const up = await putToSignedUrl(put, blob);
      if (!up.ok) throw new ValidationError('That photo could not be uploaded. Try another one.');
      photoId = put.id;
    }
    void actor;
    return http<Issue>('POST', `/tenancies/${enc(tenancyId)}/issues`, {
      room: input.room, title: input.title, description: input.description, photoId,
    });
  },

  listIssues: (_actor, tenancyId) => http('GET', tenancyId === undefined ? '/issues' : `/issues?tenancyId=${enc(tenancyId)}`),
  getIssue: (_actor, issueId) => http('GET', `/issues/${enc(issueId)}`),

  updateIssueStatus: (_actor, issueId, status, opts) =>
    http('POST', `/issues/${enc(issueId)}/status`, { status, contactId: opts?.contactId, note: opts?.note }),

  addIssueMessage: (_actor, issueId, text) => http('POST', `/issues/${enc(issueId)}/messages`, { text }),
  markIssueRead: (_actor, issueId) => http('POST', `/issues/${enc(issueId)}/read`, {}),
  unreadIssueCount: async () => (await http<{ count: number }>('GET', '/issues/unread-count')).count,

  listContacts: async (actor) => {
    requireLandlord(actor);
    const { data, error } = await backend().from('contacts').select('id, name, trade, phone, country').order('created_at');
    if (error) raiseData(error);
    return ((data ?? []) as unknown as ContactRowJson[]).map(mapContact);
  },

  saveContact: async (actor, input: ContactInput) => {
    requireLandlord(actor);
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    if (!name || name.length > 60) throw new ValidationError('Enter a name (up to 60 characters).');
    if (!TRADES.includes(input.trade)) throw new ValidationError('Choose what this person does.');
    const country: Country = input.country ?? (await myCountry());
    const phone = normalizePhone(input.phone, country);
    if (!phone) {
      throw new ValidationError(
        country === 'US'
          ? 'Enter a US phone number: 10 digits, with an area code that does not start with 0 or 1.'
          : 'Enter an Indian mobile number (10 digits starting 6 to 9) or a landline with its STD code.',
      );
    }
    const row = { name, trade: input.trade, country, phone };
    if (input.id !== undefined) {
      const { data, error } = await backend().from('contacts').update(row).eq('id', input.id).select('id, name, trade, phone, country');
      if (error) raiseData(error);
      const updated = (data as unknown as ContactRowJson[] | null)?.[0];
      if (!updated) throw new NotFoundError();
      notify();
      return mapContact(updated);
    }
    const { data, error } = await backend().from('contacts').insert(row).select('id, name, trade, phone, country').single();
    if (error) raiseData(error);
    notify();
    return mapContact(data as unknown as ContactRowJson);
  },

  deleteContact: async (actor, contactId) => {
    requireLandlord(actor);
    const { data, error } = await backend().from('contacts').delete().eq('id', contactId).select('id');
    if (error) raiseData(error);
    if (!data || data.length === 0) throw new NotFoundError();
    notify();
  },

  getHomeContacts: (_actor, tenancyId) => http<HomeContacts>('GET', `/tenancies/${enc(tenancyId)}/home-contacts`),

  createSupportTicket: async (actor, input) => {
    const subject = typeof input?.subject === 'string' ? input.subject.trim() : '';
    const message = typeof input?.message === 'string' ? input.message.trim() : '';
    if (subject.length < MIN_SUBJECT || subject.length > MAX_SUBJECT) {
      throw new ValidationError(`Give the subject ${MIN_SUBJECT} to ${MAX_SUBJECT} characters.`);
    }
    if (!message || message.length > MAX_SUPPORT_MESSAGE) {
      throw new ValidationError(`Write a message of up to ${MAX_SUPPORT_MESSAGE} characters.`);
    }
    const { data, error } = await backend()
      .from('support_tickets')
      .insert({ role: actor.role, subject, message })
      .select('id, subject, message, status, created_at, role')
      .single();
    if (error) raiseData(error);
    notify();
    return mapTicket(data as unknown as TicketRowJson);
  },

  listSupportTickets: async () => {
    const { data, error } = await backend()
      .from('support_tickets')
      .select('id, subject, message, status, created_at, role')
      .order('created_at', { ascending: false });
    if (error) raiseData(error);
    return ((data ?? []) as unknown as TicketRowJson[]).map(mapTicket);
  },
};

interface TicketRowJson { id: string; subject: string; message: string; status: SupportTicket['status']; created_at: string; role: Role }
const mapTicket = (t: TicketRowJson): SupportTicket => ({
  id: t.id, subject: t.subject, message: t.message, status: t.status, createdAt: t.created_at, role: t.role,
});

const enc = encodeURIComponent;
