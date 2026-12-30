// Backend seam. Everything the UI needs from data goes through the `Api` interface, and every
// method takes the calling `Actor` first. The mock below keeps state in memory and enforces the
// rules of docs/spec.md section 6.5 itself, so it is the contract the real backend must meet:
//
//   - A caller who is not the landlord or tenant of a tenancy gets NotFoundError (no existence leak).
//   - A member calling a command their role may not use gets ForbiddenError.
//   - A valid caller in the wrong state gets ConflictError; bad input gets ValidationError.
//
// Swap `api` for a real client later; screens only depend on this file's types and errors.
import type { Actor } from '../domain/actor';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from './errors';
import { onStorageChange, readStored, removeStored, writeStored } from './persist';
import {
  CURRENCY_FOR_COUNTRY, EMERGENCY_NUMBERS, US_STATE_CODES, isCountry,
  type Country, type EmergencyNumber,
} from './region';
import { TRADES, triage, triageText, type Assessment, type Trade, type TriageResult } from './triage';

export { ConflictError, ForbiddenError, NotFoundError, ValidationError } from './errors';
export type { Assessment, IssueCategory, Quote, Severity, Trade, TriageResult, Urgency } from './triage';

export type InspectionKind = 'MOVE_IN' | 'MOVE_OUT';
export type FindingStatus = 'PENDING' | 'CONFIRMED' | 'REJECTED';
export type Verdict = 'DAMAGE' | 'NORMAL_WEAR' | 'NOT_COMPARABLE';
export type Scene = 'wall' | 'floor' | 'counter' | 'window';
export type Currency = 'INR' | 'USD';
export type { Country, EmergencyNumber } from './region';

export interface Inspection {
  id: string;
  kind: InspectionKind;
  /** Null until the inspection is sealed. */
  capturedAt: string | null;
  frameCount: number;
  rooms: string[];
}

export interface Tenancy {
  id: string;
  address: string;
  unit: string;
  tenantName: string;
  /** Minor units (paise for INR, cents for USD). */
  depositCents: number;
  currency: Currency;
  /** Market of the property. Currency follows it: IN is INR, US is USD. */
  country: Country;
  /** Two-letter US state code (50 states and DC); null for India. */
  state: string | null;
  status: 'ACTIVE' | 'MOVE_OUT_REVIEW' | 'REPORT_ISSUED';
  inspections: Inspection[];
}

export interface PriceItem {
  id: string;
  label: string;
  unitCents: number;
  currency: Currency;
}

/** A finding as the landlord sees it while reviewing. Never sent to a tenant. */
export interface Finding {
  id: string;
  tenancyId: string;
  room: string;
  feature: string;
  verdict: Verdict;
  reason: string;
  confidence: number;
  status: FindingStatus;
  priceItemId: string | null;
  /** Always the amount of the chosen price item; the AI never supplies a number. */
  amountCents: number;
  moveInAt: string;
  moveOutAt: string;
  scene: Scene;
  disputed: boolean;
}

export interface AiSuggestion {
  verdict: Verdict;
  reason: string;
  confidence: number;
}

/** A confirmed deduction. Dispute state is a field on it, never a different kind of item. */
export interface ReportItem {
  id: string;
  status: 'CONFIRMED';
  room: string;
  feature: string;
  scene: Scene;
  moveInAt: string;
  moveOutAt: string;
  /** Copied from the price list at confirmation. */
  priceLabel: string;
  amountCents: number;
  disputed: boolean;
  disputeReason: string | null;
  /** Only present once the item is disputed: the AI's original suggestion, for the tenant to expand. */
  aiOriginal: AiSuggestion | null;
}

export interface ReportData {
  tenancyId: string;
  issuedAt: string;
  depositCents: number;
  currency: Currency;
  items: ReportItem[];
}

/** Largest frame accepted, the same limit as the server (server/uploads.ts). */
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

export type FrameContentType = 'image/jpeg' | 'image/png' | 'image/webp';

export interface UploadUrl {
  /** Names the frame when sealing. */
  id: string;
  key: string;
  url: string;
  expiresAt: string;
  /**
   * Present only when there is really something to upload: the PUT must send exactly these. The mock leaves it
   * out, and its `url` is a placeholder that must never be requested.
   */
  headers?: Record<string, string>;
}

export interface SealInput {
  rooms: string[];
  /** The exact frames to seal, by the ids from `requestUploadUrls`. Frames not listed are dropped. */
  frames?: { id: string; room: string }[];
}

export interface NewTenancyInput {
  address: string;
  /** Optional flat or unit label, for example "Flat 4B". */
  unit?: string;
  tenantEmail: string;
  /** Minor units; a positive integer. */
  depositCents: number;
  /** Defaults to IN. */
  country?: Country;
  /** Required for US (two-letter code, 50 states and DC); must be absent or null for India. */
  state?: string | null;
  /** Optional; when given it must match the country (IN is INR, US is USD). */
  currency?: Currency;
}

export type IssueStatus = 'NEW' | 'ACKNOWLEDGED' | 'FIXER_CALLED' | 'RESOLVED';

/** Statuses in the only order they may move. */
export const ISSUE_STATUS_ORDER: readonly IssueStatus[] = ['NEW', 'ACKNOWLEDGED', 'FIXER_CALLED', 'RESOLVED'];

/** One entry in an issue's timeline, oldest first. Nothing from the landlord's assessment or a fixer's phone ever goes in here. */
export type IssueEvent = {
  id: string;
  at: string;
  by: 'landlord' | 'tenant';
  byName: string;
} & (
  | { kind: 'REPORTED' }
  | { kind: 'STATUS'; status: IssueStatus; note: string | null; fixer: { name: string; trade: Trade } | null }
  | { kind: 'MESSAGE'; text: string }
);

export interface Issue {
  id: string;
  tenancyId: string;
  room: string;
  title: string;
  description: string;
  /** A downscaled JPEG data URL, or null when the tenant added no photo. */
  photo: string | null;
  createdAt: string;
  status: IssueStatus;
  reporterId: string;
  /** `assessment` (cause, fix, estimate) is for the landlord only: it is null in what a tenant receives. */
  triage: Omit<TriageResult, 'assessment'> & { assessment: Assessment | null };
  readByLandlord: boolean;
  /** True when the tenant has seen the latest landlord update on this issue. */
  readByTenant: boolean;
  /** Reported, status changes and messages, oldest first. */
  events: IssueEvent[];
}

export interface NewIssueInput {
  room: string;
  title: string;
  description: string;
  photo: string | null;
}

/** A tradesperson the landlord keeps on file. `phone` is stored as E.164: +91 and ten digits, or +1 and ten digits. */
export interface Contact {
  id: string;
  name: string;
  trade: Trade;
  phone: string;
  country: Country;
}

export interface ContactInput {
  /** Present to edit an existing contact; absent to add one. */
  id?: string;
  name: string;
  trade: Trade;
  phone: string;
  /** Defaults to the contact's saved country when editing, else the landlord's (that of their first tenancy, else IN). */
  country?: Country;
}

export interface SupportTicket {
  id: string;
  subject: string;
  message: string;
  status: 'OPEN' | 'ANSWERED';
  createdAt: string;
  role: 'landlord' | 'tenant';
}

export interface HomeContacts {
  landlord: { name: string; phone: string | null };
  country: Country;
  emergency: EmergencyNumber[];
}

export const MIN_SUBJECT = 3;
export const MAX_SUBJECT = 120;
export const MAX_SUPPORT_MESSAGE = 2000;

export const MAX_TITLE = 120;
export const MAX_DESCRIPTION = 2000;
export const MAX_ROOM = 60;
export const MAX_NOTE = 500;
export const MAX_MESSAGE = 1000;
const MAX_PHOTO_CHARS = 4_000_000;

/**
 * Indian numbers only: a mobile (10 digits starting 6-9, with or without +91, 91 or 0) or a landline
 * written with its STD code (0 or +91 first, then a 10-digit number starting 1-5, such as
 * 080 2345 6789 or 011-2345-6789). Returns "+91" and ten digits, or null when it is not valid.
 */
export function normalizeIndianPhone(input: string): string | null {
  if (typeof input !== 'string') return null;
  const text = input.trim();
  if (!/^\+?[\d\s\-().]+$/.test(text) || text.length > 24) return null;
  const digits = text.replace(/\D/g, '');
  let national: string;
  let trunk = false;
  if (text.startsWith('+')) {
    if (!digits.startsWith('91')) return null;
    national = digits.slice(2);
    trunk = true;
    if (national.startsWith('0')) national = national.slice(1);
  } else if (digits.startsWith('0091')) {
    national = digits.slice(4);
    trunk = true;
  } else if (digits.startsWith('0')) {
    national = digits.slice(1);
    trunk = true;
  } else if (digits.length === 12 && digits.startsWith('91')) {
    national = digits.slice(2);
    trunk = true;
  } else {
    national = digits;
  }
  if (!/^\d{10}$/.test(national)) return null;
  if (/^[6-9]/.test(national)) return `+91${national}`;
  if (/^[1-5]/.test(national) && trunk) return `+91${national}`;
  return null;
}

/**
 * US and Canada-style (NANP) numbers: optional +1 or 1, then ten digits; the area code and the exchange
 * must not start with 0 or 1. Returns "+1" and ten digits, or null.
 */
function normalizeUsPhone(input: string): string | null {
  if (typeof input !== 'string') return null;
  const text = input.trim();
  if (!/^\+?[\d\s\-().]+$/.test(text) || text.length > 24) return null;
  let digits = text.replace(/\D/g, '');
  if (text.startsWith('+')) {
    if (!digits.startsWith('1')) return null;
    digits = digits.slice(1);
  } else if (digits.length === 11 && digits.startsWith('1')) {
    digits = digits.slice(1);
  }
  return /^[2-9]\d{2}[2-9]\d{6}$/.test(digits) ? `+1${digits}` : null;
}

/** Validates a phone for the given country and returns it as E.164, or null when it is not valid. */
export function normalizePhone(input: string, country: Country): string | null {
  return country === 'US' ? normalizeUsPhone(input) : normalizeIndianPhone(input);
}

/** "+919845001234" as "+91 98450 01234"; "+15125550134" as "+1 (512) 555-0134". Anything else is returned as is. */
export function formatPhone(phone: string): string {
  const m = /^\+91(\d{5})(\d{5})$/.exec(phone);
  if (m) return `+91 ${m[1]} ${m[2]}`;
  const us = /^\+1([2-9]\d{2})([2-9]\d{2})(\d{4})$/.exec(phone);
  return us ? `+1 (${us[1]}) ${us[2]}-${us[3]}` : phone;
}

export const MAX_DEPOSIT_MINOR = 100_000_000_00; // 10 crore rupees, a sanity cap
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface Api {
  listTenancies(actor: Actor): Promise<Tenancy[]>;
  getTenancy(actor: Actor, tenancyId: string): Promise<Tenancy>;
  /** Landlord only. */
  listFindings(actor: Actor, tenancyId: string): Promise<Finding[]>;
  /** Null when no report has been issued yet. Confirmed items only, for both roles. */
  getReport(actor: Actor, tenancyId: string): Promise<ReportData | null>;
  /** Landlord only; returns the caller's own price list. */
  listPriceItems(actor: Actor): Promise<PriceItem[]>;

  /** Landlord only. Needs a price item; the amount is copied from it. */
  confirmFinding(actor: Actor, findingId: string): Promise<Finding>;
  /** Landlord only. */
  rejectFinding(actor: Actor, findingId: string): Promise<Finding>;
  /** Landlord only. The amount comes from the price item, never from free input. */
  setFindingPriceItem(actor: Actor, findingId: string, priceItemId: string | null): Promise<Finding>;
  /** Landlord of the tenancy only. DRAFT to ISSUED; refused while any finding is still pending. */
  issueReport(actor: Actor, tenancyId: string): Promise<Tenancy>;
  /** Tenant only, confirmed items only, once per item. */
  disputeFinding(actor: Actor, findingId: string, reason: string): Promise<ReportItem>;

  /** Landlord or tenant of the tenancy; refused once the report is issued. Returns the open inspection of that kind if one exists. */
  createInspection(actor: Actor, tenancyId: string, kind: InspectionKind): Promise<Inspection>;
  /**
   * The recorder only. One URL per entry of `sizes` (each frame's exact byte length), in the same order. One
   * content type (default image/jpeg) covers the whole call. The mock allows 60 URLs per inspection in total; the
   * real backend allows 120, retries included.
   */
  requestUploadUrls(actor: Actor, inspectionId: string, sizes: number[], contentType?: FrameContentType): Promise<UploadUrl[]>;
  /**
   * The recorder only. Fresh URLs for frames already issued, in the order asked: same id and key, no new frame and
   * nothing taken from the budget. ConflictError for an unknown id or a sealed inspection.
   */
  renewUploadUrls(actor: Actor, inspectionId: string, frameIds: string[]): Promise<UploadUrl[]>;
  /**
   * The recorder only. Fixes the frame count and rooms and makes the inspection read-only.
   * Rooms: 1 to 20 non-empty, unique names. At least one upload URL must have been requested
   * With `frames`, exactly those are sealed (the real backend refuses if one of them is not stored). Without it the
   * mock counts requested URLs and the real backend counts stored objects. Sending the same `frames` (ids and rooms) to
   * an inspection already sealed with them succeeds again; anything else is a ConflictError.
   */
  sealInspection(actor: Actor, inspectionId: string, input: SealInput): Promise<Inspection>;
  /** Landlord only. Creates a tenancy with an open move-in and move-out inspection; the tenant joins by invite. */
  createTenancy(actor: Actor, input: NewTenancyInput): Promise<Tenancy>;
  /** Landlord only. */
  createInvite(actor: Actor, tenancyId: string): Promise<{ url: string; expiresAt: string }>;

  /** Tenant of the tenancy only. Runs auto-triage, then stores the issue as NEW (unread by the landlord) with a REPORTED event. */
  createIssue(actor: Actor, tenancyId: string, input: NewIssueInput): Promise<Issue>;
  /** Landlord: every issue on their tenancies. Tenant: only their own. Newest first. `tenancyId` narrows it. */
  listIssues(actor: Actor, tenancyId?: string): Promise<Issue[]>;
  /** The landlord of the tenancy or the tenant who reported it. */
  getIssue(actor: Actor, issueId: string): Promise<Issue>;
  /**
   * Landlord only. Status only moves forward: NEW, ACKNOWLEDGED, FIXER_CALLED, RESOLVED. Appends a STATUS event
   * and marks the issue unread for the tenant. `contactId` is only valid with FIXER_CALLED and must be one of
   * the landlord's own contacts; the tenant sees that contact's name and trade, never the phone.
   * `note` is trimmed, optional, at most 500 characters.
   */
  updateIssueStatus(actor: Actor, issueId: string, status: IssueStatus, opts?: { contactId?: string; note?: string }): Promise<Issue>;
  /** The landlord of the tenancy or the tenant who reported it: appends a MESSAGE (1 to 1000 characters) and marks the issue unread for the other side. */
  addIssueMessage(actor: Actor, issueId: string, text: string): Promise<Issue>;
  /** Either role, for issues they can see. Clears that role's unread dot (readByLandlord or readByTenant). Safe to repeat. */
  markIssueRead(actor: Actor, issueId: string): Promise<Issue>;
  /** Landlord: issues on their tenancies not yet opened. Tenant: their own issues with an update they have not opened. */
  unreadIssueCount(actor: Actor): Promise<number>;
  /** Landlord only. The landlord's own tradespeople. */
  listContacts(actor: Actor): Promise<Contact[]>;
  /** Landlord only. Adds a contact, or edits one when `id` is given. */
  saveContact(actor: Actor, input: ContactInput): Promise<Contact>;
  /** Landlord only. */
  deleteContact(actor: Actor, contactId: string): Promise<void>;
  /**
   * The landlord or tenant of the tenancy. The landlord's own name and phone (null when none is on file) and the
   * national emergency numbers for the tenancy's country. Never includes the landlord's fixer contacts.
   */
  getHomeContacts(actor: Actor, tenancyId: string): Promise<HomeContacts>;
  /** Either role. Subject 3 to 120 characters, message 1 to 2000. Stored as OPEN. */
  createSupportTicket(actor: Actor, input: { subject: string; message: string }): Promise<SupportTicket>;
  /** Either role: the caller's own tickets, newest first. */
  listSupportTickets(actor: Actor): Promise<SupportTicket[]>;
}

export const MAX_FRAMES = 60;

// ---------------------------------------------------------------------------------------------
// Mock implementation

interface InspectionRec extends Inspection {
  recorderId: string;
  requestedFrames: number;
  /** What was sealed, to recognise a repeat of the same seal. Absent in data stored before it was kept. */
  sealedFrames?: { id: string; room: string }[];
}

interface TenancyRec extends Omit<Tenancy, 'inspections'> {
  landlordId: string;
  tenantId: string;
  issuedAt: string | null;
  inspections: InspectionRec[];
}

interface FindingRec extends Omit<Finding, 'disputed'> {
  /** The AI's suggestion as first produced; never edited. */
  ai: AiSuggestion;
  priceLabel: string | null;
  dispute: { reason: string } | null;
}

interface PriceRec extends PriceItem {
  ownerId: string;
}

interface ContactRec extends Contact {
  ownerId: string;
}

interface TicketRec extends SupportTicket {
  ownerId: string;
}

interface Db {
  tenancies: TenancyRec[];
  findings: FindingRec[];
  prices: PriceRec[];
  /** Stored with the full assessment; tenants get it stripped on the way out. */
  issues: (Omit<Issue, 'triage'> & { triage: TriageResult })[];
  contacts: ContactRec[];
  tickets: TicketRec[];
  nextId: number;
  nextIssueId: number;
  nextContactId: number;
  nextEventId: number;
  nextTicketId: number;
}

const ANANYA = 'u-landlord-ananya';
const VIKRAM = 'u-landlord-vikram';
const MARIA = 'u-landlord-maria';
const LANDLORD_NAMES: Record<string, string> = { [ANANYA]: 'Ananya Rao', [VIKRAM]: 'Vikram Menon', [MARIA]: 'Maria Alvarez' };
/** Demo landlords' own numbers (fictional; the US one is in the reserved 555-01xx range). */
const LANDLORD_PHONES: Record<string, string> = { [ANANYA]: '+919845012345', [VIKRAM]: '+919741012345', [MARIA]: '+15125550134' };
const ALL_ROOMS = ['Living room', 'Kitchen', 'Bedroom', 'Bathroom'];
export const MAX_ROOMS = 20;

// Amounts are paise: 350000 is ₹3,500.00. A deposit of ₹1,50,000 is 15000000.
function seed(): Db {
  const finding = (
    f: Omit<FindingRec, 'ai' | 'priceLabel' | 'dispute'> & { priceLabel?: string | null },
  ): FindingRec => ({
    ...f,
    ai: { verdict: f.verdict, reason: f.reason, confidence: f.confidence },
    priceLabel: f.priceLabel ?? null,
    dispute: null,
  });
  const prices: PriceRec[] = [
    { id: 'p-1', label: 'Repaint wall section', unitCents: 350000, currency: 'INR', ownerId: ANANYA },
    { id: 'p-2', label: 'Carpet / rug cleaning', unitCents: 180000, currency: 'INR', ownerId: ANANYA },
    { id: 'p-3', label: 'Counter surface repair', unitCents: 450000, currency: 'INR', ownerId: ANANYA },
    { id: 'p-4', label: 'Deep cleaning, per room', unitCents: 250000, currency: 'INR', ownerId: ANANYA },
    { id: 'p-5', label: 'Tile replacement, per tile', unitCents: 120000, currency: 'INR', ownerId: ANANYA },
    { id: 'p-6', label: 'Switchboard repair', unitCents: 80000, currency: 'INR', ownerId: ANANYA },
    { id: 'p-9', label: 'Chimney and hob deep clean', unitCents: 220000, currency: 'INR', ownerId: VIKRAM },
    // The US demo landlord's own prices, in dollars (cents). Demo data only.
    { id: 'p-10', label: 'Repaint wall section', unitCents: 15000, currency: 'USD', ownerId: MARIA },
    { id: 'p-11', label: 'Carpet cleaning, per room', unitCents: 12500, currency: 'USD', ownerId: MARIA },
    { id: 'p-12', label: 'Faucet or fixture repair', unitCents: 17500, currency: 'USD', ownerId: MARIA },
    { id: 'p-13', label: 'HVAC service call', unitCents: 14500, currency: 'USD', ownerId: MARIA },
    { id: 'p-14', label: 'Deep cleaning, per room', unitCents: 11000, currency: 'USD', ownerId: MARIA },
  ];
  const contacts: ContactRec[] = [
      { id: 'c-1', ownerId: ANANYA, name: 'Suresh Kulkarni', trade: 'plumber', phone: '+919845001234', country: 'IN' },
      { id: 'c-2', ownerId: ANANYA, name: 'Manjunath Gowda', trade: 'electrician', phone: '+919886002345', country: 'IN' },
      { id: 'c-3', ownerId: ANANYA, name: 'Ibrahim Khan', trade: 'carpenter', phone: '+919880003456', country: 'IN' },
      { id: 'c-4', ownerId: ANANYA, name: 'Lakshmi Pest Care', trade: 'pest control', phone: '+919902004521', country: 'IN' },
      { id: 'c-5', ownerId: VIKRAM, name: 'Ramesh Naik', trade: 'appliance technician', phone: '+919741005678', country: 'IN' },
      { id: 'c-6', ownerId: MARIA, name: 'Lone Star Plumbing', trade: 'plumber', phone: '+15125550142', country: 'US' },
      { id: 'c-7', ownerId: MARIA, name: 'Cool Breeze HVAC', trade: 'appliance technician', phone: '+15125550157', country: 'US' },
      { id: 'c-8', ownerId: MARIA, name: 'Dale Whitaker', trade: 'handyman', phone: '+15125550163', country: 'US' },
  ];
  type Seed = Omit<Issue, 'triage' | 'photo' | 'readByLandlord' | 'readByTenant' | 'events'> & {
    ownerId: string;
    tenantName: string;
    readLandlord: boolean;
    readTenant: boolean;
    /** Everything after the REPORTED event, oldest first. */
    then?: Array<
      | { at: string; by: 'landlord' | 'tenant'; status: IssueStatus; note?: string; fixerId?: string }
      | { at: string; by: 'landlord' | 'tenant'; text: string }
    >;
  };
  const issue = (i: Seed): Db['issues'][number] => {
    const { ownerId, tenantName, readLandlord, readTenant, then = [], ...rest } = i;
    const priceItems = prices.filter((p) => p.ownerId === ownerId);
    const name = (by: 'landlord' | 'tenant') => (by === 'landlord' ? LANDLORD_NAMES[ownerId] ?? 'Landlord' : tenantName);
    const events: IssueEvent[] = [
      { id: `${i.id}-e1`, at: i.createdAt, by: 'tenant', byName: tenantName, kind: 'REPORTED' },
      ...then.map((e, n): IssueEvent => {
        const base = { id: `${i.id}-e${n + 2}`, at: e.at, by: e.by, byName: name(e.by) };
        if ('text' in e) return { ...base, kind: 'MESSAGE', text: e.text };
        const c = e.fixerId ? contacts.find((x) => x.id === e.fixerId) : undefined;
        return { ...base, kind: 'STATUS', status: e.status, note: e.note ?? null, fixer: c ? { name: c.name, trade: c.trade } : null };
      }),
    ];
    return {
      ...rest, photo: null, readByLandlord: readLandlord, readByTenant: readTenant, events,
      triage: triageText({
        title: i.title, description: i.description, room: i.room, priceItems, currency: priceItems[0]?.currency ?? 'INR',
      }),
    };
  };
  return {
    nextId: 100,
    nextIssueId: 10,
    nextContactId: 9,
    nextEventId: 1000,
    nextTicketId: 1,
    tickets: [],
    issues: [
      issue({
        id: 'is-1', tenancyId: 't-1', ownerId: ANANYA, tenantName: 'Rohan Mehta', room: 'Bedroom', title: 'Switchboard sparking near the bed',
        description: 'The switchboard next to the bed made a cracking sound and gave off a spark when I plugged in the phone charger. There is a slight burning smell now.',
        createdAt: '2026-12-19T21:40:00Z', status: 'NEW', reporterId: 'u-tenant-rohan', readLandlord: false, readTenant: true,
      }),
      issue({
        id: 'is-2', tenancyId: 't-1', ownerId: ANANYA, tenantName: 'Rohan Mehta', room: 'Kitchen', title: 'Kitchen sink leaking under the cabinet',
        description: 'Water drips from the pipe under the sink whenever the tap is on. The cabinet base is wet. I have kept a bucket there.',
        createdAt: '2026-12-17T08:15:00Z', status: 'NEW', reporterId: 'u-tenant-rohan', readLandlord: false, readTenant: true,
        then: [
          { at: '2026-12-17T18:30:00Z', by: 'tenant', text: 'Hi, any idea when someone can come and look at it? The bucket fills up by evening.' },
          { at: '2026-12-18T09:05:00Z', by: 'landlord', text: 'Sorry for the wait, Rohan. I am arranging a plumber and will confirm a time shortly. Please keep the tap off when you can.' },
          { at: '2026-12-19T20:10:00Z', by: 'tenant', text: 'Thanks. I will be home all day tomorrow if that helps.' },
        ],
      }),
      issue({
        id: 'is-3', tenancyId: 't-1', ownerId: ANANYA, tenantName: 'Rohan Mehta', room: 'Bedroom', title: 'Window latch is loose',
        description: 'The latch on the bedroom window does not hold properly and rattles in the wind.',
        createdAt: '2026-10-02T10:30:00Z', status: 'RESOLVED', reporterId: 'u-tenant-rohan', readLandlord: true, readTenant: true,
        then: [
          { at: '2026-10-02T14:00:00Z', by: 'landlord', status: 'ACKNOWLEDGED' },
          { at: '2026-10-03T09:00:00Z', by: 'landlord', status: 'FIXER_CALLED', fixerId: 'c-3', note: 'Ibrahim will come on Saturday morning.' },
          { at: '2026-10-05T12:20:00Z', by: 'landlord', status: 'RESOLVED', note: 'Latch replaced and the window closes firmly now.' },
        ],
      }),
      // Another tenancy of the same landlord: Rohan must never see it.
      issue({
        id: 'is-4', tenancyId: 't-2', ownerId: ANANYA, tenantName: 'Priya Raman', room: 'Kitchen', title: 'Rats in the kitchen at night',
        description: 'I hear rats behind the cabinets and found droppings near the stove.',
        createdAt: '2026-12-16T19:00:00Z', status: 'ACKNOWLEDGED', reporterId: 'u-tenant-priya', readLandlord: true, readTenant: true,
        then: [{ at: '2026-12-17T08:00:00Z', by: 'landlord', status: 'ACKNOWLEDGED', note: 'Noted. Pest control will be arranged.' }],
      }),
      // A different landlord's tenancy: Ananya must never see it.
      issue({
        id: 'is-5', tenancyId: 't-3', ownerId: VIKRAM, tenantName: 'Imran Sheikh', room: 'Bathroom', title: 'Geyser not heating',
        description: 'No hot water since yesterday.',
        createdAt: '2026-12-18T07:00:00Z', status: 'NEW', reporterId: 'u-tenant-imran', readLandlord: false, readTenant: true,
      }),
      // Kavya's tenancy: the landlord has already acknowledged it, so the tenant has one unread update.
      issue({
        id: 'is-6', tenancyId: 't-5', ownerId: ANANYA, tenantName: 'Kavya Iyer', room: 'Bedroom', title: 'Bedroom door handle feels loose',
        description: 'The handle on the bedroom door wobbles and sometimes comes off in my hand.',
        createdAt: '2026-12-18T11:00:00Z', status: 'ACKNOWLEDGED', reporterId: 'u-tenant-kavya', readLandlord: true, readTenant: false,
        then: [{ at: '2026-12-19T10:15:00Z', by: 'landlord', status: 'ACKNOWLEDGED', note: 'Thanks Kavya, I will get this looked at this week.' }],
      }),
      // The US demo tenancy (Austin, TX), in dollars.
      issue({
        id: 'is-7', tenancyId: 't-6', ownerId: MARIA, tenantName: 'Jordan Lee', room: 'Kitchen', title: 'Kitchen faucet leaking at the base',
        description: 'Water pools around the base of the kitchen faucet and drips under the sink whenever it is on.',
        createdAt: '2026-12-18T15:20:00Z', status: 'ACKNOWLEDGED', reporterId: 'u-tenant-jordan', readLandlord: true, readTenant: false,
        then: [
          { at: '2026-12-19T09:00:00Z', by: 'landlord', status: 'ACKNOWLEDGED', note: 'Thanks Jordan, I am booking a plumber.' },
          { at: '2026-12-19T09:30:00Z', by: 'landlord', text: 'Please put a towel under the sink for now. I will confirm a time today.' },
        ],
      }),
      issue({
        id: 'is-8', tenancyId: 't-6', ownerId: MARIA, tenantName: 'Jordan Lee', room: 'Living room', title: 'Air conditioning not cooling',
        description: 'The air conditioning runs all day but the apartment stays warm. The vents blow lukewarm air.',
        createdAt: '2026-12-20T13:05:00Z', status: 'NEW', reporterId: 'u-tenant-jordan', readLandlord: false, readTenant: true,
      }),
      issue({
        id: 'is-9', tenancyId: 't-6', ownerId: MARIA, tenantName: 'Jordan Lee', room: 'Bedroom', title: 'Bedroom door handle is loose',
        description: 'The handle on the bedroom door wobbles.',
        createdAt: '2026-11-20T10:00:00Z', status: 'RESOLVED', reporterId: 'u-tenant-jordan', readLandlord: true, readTenant: true,
        then: [
          { at: '2026-11-20T16:00:00Z', by: 'landlord', status: 'ACKNOWLEDGED' },
          { at: '2026-11-22T11:00:00Z', by: 'landlord', status: 'FIXER_CALLED', fixerId: 'c-8', note: 'Dale will stop by on Saturday.' },
          { at: '2026-11-23T14:00:00Z', by: 'landlord', status: 'RESOLVED', note: 'Handle tightened and the latch adjusted.' },
        ],
      }),
    ],
    contacts,
    tenancies: [
      {
        id: 't-1', address: 'Prestige Lakeside, Whitefield, Bengaluru 560066', unit: 'Flat 4B', tenantName: 'Rohan Mehta',
        depositCents: 15000000, currency: 'INR', country: 'IN', state: null, status: 'REPORT_ISSUED', landlordId: ANANYA, tenantId: 'u-tenant-rohan',
        issuedAt: '2026-12-05T12:00:00Z',
        inspections: [
          { id: 'i-in', kind: 'MOVE_IN', capturedAt: '2026-01-04T16:20:00Z', frameCount: 46, rooms: ALL_ROOMS, recorderId: ANANYA, requestedFrames: 46 },
          { id: 'i-out', kind: 'MOVE_OUT', capturedAt: '2026-12-02T18:05:00Z', frameCount: 41, rooms: ALL_ROOMS, recorderId: ANANYA, requestedFrames: 41 },
        ],
      },
      {
        id: 't-2', address: 'Sobha Dream Acres, Panathur, Bengaluru 560103', unit: 'Flat 1A', tenantName: 'Priya Raman',
        depositCents: 12000000, currency: 'INR', country: 'IN', state: null, status: 'MOVE_OUT_REVIEW', landlordId: ANANYA, tenantId: 'u-tenant-priya',
        issuedAt: null,
        inspections: [
          { id: 'i-in2', kind: 'MOVE_IN', capturedAt: '2026-11-10T15:00:00Z', frameCount: 38, rooms: ALL_ROOMS.slice(0, 3), recorderId: ANANYA, requestedFrames: 38 },
          { id: 'i-out2', kind: 'MOVE_OUT', capturedAt: '2026-12-15T11:30:00Z', frameCount: 36, rooms: ALL_ROOMS.slice(0, 3), recorderId: ANANYA, requestedFrames: 36 },
        ],
      },
      {
        // Demo landlord's tenancy that is still recordable: move-in sealed, move-out open.
        id: 't-5', address: 'Prestige Shantiniketan, Whitefield, Bengaluru 560048', unit: 'Flat 11A', tenantName: 'Kavya Iyer',
        depositCents: 12000000, currency: 'INR', country: 'IN', state: null, status: 'ACTIVE', landlordId: ANANYA, tenantId: 'u-tenant-kavya',
        issuedAt: null,
        inspections: [
          { id: 'i-in5', kind: 'MOVE_IN', capturedAt: '2026-06-20T14:00:00Z', frameCount: 44, rooms: ALL_ROOMS, recorderId: ANANYA, requestedFrames: 44 },
          { id: 'i-out5', kind: 'MOVE_OUT', capturedAt: null, frameCount: 0, rooms: [], recorderId: ANANYA, requestedFrames: 0 },
        ],
      },
      {
        // The US demo: an active tenancy in Austin, TX, with a sealed move-in and an open move-out.
        id: 't-6', address: '1204 Barton Springs Rd, Austin, TX 78704', unit: 'Unit 210', tenantName: 'Jordan Lee',
        depositCents: 180000, currency: 'USD', country: 'US', state: 'TX', status: 'ACTIVE', landlordId: MARIA, tenantId: 'u-tenant-jordan',
        issuedAt: null,
        inspections: [
          { id: 'i-in6', kind: 'MOVE_IN', capturedAt: '2026-08-15T17:00:00Z', frameCount: 40, rooms: ALL_ROOMS, recorderId: MARIA, requestedFrames: 40 },
          { id: 'i-out6', kind: 'MOVE_OUT', capturedAt: null, frameCount: 0, rooms: [], recorderId: MARIA, requestedFrames: 0 },
        ],
      },
      {
        // Belongs to a different landlord and tenant; neither demo user may ever see it.
        id: 't-3', address: 'Brigade Gateway, Rajajinagar, Bengaluru 560055', unit: 'Flat 2C', tenantName: 'Imran Sheikh',
        depositCents: 9000000, currency: 'INR', country: 'IN', state: null, status: 'MOVE_OUT_REVIEW', landlordId: VIKRAM, tenantId: 'u-tenant-imran',
        issuedAt: null,
        inspections: [
          { id: 'i-in3', kind: 'MOVE_IN', capturedAt: '2026-02-01T10:00:00Z', frameCount: 30, rooms: ['Kitchen'], recorderId: VIKRAM, requestedFrames: 30 },
          { id: 'i-out3', kind: 'MOVE_OUT', capturedAt: '2026-12-10T10:00:00Z', frameCount: 28, rooms: ['Kitchen'], recorderId: VIKRAM, requestedFrames: 28 },
        ],
      },
      {
        // Second demo landlord's tenancy with a move-out still to record; used to exercise capture.
        id: 't-4', address: 'Embassy Springs, Devanahalli, Bengaluru 562110', unit: 'Flat 4D', tenantName: 'Imran Sheikh',
        depositCents: 6000000, currency: 'INR', country: 'IN', state: null, status: 'ACTIVE', landlordId: VIKRAM, tenantId: 'u-tenant-imran',
        issuedAt: null,
        inspections: [
          { id: 'i-in4', kind: 'MOVE_IN', capturedAt: '2026-06-01T10:00:00Z', frameCount: 20, rooms: ['Kitchen'], recorderId: VIKRAM, requestedFrames: 20 },
          { id: 'i-out4', kind: 'MOVE_OUT', capturedAt: null, frameCount: 0, rooms: [], recorderId: VIKRAM, requestedFrames: 0 },
        ],
      },
    ],
    prices,
    findings: [
      finding({
        id: 'f-1', tenancyId: 't-1', room: 'Living room', feature: 'North wall', verdict: 'DAMAGE',
        reason: 'A 15 cm scuff with paint missing appears at the same spot where the move-in frame shows clean paint.',
        confidence: 0.86, status: 'CONFIRMED', priceItemId: 'p-1', priceLabel: 'Repaint wall section', amountCents: 350000,
        moveInAt: '2026-01-04T16:21:10Z', moveOutAt: '2026-12-02T18:06:42Z', scene: 'wall',
      }),
      {
        ...finding({
          id: 'f-2', tenancyId: 't-1', room: 'Bedroom', feature: 'Carpet by window', verdict: 'DAMAGE',
          reason: 'A dark stain about 20 cm wide is visible at move-out; the same carpet area is uniform at move-in.',
          confidence: 0.74, status: 'CONFIRMED', priceItemId: 'p-2', priceLabel: 'Carpet / rug cleaning', amountCents: 180000,
          moveInAt: '2026-01-04T16:28:03Z', moveOutAt: '2026-12-02T18:14:19Z', scene: 'floor',
        }),
        dispute: { reason: 'The stain was already there at move-in; see the carpet in the corner of the first photo.' },
      },
      finding({
        id: 'f-3', tenancyId: 't-1', room: 'Kitchen', feature: 'Counter edge', verdict: 'NORMAL_WEAR',
        reason: 'Light surface marks consistent with ordinary use over eleven months; present in a milder form at move-in.',
        confidence: 0.69, status: 'PENDING', priceItemId: null, amountCents: 0,
        moveInAt: '2026-01-04T16:24:44Z', moveOutAt: '2026-12-02T18:10:01Z', scene: 'counter',
      }),
      // t-2 is the landlord's DRAFT review demo: three pending findings, nothing issued yet.
      finding({
        id: 'f-5', tenancyId: 't-2', room: 'Living room', feature: 'Window sill', verdict: 'DAMAGE',
        reason: 'A chipped corner about 5 cm long is visible at move-out; the sill is intact at move-in.',
        confidence: 0.82, status: 'PENDING', priceItemId: null, amountCents: 0,
        moveInAt: '2026-11-10T15:02:10Z', moveOutAt: '2026-12-15T11:31:20Z', scene: 'window',
      }),
      finding({
        id: 'f-6', tenancyId: 't-2', room: 'Bedroom', feature: 'Carpet near door', verdict: 'DAMAGE',
        reason: 'A dark stain is visible at move-out in an area that is uniform at move-in.',
        confidence: 0.71, status: 'PENDING', priceItemId: null, amountCents: 0,
        moveInAt: '2026-11-10T15:09:40Z', moveOutAt: '2026-12-15T11:40:05Z', scene: 'floor',
      }),
      finding({
        id: 'f-7', tenancyId: 't-2', room: 'Kitchen', feature: 'Counter edge', verdict: 'NORMAL_WEAR',
        reason: 'Faint surface marks consistent with ordinary use over five weeks; similar marks at move-in.',
        confidence: 0.64, status: 'PENDING', priceItemId: null, amountCents: 0,
        moveInAt: '2026-11-10T15:05:00Z', moveOutAt: '2026-12-15T11:35:30Z', scene: 'counter',
      }),
      finding({
        id: 'f-4', tenancyId: 't-3', room: 'Kitchen', feature: 'Chimney and hob', verdict: 'DAMAGE',
        reason: 'Baked-on grease is visible on the hob and chimney at move-out only.',
        confidence: 0.8, status: 'PENDING', priceItemId: null, amountCents: 0,
        moveInAt: '2026-02-01T10:05:00Z', moveOutAt: '2026-12-10T10:04:00Z', scene: 'counter',
      }),
    ],
  };
}

// ---------------------------------------------------------------------------------------------
// Persistence and change notification. Every mutation ends in commit().

const STORAGE_KEY = 'baseline.db.v2';
const SCHEMA_VERSION = 3;
const PHOTO_ISSUES_KEPT = 5;

let status: 'saved' | 'memory-only' = 'saved';
/** The last string this tab wrote or read, so an echo of identical data does not re-notify. */
let lastSerialized: string | null = null;

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/** An array of objects that each have a string id, and pass `also` when given. */
function isRecords(x: unknown, also: (r: Record<string, unknown>) => boolean = () => true): boolean {
  return Array.isArray(x) && x.every((r) => isObject(r) && typeof r.id === 'string' && also(r));
}

function isDb(x: unknown): x is Db {
  if (!isObject(x)) return false;
  const d = x;
  return (
    ['findings', 'prices', 'contacts', 'tickets'].every((k) => isRecords(d[k])) &&
    // The nested lists and the triage block are read on the way out, so a bad one would break every read.
    isRecords(d.tenancies, (t) => isRecords(t.inspections, (i) => Array.isArray(i.rooms))) &&
    isRecords(d.issues, (i) => isRecords(i.events) && isObject(i.triage) && isObject(i.triage.assessment)) &&
    ['nextId', 'nextIssueId', 'nextContactId', 'nextEventId', 'nextTicketId'].every((k) => typeof d[k] === 'number')
  );
}

function loadDb(): Db {
  const { value, available } = readStored(STORAGE_KEY);
  if (!available) status = 'memory-only';
  if (value === null) return seed();
  try {
    const parsed: unknown = JSON.parse(value);
    if (typeof parsed === 'object' && parsed !== null) {
      const p = parsed as { schemaVersion?: unknown; db?: unknown };
      if (p.schemaVersion === SCHEMA_VERSION && isDb(p.db)) {
        lastSerialized = value;
        return p.db;
      }
    }
  } catch {
    /* corrupt: fall through to the seed */
  }
  return seed();
}

let db: Db = loadDb();

const listeners = new Set<() => void>();

/** Calls `cb` after any data change, made in this tab or another one. Returns an unsubscribe function. */
export function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  return () => void listeners.delete(cb);
}

/** Older name for `subscribe`, kept so existing callers still work. */
export const subscribeIssues = subscribe;

const notify = () => [...listeners].forEach((cb) => cb());

function serialize(d: Db): string {
  return JSON.stringify({ schemaVersion: SCHEMA_VERSION, db: d });
}

/** Same data with photos dropped from every issue except the newest few that have one. */
function withoutOldPhotos(d: Db): Db {
  const keep = new Set(
    d.issues
      .filter((i) => i.photo !== null)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, PHOTO_ISSUES_KEPT)
      .map((i) => i.id),
  );
  return { ...d, issues: d.issues.map((i) => (i.photo !== null && !keep.has(i.id) ? { ...i, photo: null } : i)) };
}

function save(): void {
  let text = serialize(db);
  let result = writeStored(STORAGE_KEY, text);
  if (result === 'quota') {
    text = serialize(withoutOldPhotos(db));
    result = writeStored(STORAGE_KEY, text);
  }
  if (result === 'ok') {
    status = 'saved';
    lastSerialized = text;
  } else {
    status = 'memory-only';
  }
}

/** Saves the whole db, then tells every subscriber. The only way a mutation should end. */
function commit(): void {
  save();
  notify();
}

/** 'memory-only' when the browser would not store the data (private mode, full disk); work then vanishes on reload. */
export function storageStatus(): 'saved' | 'memory-only' {
  return status;
}

/** Re-read the db from storage (what another tab wrote) and notify. Also the hook tests use to simulate a reload. */
export function reloadFromStorage(): void {
  const { value } = readStored(STORAGE_KEY);
  if (value !== null && value === lastSerialized) return;
  db = loadDb();
  notify();
}

onStorageChange(STORAGE_KEY, reloadFromStorage);

/** Another tab's write may not have been announced yet: adopt it before changing an inspection. */
function syncFromStorage(): void {
  // Nothing stored (or no storage) means memory is all there is, so keep it.
  if (readStored(STORAGE_KEY).value !== null) reloadFromStorage();
}

/** Restore the seed data everywhere: memory, storage and every open subscriber. Used by tests and the "Reset demo data" button. */
export function resetDemoData(): void {
  db = seed();
  lastSerialized = null;
  removeStored(STORAGE_KEY);
  commit();
}

/** Test helper: same as `resetDemoData`. */
export const resetMockApi = resetDemoData;

const isMember = (t: TenancyRec, a: Actor) =>
  a.role === 'landlord' ? t.landlordId === a.userId : t.tenantId === a.userId;

function tenancyFor(actor: Actor, tenancyId: string): TenancyRec {
  const t = db.tenancies.find((x) => x.id === tenancyId);
  if (!t || !isMember(t, actor)) throw new NotFoundError();
  return t;
}

function requireDraft(t: TenancyRec): void {
  if (t.status === 'REPORT_ISSUED') throw new ConflictError('The report has been issued, so findings can no longer change.');
}

function requireLandlord(actor: Actor): void {
  if (actor.role !== 'landlord') throw new ForbiddenError('Only the landlord can do that.');
}

function requireTenant(actor: Actor): void {
  if (actor.role !== 'tenant') throw new ForbiddenError('Only the tenant can do that.');
}

function findingFor(actor: Actor, findingId: string): { f: FindingRec; t: TenancyRec } {
  const f = db.findings.find((x) => x.id === findingId);
  if (!f) throw new NotFoundError();
  return { f, t: tenancyFor(actor, f.tenancyId) };
}

function inspectionFor(actor: Actor, inspectionId: string): { i: InspectionRec; t: TenancyRec } {
  for (const t of db.tenancies) {
    const i = t.inspections.find((x) => x.id === inspectionId);
    if (i) return { i, t: tenancyFor(actor, t.id) };
  }
  throw new NotFoundError();
}

function requireRecorder(actor: Actor, i: InspectionRec): void {
  if (i.recorderId !== actor.userId) throw new ForbiddenError('Only the person recording can do that.');
  if (i.capturedAt) throw new ConflictError('This inspection is sealed.');
}

const pubInspection = (i: InspectionRec): Inspection => ({
  id: i.id, kind: i.kind, capturedAt: i.capturedAt, frameCount: i.frameCount, rooms: [...i.rooms],
});

const placeholderUrl = (key: string): UploadUrl => ({
  id: key, key, url: `https://baseline.example/upload/${key}`, expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
});

/** The same frames, each in the same room, in any order: the server's rule for confirming a repeated seal. */
function isSameSeal(i: InspectionRec, input: SealInput): boolean {
  if (!i.sealedFrames || !input.frames) return false;
  const list = (frames: { id: string; room: string }[]) => JSON.stringify(frames.map((f) => JSON.stringify([f.id, f.room])).sort());
  return list(i.sealedFrames) === list(input.frames);
}

const pubTenancy = (t: TenancyRec): Tenancy => ({
  id: t.id, address: t.address, unit: t.unit, tenantName: t.tenantName, depositCents: t.depositCents,
  currency: t.currency, country: t.country, state: t.state, status: t.status, inspections: t.inspections.map(pubInspection),
});

const pubFinding = (f: FindingRec): Finding => {
  const { ai: _ai, priceLabel: _label, dispute, ...rest } = f;
  void _ai;
  void _label;
  return { ...rest, disputed: dispute !== null };
};

const pubReportItem = (f: FindingRec): ReportItem => ({
  id: f.id,
  status: 'CONFIRMED',
  room: f.room,
  feature: f.feature,
  scene: f.scene,
  moveInAt: f.moveInAt,
  moveOutAt: f.moveOutAt,
  priceLabel: f.priceLabel ?? '',
  amountCents: f.amountCents,
  disputed: f.dispute !== null,
  disputeReason: f.dispute?.reason ?? null,
  aiOriginal: f.dispute ? { ...f.ai } : null,
});

const pubContact = ({ id, name, trade, phone, country }: ContactRec): Contact => ({ id, name, trade, phone, country });

const pubTicket = ({ id, subject, message, status, createdAt, role }: TicketRec): SupportTicket => ({
  id, subject, message, status, createdAt, role,
});

/** The landlord's market: the country of their first tenancy, else India. */
function landlordCountry(landlordId: string): Country {
  return db.tenancies.find((t) => t.landlordId === landlordId)?.country ?? 'IN';
}

/** A landlord sees the issues on their tenancies; a tenant sees only the ones they reported. */
function canSeeIssue(actor: Actor, i: Db['issues'][number]): boolean {
  const t = db.tenancies.find((x) => x.id === i.tenancyId);
  if (!t || !isMember(t, actor)) return false;
  return actor.role === 'landlord' || i.reporterId === actor.userId;
}

function issueFor(actor: Actor, issueId: string): Db['issues'][number] {
  const i = db.issues.find((x) => x.id === issueId);
  if (!i || !canSeeIssue(actor, i)) throw new NotFoundError();
  return i;
}

const cloneEvent = (e: IssueEvent): IssueEvent => (e.kind === 'STATUS' && e.fixer ? { ...e, fixer: { ...e.fixer } } : { ...e });

/** Display name for the event's author: the tenancy's tenant, or the landlord's own name. */
function actorName(actor: Actor, t: TenancyRec): string {
  return actor.role === 'tenant' ? t.tenantName : LANDLORD_NAMES[actor.userId] ?? 'Landlord';
}

function pushEvent(i: Db['issues'][number], actor: Actor, body: DistributiveOmit<IssueEvent, 'id' | 'at' | 'by' | 'byName'>): void {
  const t = db.tenancies.find((x) => x.id === i.tenancyId);
  i.events.push({
    id: `ev-${db.nextEventId++}`, at: new Date().toISOString(), by: actor.role, byName: t ? actorName(actor, t) : 'Unknown', ...body,
  } as IssueEvent);
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

/** The assessment (likely cause, fix, estimate) is for the landlord; a tenant gets null. */
function pubIssue(actor: Actor, i: Db['issues'][number]): Issue {
  const { assessment, ...rest } = i.triage;
  return { ...i, events: i.events.map(cloneEvent), triage: { ...rest, assessment: actor.role === 'landlord' ? { ...assessment, quote: assessment.quote ? { ...assessment.quote } : null } : null } };
}

export const mockApi: Api = {
  listTenancies: async (actor) => db.tenancies.filter((t) => isMember(t, actor)).map(pubTenancy),

  getTenancy: async (actor, id) => pubTenancy(tenancyFor(actor, id)),

  listFindings: async (actor, tenancyId) => {
    requireLandlord(actor);
    const t = tenancyFor(actor, tenancyId);
    return db.findings.filter((f) => f.tenancyId === t.id).map(pubFinding);
  },

  getReport: async (actor, tenancyId) => {
    const t = tenancyFor(actor, tenancyId);
    if (t.status !== 'REPORT_ISSUED' || !t.issuedAt) return null;
    return {
      tenancyId: t.id,
      issuedAt: t.issuedAt,
      depositCents: t.depositCents,
      currency: t.currency,
      items: db.findings.filter((f) => f.tenancyId === t.id && f.status === 'CONFIRMED').map(pubReportItem),
    };
  },

  listPriceItems: async (actor) => {
    requireLandlord(actor);
    return db.prices
      .filter((p) => p.ownerId === actor.userId)
      .map(({ id, label, unitCents, currency }) => ({ id, label, unitCents, currency }));
  },

  setFindingPriceItem: async (actor, findingId, priceItemId) => {
    requireLandlord(actor);
    const { f, t } = findingFor(actor, findingId);
    requireDraft(t);
    if (f.dispute) throw new ConflictError('This item is disputed, so its charge cannot change.');
    if (priceItemId === null) {
      if (f.status === 'CONFIRMED') throw new ValidationError('A confirmed item needs a price item. Reject it instead.');
      f.priceItemId = null;
      f.priceLabel = null;
      f.amountCents = 0;
    } else {
      const p = db.prices.find((x) => x.id === priceItemId && x.ownerId === actor.userId);
      if (!p) throw new ValidationError('Choose an item from your own price list.');
      if (p.currency !== t.currency) throw new ValidationError(`Choose a price item in ${t.currency}, the currency of this tenancy.`);
      f.priceItemId = p.id;
      f.priceLabel = p.label;
      f.amountCents = p.unitCents;
    }
    commit();
    return pubFinding(f);
  },

  confirmFinding: async (actor, findingId) => {
    requireLandlord(actor);
    const { f, t } = findingFor(actor, findingId);
    requireDraft(t);
    if (!f.priceItemId || !f.priceLabel) throw new ValidationError('Choose a price-list item before confirming.');
    f.status = 'CONFIRMED';
    commit();
    return pubFinding(f);
  },

  rejectFinding: async (actor, findingId) => {
    requireLandlord(actor);
    const { f, t } = findingFor(actor, findingId);
    requireDraft(t);
    if (f.dispute) throw new ConflictError('This item is disputed and cannot be rejected here.');
    f.status = 'REJECTED';
    commit();
    return pubFinding(f);
  },

  issueReport: async (actor, tenancyId) => {
    requireLandlord(actor);
    const t = tenancyFor(actor, tenancyId);
    requireDraft(t);
    if (!t.inspections.some((i) => i.kind === 'MOVE_OUT' && i.capturedAt)) {
      throw new ValidationError('Record and seal the move-out walkthrough first.');
    }
    if (db.findings.some((f) => f.tenancyId === t.id && f.status === 'PENDING')) {
      throw new ValidationError('Confirm or reject every finding before issuing the report.');
    }
    t.status = 'REPORT_ISSUED';
    t.issuedAt = new Date().toISOString();
    commit();
    return pubTenancy(t);
  },

  disputeFinding: async (actor, findingId, reason) => {
    requireTenant(actor);
    const { f, t } = findingFor(actor, findingId);
    // Unconfirmed items are invisible to the tenant, so they look like they do not exist.
    if (f.status !== 'CONFIRMED') throw new NotFoundError();
    if (t.status !== 'REPORT_ISSUED') throw new ConflictError('The report has not been issued.');
    if (f.dispute) throw new ConflictError('This item has already been disputed.');
    const text = reason.trim();
    if (!text) throw new ValidationError('Say why you dispute this charge.');
    if (text.length > 1000) throw new ValidationError('Keep the reason under 1000 characters.');
    f.dispute = { reason: text };
    commit();
    return pubReportItem(f);
  },

  createInspection: async (actor, tenancyId, kind) => {
    syncFromStorage();
    requireLandlord(actor);
    const t = tenancyFor(actor, tenancyId);
    requireDraft(t);
    const existing = t.inspections.find((i) => i.kind === kind);
    if (existing) {
      if (existing.capturedAt) throw new ConflictError('That inspection is already sealed.');
      return pubInspection(existing);
    }
    const rec: InspectionRec = {
      id: `i-${db.nextId++}`, kind, capturedAt: null, frameCount: 0, rooms: [],
      recorderId: actor.userId, requestedFrames: 0,
    };
    t.inspections.push(rec);
    commit();
    return pubInspection(rec);
  },

  requestUploadUrls: async (actor, inspectionId, sizes) => {
    syncFromStorage();
    requireLandlord(actor);
    const { i } = inspectionFor(actor, inspectionId);
    requireRecorder(actor, i);
    const count = sizes.length;
    if (count < 1) throw new ValidationError('Ask for at least one upload URL.');
    if (sizes.some((s) => !Number.isInteger(s) || s < 1 || s > MAX_UPLOAD_BYTES)) {
      throw new ValidationError('Each photo must be between 1 byte and 5 MB.');
    }
    if (i.requestedFrames + count > MAX_FRAMES) {
      throw new ValidationError(`An inspection holds at most ${MAX_FRAMES} frames.`);
    }
    const urls = sizes.map((_, n) => placeholderUrl(`${i.id}/frame-${i.requestedFrames + n + 1}.jpg`));
    i.requestedFrames += count;
    commit();
    return urls;
  },

  renewUploadUrls: async (actor, inspectionId, frameIds) => {
    syncFromStorage();
    requireLandlord(actor);
    const { i } = inspectionFor(actor, inspectionId);
    requireRecorder(actor, i);
    const issued = new Set(Array.from({ length: i.requestedFrames }, (_, n) => `${i.id}/frame-${n + 1}.jpg`));
    if (frameIds.some((id) => !issued.has(id))) throw new ConflictError('Those photos can no longer be uploaded. Try again.');
    return frameIds.map(placeholderUrl);
  },

  sealInspection: async (actor, inspectionId, input) => {
    syncFromStorage();
    requireLandlord(actor);
    const { i } = inspectionFor(actor, inspectionId);
    if (i.capturedAt && i.recorderId === actor.userId && isSameSeal(i, input)) return pubInspection(i);
    requireRecorder(actor, i);
    if (i.requestedFrames < 1) throw new ValidationError('Add at least one frame before sealing.');
    const rooms = Array.isArray(input.rooms) ? input.rooms : [];
    const names = rooms.map((r) => (typeof r === 'string' ? r.trim() : ''));
    if (names.length < 1 || names.length > MAX_ROOMS || names.some((r) => r === '') || new Set(names).size !== names.length) {
      throw new ValidationError(`Give 1 to ${MAX_ROOMS} different room names.`);
    }
    const listed = input.frames;
    if (listed && (listed.length < 1 || listed.length > i.requestedFrames || new Set(listed.map((f) => f.id)).size !== listed.length)) {
      throw new ValidationError('That list of frames does not match this inspection.');
    }
    i.capturedAt = new Date().toISOString();
    i.frameCount = listed ? listed.length : i.requestedFrames;
    i.rooms = names;
    i.sealedFrames = listed?.map(({ id, room }) => ({ id, room }));
    commit();
    return pubInspection(i);
  },

  createTenancy: async (actor, input) => {
    requireLandlord(actor);
    const address = typeof input.address === 'string' ? input.address.trim() : '';
    const unit = typeof input.unit === 'string' ? input.unit.trim() : '';
    const email = typeof input.tenantEmail === 'string' ? input.tenantEmail.trim() : '';
    if (!address || address.length > 200) throw new ValidationError('Enter the property address (up to 200 characters).');
    if (unit.length > 60) throw new ValidationError('Keep the flat or unit label under 60 characters.');
    if (!EMAIL.test(email) || email.length > 120) throw new ValidationError('Enter a valid tenant email address.');
    if (!Number.isInteger(input.depositCents) || input.depositCents < 1) {
      throw new ValidationError('Enter a deposit greater than zero.');
    }
    if (input.depositCents > MAX_DEPOSIT_MINOR) throw new ValidationError('Deposit is too large.');
    if (input.currency !== undefined && input.currency !== 'INR' && input.currency !== 'USD') {
      throw new ValidationError('Choose INR or USD as the currency.');
    }
    const country: Country = input.country ?? 'IN';
    if (!isCountry(country)) throw new ValidationError('Choose India or the United States.');
    const currency = CURRENCY_FOR_COUNTRY[country];
    if (input.currency !== undefined && input.currency !== currency) {
      throw new ValidationError(`${country === 'US' ? 'US' : 'Indian'} tenancies use ${currency}, not ${input.currency}.`);
    }
    let state: string | null = null;
    if (country === 'US') {
      const code = typeof input.state === 'string' ? input.state.trim().toUpperCase() : '';
      if (!US_STATE_CODES.has(code)) throw new ValidationError('Choose a US state (two-letter code, or DC).');
      state = code;
    } else if (input.state !== undefined && input.state !== null) {
      throw new ValidationError('A state applies to US tenancies only.');
    }
    const n = db.nextId++;
    const rec: TenancyRec = {
      id: `t-${n}`, address, unit, tenantName: email, depositCents: input.depositCents,
      currency, country, state, status: 'ACTIVE', landlordId: actor.userId,
      // The tenant has not joined yet; the invite link will bind this id to a real account.
      tenantId: `u-invited-${n}`, issuedAt: null,
      inspections: (['MOVE_IN', 'MOVE_OUT'] as const).map((kind) => ({
        id: `i-${db.nextId++}`, kind, capturedAt: null, frameCount: 0, rooms: [],
        recorderId: actor.userId, requestedFrames: 0,
      })),
    };
    db.tenancies.push(rec);
    commit();
    return pubTenancy(rec);
  },

  createInvite: async (actor, tenancyId) => {
    requireLandlord(actor);
    const t = tenancyFor(actor, tenancyId);
    const url = `https://baseline.example/invite/${t.id}-${db.nextId++}`;
    commit();
    return { url, expiresAt: '2027-01-03T00:00:00Z' };
  },

  createIssue: async (actor, tenancyId, input) => {
    requireTenant(actor);
    const t = tenancyFor(actor, tenancyId);
    const room = typeof input.room === 'string' ? input.room.trim() : '';
    const title = typeof input.title === 'string' ? input.title.trim() : '';
    const description = typeof input.description === 'string' ? input.description.trim() : '';
    if (!room || room.length > MAX_ROOM) throw new ValidationError('Choose the room the problem is in.');
    if (!title) throw new ValidationError('Give the problem a short title.');
    if (title.length > MAX_TITLE) throw new ValidationError(`Keep the title under ${MAX_TITLE} characters.`);
    if (description.length > MAX_DESCRIPTION) throw new ValidationError(`Keep the description under ${MAX_DESCRIPTION} characters.`);
    const photo = input.photo ?? null;
    if (photo !== null && (typeof photo !== 'string' || !/^data:image\/[a-z+.-]+;base64,/i.test(photo) || photo.length > MAX_PHOTO_CHARS)) {
      throw new ValidationError('That photo could not be used. Try another one.');
    }
    // The estimate is based on the landlord's own price list when an item fits, in this tenancy's currency only.
    const priceItems = db.prices.filter((p) => p.ownerId === t.landlordId && p.currency === t.currency);
    const result = await triage.classify({ title, description, room, photo, priceItems, currency: t.currency, country: t.country });
    const rec: Db['issues'][number] = {
      id: `is-${db.nextIssueId++}`, tenancyId: t.id, room, title, description, photo,
      createdAt: new Date().toISOString(), status: 'NEW', reporterId: actor.userId, triage: result, readByLandlord: false,
      readByTenant: true, events: [],
    };
    pushEvent(rec, actor, { kind: 'REPORTED' });
    db.issues.push(rec);
    commit();
    return pubIssue(actor, rec);
  },

  listIssues: async (actor, tenancyId) => {
    if (tenancyId !== undefined) tenancyFor(actor, tenancyId);
    return db.issues
      .filter((i) => canSeeIssue(actor, i) && (tenancyId === undefined || i.tenancyId === tenancyId))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((i) => pubIssue(actor, i));
  },

  getIssue: async (actor, issueId) => pubIssue(actor, issueFor(actor, issueId)),

  updateIssueStatus: async (actor, issueId, status, opts) => {
    requireLandlord(actor);
    const i = issueFor(actor, issueId);
    const from = ISSUE_STATUS_ORDER.indexOf(i.status);
    const to = ISSUE_STATUS_ORDER.indexOf(status);
    if (to < 0) throw new ValidationError('That is not a status an issue can have.');
    if (to <= from) throw new ConflictError('An issue can only move forward, and cannot go back to an earlier status.');
    let fixer: { name: string; trade: Trade } | null = null;
    if (opts?.contactId !== undefined) {
      if (status !== 'FIXER_CALLED') throw new ValidationError('A fixer can only be named when marking the fixer as called.');
      const c = db.contacts.find((x) => x.id === opts.contactId && x.ownerId === actor.userId);
      if (!c) throw new NotFoundError();
      fixer = { name: c.name, trade: c.trade };
    }
    let note: string | null = null;
    if (opts?.note !== undefined && opts.note !== null) {
      if (typeof opts.note !== 'string') throw new ValidationError('The note must be text.');
      const text = opts.note.trim();
      if (text.length > MAX_NOTE) throw new ValidationError(`Keep the note under ${MAX_NOTE} characters.`);
      note = text || null;
    }
    i.status = status;
    pushEvent(i, actor, { kind: 'STATUS', status, note, fixer });
    // Acting on an issue means the landlord has seen it, and the tenant has something new to read.
    i.readByLandlord = true;
    i.readByTenant = false;
    commit();
    return pubIssue(actor, i);
  },

  addIssueMessage: async (actor, issueId, text) => {
    const i = issueFor(actor, issueId);
    const body = typeof text === 'string' ? text.trim() : '';
    if (!body) throw new ValidationError('Write a message first.');
    if (body.length > MAX_MESSAGE) throw new ValidationError(`Keep the message under ${MAX_MESSAGE} characters.`);
    pushEvent(i, actor, { kind: 'MESSAGE', text: body });
    if (actor.role === 'landlord') {
      i.readByLandlord = true;
      i.readByTenant = false;
    } else {
      i.readByTenant = true;
      i.readByLandlord = false;
    }
    commit();
    return pubIssue(actor, i);
  },

  markIssueRead: async (actor, issueId) => {
    const i = issueFor(actor, issueId);
    const key = actor.role === 'landlord' ? 'readByLandlord' : 'readByTenant';
    if (!i[key]) {
      i[key] = true;
      commit();
    }
    return pubIssue(actor, i);
  },

  unreadIssueCount: async (actor) => {
    const key = actor.role === 'landlord' ? 'readByLandlord' : 'readByTenant';
    return db.issues.filter((i) => canSeeIssue(actor, i) && !i[key]).length;
  },

  listContacts: async (actor) => {
    requireLandlord(actor);
    return db.contacts.filter((c) => c.ownerId === actor.userId).map(pubContact);
  },

  saveContact: async (actor, input) => {
    requireLandlord(actor);
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    if (!name || name.length > 60) throw new ValidationError('Enter a name (up to 60 characters).');
    if (!TRADES.includes(input.trade)) throw new ValidationError('Choose what this person does.');
    const existing = input.id === undefined ? undefined : db.contacts.find((x) => x.id === input.id && x.ownerId === actor.userId);
    if (input.id !== undefined && !existing) throw new NotFoundError();
    // An edit keeps the contact's saved country unless a new one is given.
    const country: Country = input.country ?? existing?.country ?? landlordCountry(actor.userId);
    if (!isCountry(country)) throw new ValidationError('Choose India or the United States.');
    const phone = normalizePhone(input.phone, country);
    if (!phone) {
      throw new ValidationError(
        country === 'US'
          ? 'Enter a US phone number: 10 digits, with an area code that does not start with 0 or 1.'
          : 'Enter an Indian mobile number (10 digits starting 6 to 9) or a landline with its STD code.',
      );
    }
    if (existing) {
      Object.assign(existing, { name, trade: input.trade, phone, country });
      commit();
      return pubContact(existing);
    }
    const rec: ContactRec = { id: `c-${db.nextContactId++}`, ownerId: actor.userId, name, trade: input.trade, phone, country };
    db.contacts.push(rec);
    commit();
    return pubContact(rec);
  },

  deleteContact: async (actor, contactId) => {
    requireLandlord(actor);
    const at = db.contacts.findIndex((x) => x.id === contactId && x.ownerId === actor.userId);
    if (at < 0) throw new NotFoundError();
    db.contacts.splice(at, 1);
    commit();
  },

  getHomeContacts: async (actor, tenancyId) => {
    const t = tenancyFor(actor, tenancyId);
    return {
      landlord: { name: LANDLORD_NAMES[t.landlordId] ?? 'Landlord', phone: LANDLORD_PHONES[t.landlordId] ?? null },
      country: t.country,
      emergency: EMERGENCY_NUMBERS[t.country].map((e) => ({ ...e })),
    };
  },

  createSupportTicket: async (actor, input) => {
    const subject = typeof input?.subject === 'string' ? input.subject.trim() : '';
    const message = typeof input?.message === 'string' ? input.message.trim() : '';
    if (subject.length < MIN_SUBJECT || subject.length > MAX_SUBJECT) {
      throw new ValidationError(`Give the subject ${MIN_SUBJECT} to ${MAX_SUBJECT} characters.`);
    }
    if (!message || message.length > MAX_SUPPORT_MESSAGE) {
      throw new ValidationError(`Write a message of up to ${MAX_SUPPORT_MESSAGE} characters.`);
    }
    const rec: TicketRec = {
      id: `st-${db.nextTicketId++}`, ownerId: actor.userId, role: actor.role, subject, message, status: 'OPEN',
      createdAt: new Date().toISOString(),
    };
    db.tickets.push(rec);
    commit();
    return pubTicket(rec);
  },

  listSupportTickets: async (actor) =>
    db.tickets
      .filter((x) => x.ownerId === actor.userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id, undefined, { numeric: true }))
      .map(pubTicket),
};

export const api: Api = mockApi;
