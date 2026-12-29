// Pure logic for the draft rental agreement builder: which places are supported, validation, filling the
// clause templates, and rendering the plain-text draft. No DOM, no storage. Clause text and facts live in
// agreementClauses.ts and come only from docs/research/agreements.md.
import type { Tenancy } from './api';
import type { Country } from './region';
import {
  BLOCKED_US_STATE, CHECKED_ON, DISCLAIMER_LONG_IN, DISCLAIMER_LONG_US, DRAFT_SHORT, INDIA_CLAUSES, INDIA_STATES,
  MTA_ENTRY_NOTICE_HOURS, MTA_TAG, SIGNING_NOTE, INDIA_STAMP_SOURCES, STATE_NOTES, SUB_REGISTRAR_NOTE, SUPPORTED_US_STATES, TAG_LEGEND,
  US_CHECKLIST, US_CLAUSES, indiaChecklist, FEDERAL_LEAD_NOTE, STATE_NOTES_RULE, MTA_DEPOSIT_MONTHS,
  type ChecklistItem, type ClauseDef, type IndiaState, type OptionalClauseId, type PlaceholderKey, type SourceTag, type StateNote,
} from './agreementClauses';

export type IndiaKind = 'RENT_AGREEMENT' | 'LEAVE_AND_LICENCE';
export type DocKind = IndiaKind | 'US_LEASE';
export type Pre1978 = 'yes' | 'no' | 'unknown';
export type Values = Partial<Record<PlaceholderKey, string>>;

export interface AgreementInput {
  country: Country;
  /** India: Karnataka, Maharashtra or Delhi. US: a two-letter code. */
  state: string;
  indiaKind: IndiaKind;
  builtBefore1978: Pre1978;
  optional: Partial<Record<OptionalClauseId, boolean>>;
  /** True when the deposit is the landlord's own figure from the tenancy: it never carries the MTA tag. */
  depositIsOwn?: boolean;
  /** What the landlord typed or accepted. Dates are ISO (yyyy-mm-dd); amounts and numbers are text as typed. */
  values: Values;
}

export type SupportStatus = 'supported' | 'blocked' | 'unsupported';

/** Whether the builder may generate for this place. North Carolina never does. */
export function supportStatus(country: Country, state: string | null | undefined): SupportStatus {
  const s = (state ?? '').trim();
  if (country === 'IN') return (INDIA_STATES as readonly string[]).includes(s) ? 'supported' : 'unsupported';
  if (s.toUpperCase() === BLOCKED_US_STATE) return 'blocked';
  return (SUPPORTED_US_STATES as readonly string[]).includes(s.toUpperCase()) ? 'supported' : 'unsupported';
}

export const NOT_SUPPORTED_YET = 'Not supported yet';
export const NC_MESSAGE =
  'Baseline does not generate a lease for North Carolina yet. North Carolina has its own rules for document tools (G.S. 84-2.2). The notes below are information only.';

// ---------------------------------------------------------------------------------------------------------
// Dates, numbers
// ---------------------------------------------------------------------------------------------------------

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function parseIsoDate(iso: string | undefined): { y: number; m: number; d: number } | null {
  const hit = /^(\d{4})-(\d{2})-(\d{2})$/.exec((iso ?? '').trim());
  if (!hit) return null;
  const y = Number(hit[1]);
  const m = Number(hit[2]);
  const d = Number(hit[3]);
  const probe = new Date(Date.UTC(y, m - 1, d));
  if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== m - 1 || probe.getUTCDate() !== d) return null;
  return { y, m, d };
}

/** "20 December 2026" in India, "December 20, 2026" in the US. Pure: no time zone involved. */
export function formatLongDate(iso: string, country: Country): string {
  const p = parseIsoDate(iso);
  if (!p) return iso;
  const month = MONTHS[p.m - 1] ?? '';
  return country === 'US' ? `${month} ${p.d}, ${p.y}` : `${p.d} ${month} ${p.y}`;
}

/** Whole months from start to the day after end, rounded up. 1 Jan to 30 Nov is 11. Null when the dates are unusable. */
export function termMonths(startIso: string | undefined, endIso: string | undefined): number | null {
  const a = parseIsoDate(startIso);
  const b = parseIsoDate(endIso);
  if (!a || !b) return null;
  const endExclusive = Date.UTC(b.y, b.m - 1, b.d + 1);
  if (Date.UTC(b.y, b.m - 1, b.d) <= Date.UTC(a.y, a.m - 1, a.d)) return null;
  const anchor = (n: number) => Date.UTC(a.y, a.m - 1 + n, a.d);
  // The smallest whole number of months that reaches the day after the end date.
  let n = (b.y - a.y) * 12 + (b.m - a.m);
  while (anchor(n) < endExclusive) n += 1;
  while (n > 1 && anchor(n - 1) >= endExclusive) n -= 1;
  return Math.max(1, n);
}

/**
 * The number of months when the term (start to end, both days included) is exactly that many, else null.
 * A start day that a later month lacks (31 January) counts to that month's last day.
 */
export function wholeMonths(startIso: string | undefined, endIso: string | undefined): number | null {
  const a = parseIsoDate(startIso);
  const b = parseIsoDate(endIso);
  if (!a || !b) return null;
  const endExclusive = new Date(Date.UTC(b.y, b.m - 1, b.d + 1));
  const n = (endExclusive.getUTCFullYear() - a.y) * 12 + (endExclusive.getUTCMonth() - (a.m - 1));
  const lastDay = new Date(Date.UTC(a.y, a.m + n, 0)).getUTCDate();
  return n >= 1 && endExclusive.getTime() === Date.UTC(a.y, a.m - 1 + n, Math.min(a.d, lastDay)) ? n : null;
}

/** Plain digits, US grouping (125,000) or Indian grouping (1,25,000), with up to two decimals. */
const AMOUNT = /^(\d+|[1-9]\d{0,2}(,\d{3})+|[1-9]\d?(,\d{2})*,\d{3})(\.\d{1,2})?$/;

/** 25000, "25,000" and "25000.50" parse; "12,50" and anything else is null. */
export function parseAmount(text: string | undefined): number | null {
  const t = (text ?? '').trim();
  if (!AMOUNT.test(t)) return null;
  const n = Number(t.replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
}

export function formatAmount(n: number, country: Country): string {
  const digits = Number.isInteger(n) ? 0 : 2;
  return new Intl.NumberFormat(country === 'US' ? 'en-US' : 'en-IN', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n);
}

/** A whole number as the text a form field holds. */
const wholeNumber = (text: string | undefined, min: number, max: number): number | null => {
  const t = (text ?? '').trim();
  if (!/^\d{1,4}$/.test(t)) return null;
  const n = Number(t);
  return n >= min && n <= max ? n : null;
};

// ---------------------------------------------------------------------------------------------------------
// Which fields exist, and what each one needs
// ---------------------------------------------------------------------------------------------------------

type FieldKind = 'text' | 'date' | 'money' | 'int' | 'percent';
interface FieldRule { label: string; kind: FieldKind; min?: number; max?: number }

/** Placeholders the landlord fills in. `term_months`, `state` and `registration_sentence` are computed. */
export const FIELD_RULES: Record<Exclude<PlaceholderKey, 'term_months' | 'state' | 'registration_sentence'>, FieldRule> = {
  agreement_date: { label: 'Agreement date', kind: 'date' },
  city: { label: 'City', kind: 'text' },
  landlord_name: { label: "Landlord's name", kind: 'text' },
  landlord_address: { label: "Landlord's address", kind: 'text' },
  tenant_name: { label: "Tenant's name", kind: 'text' },
  tenant_address: { label: "Tenant's address", kind: 'text' },
  property_address: { label: 'Property address', kind: 'text' },
  start_date: { label: 'Start date', kind: 'date' },
  end_date: { label: 'End date', kind: 'date' },
  rent_amount: { label: 'Monthly rent', kind: 'money' },
  rent_due_day: { label: 'Rent due day', kind: 'int', min: 1, max: 31 },
  payment_mode: { label: 'How rent is paid', kind: 'text' },
  deposit_amount: { label: 'Security deposit', kind: 'money' },
  escalation_percent: { label: 'Rent increase on renewal (percent)', kind: 'percent' },
  other_tenant_charges: { label: "Other charges the Tenant pays", kind: 'text' },
  landlord_charges: { label: 'Other charges the Landlord pays', kind: 'text' },
  occupant_names: { label: 'Who will live there', kind: 'text' },
  landlord_repairs: { label: 'Repairs the Landlord handles', kind: 'text' },
  tenant_repairs: { label: 'Repairs the Tenant handles', kind: 'text' },
  entry_notice_hours: { label: 'Entry notice (hours)', kind: 'int', min: 1, max: 168 },
  notice_days: { label: 'Notice to end (days)', kind: 'int', min: 1, max: 365 },
  lock_in_months: { label: 'Lock-in (months)', kind: 'int', min: 1, max: 120 },
  overstay_daily_charge: { label: 'Charge per day of overstay', kind: 'money' },
  cost_bearer: { label: 'Who pays stamp duty and registration', kind: 'text' },
  inspection_date: { label: 'Move-in walkthrough date', kind: 'date' },
  inspection_report_id: { label: 'Move-in report reference', kind: 'text' },
  grace_days: { label: 'Late fee grace period (days)', kind: 'int', min: 0, max: 60 },
  late_fee: { label: 'Late fee', kind: 'money' },
  tenant_utilities: { label: 'Utilities the Tenant pays', kind: 'text' },
  landlord_utilities: { label: 'Utilities the Landlord pays', kind: 'text' },
  pet_policy: { label: 'Pets', kind: 'text' },
  smoking_policy: { label: 'Smoking', kind: 'text' },
  early_termination_fee: { label: 'Early termination fee', kind: 'money' },
  owner_name: { label: "Owner's name", kind: 'text' },
  owner_address: { label: "Owner's address", kind: 'text' },
  agent_name: { label: "Manager's name", kind: 'text' },
  agent_address: { label: "Manager's address", kind: 'text' },
};

type FieldKey = keyof typeof FIELD_RULES;
const isFieldKey = (k: string): k is FieldKey => k in FIELD_RULES;

/** Fields that fall back to the landlord's own details when left empty (the owner and manager of a self-managed home). */
const FALLBACK: Partial<Record<FieldKey, FieldKey>> = {
  owner_name: 'landlord_name', owner_address: 'landlord_address', agent_name: 'landlord_name', agent_address: 'landlord_address',
};

/** Used when the move-in walkthrough is not recorded yet. The draft says so, and the checklist tells the landlord to attach it. */
export const PENDING_INSPECTION_DATE = 'the date of the move-in walkthrough';
export const PENDING_INSPECTION_REF = 'to be added when the walkthrough is recorded';

const PLACEHOLDER = /\{\{\s*([a-z_]+)\s*\}\}/g;

export function placeholdersIn(text: string): PlaceholderKey[] {
  return [...text.matchAll(PLACEHOLDER)].map((m) => m[1] as PlaceholderKey);
}

/** The clauses that go into this draft: optional ones only when switched on; the lead clause unless the home is known to be newer. */
export function includedClauses(input: Pick<AgreementInput, 'country' | 'optional' | 'builtBefore1978'>): ClauseDef[] {
  const all = input.country === 'IN' ? INDIA_CLAUSES : US_CLAUSES;
  return all.filter((c) => {
    if (c.optional && !input.optional[c.id as OptionalClauseId]) return false;
    if (c.onlyIfPre1978 && input.builtBefore1978 === 'no') return false;
    return true;
  });
}

/** The fields the included clauses need, in order of first use. */
export function requiredFields(input: Pick<AgreementInput, 'country' | 'optional' | 'builtBefore1978'>): FieldKey[] {
  const seen = new Set<FieldKey>();
  for (const c of includedClauses(input)) {
    for (const k of placeholdersIn(c.text)) if (isFieldKey(k)) seen.add(k);
  }
  // Dates feed term_months, so they are needed in both countries even if a clause is edited away.
  seen.add('start_date');
  seen.add('end_date');
  return [...seen];
}

// Fields that have a built-in way to be filled without the landlord typing them.
const optionalFields: ReadonlySet<FieldKey> = new Set(['inspection_date', 'inspection_report_id', 'owner_name', 'owner_address', 'agent_name', 'agent_address']);

export type FieldErrors = Partial<Record<FieldKey | 'state' | 'dates', string>>;

/** An invite email stands in for the tenant's name until they join. It is never a legal name. */
export const looksLikeEmail = (text: string): boolean => /[^\s@]+@[^\s@]+/.test(text);
const NAME_FIELDS: ReadonlySet<FieldKey> = new Set(['landlord_name', 'tenant_name', 'owner_name', 'agent_name']);

function fieldError(key: FieldKey, raw: string): string | null {
  const rule = FIELD_RULES[key];
  const v = raw.trim();
  if (!v) return `${rule.label}: fill this in.`;
  if (v.includes('{{') || v.includes('}}')) return `${rule.label}: remove the curly brackets.`;
  if (NAME_FIELDS.has(key) && looksLikeEmail(v)) return `${rule.label}: enter the legal name, not an email address.`;
  switch (rule.kind) {
    case 'text':
      return v.length > 400 ? `${rule.label}: keep it under 400 characters.` : null;
    case 'date':
      return parseIsoDate(v) ? null : `${rule.label}: choose a valid date.`;
    case 'money':
      return (parseAmount(v) ?? 0) > 0 ? null : `${rule.label}: enter an amount above zero, for example 25000.`;
    case 'int':
      return wholeNumber(v, rule.min ?? 0, rule.max ?? 9999) === null ? `${rule.label}: enter a whole number from ${rule.min ?? 0} to ${rule.max ?? 9999}.` : null;
    case 'percent': {
      const n = Number(v);
      return /^\d+(\.\d{1,2})?$/.test(v) && n >= 0 && n <= 100 ? null : `${rule.label}: enter a number from 0 to 100.`;
    }
  }
}

/** Checks the place and every field the draft needs. Nothing here compares a value with a legal limit. */
export function validateAgreement(input: AgreementInput): { ok: true } | { ok: false; errors: FieldErrors } {
  const errors: FieldErrors = {};
  const status = supportStatus(input.country, input.state);
  if (status !== 'supported') errors.state = status === 'blocked' ? NC_MESSAGE : NOT_SUPPORTED_YET;
  for (const key of requiredFields(input)) {
    const raw = input.values[key] ?? '';
    // These fall back to a built-in value (the landlord's own details, or "to be added"), so empty is fine.
    if (!raw.trim() && optionalFields.has(key)) continue;
    const msg = fieldError(key, raw);
    if (msg) errors[key] = msg;
  }
  const a = parseIsoDate(input.values.start_date);
  const b = parseIsoDate(input.values.end_date);
  if (a && b && termMonths(input.values.start_date, input.values.end_date) === null) errors.dates = 'The end date must be after the start date.';
  return Object.keys(errors).length === 0 ? { ok: true } : { ok: false, errors };
}

// ---------------------------------------------------------------------------------------------------------
// Wording for a leave and licence
// ---------------------------------------------------------------------------------------------------------

/** Landlord/Tenant/rent/tenancy become Licensor/Licensee/licence fee/licence. Applied to the template, never to what the user typed. */
export function toLicenceWording(text: string): string {
  return text
    .replace('The Landlord lets, and the Tenant takes, the residential premises', 'The Licensor permits the Licensee to occupy the residential premises')
    .replace(/\bLandlord\b/g, 'Licensor')
    .replace(/\bTenant\b/g, 'Licensee')
    .replace(/\bRent\b/g, 'Licence fee')
    .replace(/\brent\b(?! authorit)/g, 'licence fee')
    .replace(/\btenancy\b/g, 'licence');
}

// ---------------------------------------------------------------------------------------------------------
// Filling
// ---------------------------------------------------------------------------------------------------------

/** Replaces every {{key}} from `values`. Keys with no non-empty value are listed in `missing` and left in place. */
export function fillTemplate(
  text: string,
  values: Partial<Record<string, string>>,
  allowEmpty: ReadonlySet<string> = new Set(),
): { text: string; missing: string[] } {
  const missing = new Set<string>();
  const out = text.replace(PLACEHOLDER, (whole, key: string) => {
    const v = values[key];
    if (v === undefined || (v.trim() === '' && !allowEmpty.has(key))) {
      missing.add(key);
      return whole;
    }
    return v;
  });
  return { text: out.replace(/ {2,}/g, ' ').trim(), missing: [...missing] };
}

/**
 * True when the end date is later than the same date one year after the start (Registration Act s. 17(1)(d),
 * "exceeding one year"). 1 January to 1 January is not; 1 January to 2 January of the next year is.
 */
export function exceedsOneYear(startIso: string | undefined, endIso: string | undefined): boolean {
  const a = parseIsoDate(startIso);
  const b = parseIsoDate(endIso);
  if (!a || !b) return false;
  const lastDay = new Date(Date.UTC(a.y + 1, a.m, 0)).getUTCDate();
  return Date.UTC(b.y, b.m - 1, b.d) > Date.UTC(a.y + 1, a.m - 1, Math.min(a.d, lastDay));
}

function registrationSentence(input: AgreementInput): string {
  const licence = input.indiaKind === 'LEAVE_AND_LICENCE';
  const landlord = licence ? 'Licensor' : 'Landlord';
  if (input.state === 'Maharashtra') return `The ${landlord} will register it under the Registration Act 1908.`;
  if (exceedsOneYear(input.values.start_date, input.values.end_date)) return 'The parties will register it under the Registration Act 1908.';
  return 'Registration is optional because the term is not more than one year.';
}

/** The text each placeholder takes in the draft. Dates and amounts are formatted for the market. */
function resolveValues(input: AgreementInput): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, rule] of Object.entries(FIELD_RULES)) {
    const key = k as FieldKey;
    let raw = (input.values[key] ?? '').trim();
    if (!raw && FALLBACK[key]) raw = (input.values[FALLBACK[key]!] ?? '').trim();
    if (!raw && key === 'inspection_date') raw = PENDING_INSPECTION_DATE;
    else if (!raw && key === 'inspection_report_id') raw = PENDING_INSPECTION_REF;
    else if (rule.kind === 'date' && raw) raw = formatLongDate(raw, input.country);
    else if (rule.kind === 'money' && raw) raw = formatAmount(parseAmount(raw) ?? 0, input.country);
    out[key] = raw;
  }
  out.state = input.country === 'IN' ? input.state : (STATE_NOTES[input.state as keyof typeof STATE_NOTES]?.name ?? input.state);
  out.registration_sentence = input.country === 'IN' ? registrationSentence(input) : '';
  return out;
}

export interface DraftClause {
  /** 1, 2, 3 in the printed draft. */
  n: number;
  /** The research id, kept as the source key. */
  id: string;
  heading: string;
  text: string;
  source: string;
  tag: SourceTag;
  optional: boolean;
  /** Present on Model Tenancy Act pre-fills. */
  mtaTag?: string;
  note?: string;
}

export interface AgreementDraft {
  kind: DocKind;
  title: string;
  /** On every page of the printed draft and at the top of the .txt. */
  header: string;
  country: Country;
  state: string;
  stateName: string;
  clauses: DraftClause[];
  /** Annexure B (India) or Exhibit A (US): the move-in condition report. */
  moveInAnnex: { title: string; text: string };
  /** India only: Annexure A, the fixtures list the parties complete by hand. */
  fixturesAnnex: { title: string; text: string } | null;
  checklist: ChecklistItem[];
  /** US only: the per-state notes (and the always-on federal lead note). */
  stateNote: StateNote | null;
  /** India: what we can say about stamp duty and fees for this state. */
  feesNote: string;
  /** Where the stamp duty rate was read. Null for Delhi (no figure is shown) and the US. */
  stampSource: { label: string; url: string } | null;
  warnings: string[];
  disclaimer: string;
  signingNote: string;
  legend: string;
  /** The whole draft as plain text, for "Download .txt". */
  text: string;
}

export type BuildResult =
  | { ok: true; draft: AgreementDraft }
  | { ok: false; reason: 'NC_BLOCKED' | 'NOT_SUPPORTED' | 'INVALID'; message: string; errors: FieldErrors };

/**
 * Validates and builds the draft. Refuses unsupported places and North Carolina whatever else is true of the
 * input. Never invents a value: every placeholder comes from the landlord's entries or a computed date count.
 */
export function buildAgreement(raw: AgreementInput): BuildResult {
  const input: AgreementInput = { ...raw, state: raw.country === 'US' ? raw.state.trim().toUpperCase() : raw.state.trim() };
  const status = supportStatus(input.country, input.state);
  if (status === 'blocked') return { ok: false, reason: 'NC_BLOCKED', message: NC_MESSAGE, errors: { state: NC_MESSAGE } };
  if (status === 'unsupported') return { ok: false, reason: 'NOT_SUPPORTED', message: NOT_SUPPORTED_YET, errors: { state: NOT_SUPPORTED_YET } };
  const check = validateAgreement(input);
  if (!check.ok) return { ok: false, reason: 'INVALID', message: 'Fill in the highlighted fields.', errors: check.errors };

  const values = resolveValues(input);
  const licence = input.country === 'IN' && input.indiaKind === 'LEAVE_AND_LICENCE';
  const pendingReport = !(input.values.inspection_date ?? '').trim() || !(input.values.inspection_report_id ?? '').trim();
  const clauses: DraftClause[] = [];
  const stillMissing = new Set<string>();
  const exactMonths = wholeMonths(input.values.start_date, input.values.end_date);
  if (exactMonths !== null) values.term_months = `${exactMonths} ${exactMonths === 1 ? 'month' : 'months'}`;
  for (const [i, def] of includedClauses(input).entries()) {
    let source = pendingReport && def.pendingText ? def.pendingText : def.text;
    if (exactMonths === null && def.partMonthText) source = def.partMonthText;
    const template = licence ? toLicenceWording(source) : source;
    const filled = fillTemplate(template, values, new Set(['registration_sentence']));
    filled.missing.forEach((m) => stillMissing.add(m));
    const clause: DraftClause = {
      n: i + 1, id: def.id, heading: licence ? toLicenceWording(def.heading) : def.heading, text: filled.text,
      source: def.source, tag: def.tag, optional: !!def.optional,
    };
    if (def.mta) {
      if (isMtaValue(input, def.id === 'A6' ? 'deposit_amount' : 'entry_notice_hours')) clause.mtaTag = MTA_TAG;
      else if (def.id === 'A12') {
        // The notice period is the landlord's own, so the line must not cite the Act for it.
        // A6 keeps s. 11(2): it supports the refund and deduction wording, whatever the amount.
        clause.source = '[P].';
        clause.tag = 'P';
      }
    }
    if (def.note) clause.note = def.note;
    clauses.push(clause);
  }
  // Cannot happen after validation; kept so a future clause edit that adds a field fails loudly rather than printing "{{x}}".
  if (stillMissing.size > 0) {
    const message = `Missing: ${[...stillMissing].join(', ')}`;
    return { ok: false, reason: 'INVALID', message, errors: {} };
  }

  const india = input.country === 'IN';
  const annexName = india ? 'Annexure B' : 'Exhibit A';
  const pending = pendingReport;
  const warnings: string[] = [];
  if (pending) warnings.push('The move-in walkthrough is not recorded in Baseline yet. Record it and fill in its date and reference before anyone signs.');
  if (input.country === 'US' && input.builtBefore1978 === 'unknown') warnings.push('You answered "don\'t know" for the year built, so the lead-based paint clause is included.');

  const stateName = values.state ?? input.state;
  const kind: DocKind = india ? input.indiaKind : 'US_LEASE';
  const title = india
    ? `${licence ? 'Leave and Licence Agreement' : 'Rent Agreement'} (Draft)`
    : `Residential Lease, ${stateName} (Draft)`;
  const stateNote = !india ? (STATE_NOTES[input.state.toUpperCase() as keyof typeof STATE_NOTES] ?? null) : null;
  const feesNote = !india
    ? ''
    : input.state === 'Delhi'
      ? `Stamp duty and registration fees: ${SUB_REGISTRAR_NOTE}.`
      : `Stamp duty and registration fees: see the first checklist step for the rate we last checked on ${CHECKED_ON}, and confirm it on your state's portal.`;

  const moveInText = `${values.inspection_date === PENDING_INSPECTION_DATE ? 'Date of the walkthrough: to be added.' : `Recorded on ${values.inspection_date}.`} Baseline move-in report reference: ${values.inspection_report_id}. This ${annexName.toLowerCase()} refers to the Baseline move-in inspection of the Premises. Attach the report printed or exported from Baseline, with its photographs, and have both parties initial it.`;
  const draftBase: Omit<AgreementDraft, 'text'> = {
    kind, title, header: DRAFT_SHORT, country: input.country, state: input.state, stateName, clauses,
    moveInAnnex: { title: `${annexName}: Move-in condition report`, text: moveInText },
    fixturesAnnex: india ? { title: 'Annexure A: Fixtures and fittings', text: 'List the fixtures and fittings handed over (the parties complete this by hand before signing).' } : null,
    checklist: india ? indiaChecklist(input.state as IndiaState, exceedsOneYear(input.values.start_date, input.values.end_date)) : [...US_CHECKLIST],
    stateNote, feesNote, warnings,
    stampSource: input.state === 'Karnataka' || input.state === 'Maharashtra' ? INDIA_STAMP_SOURCES[input.state] : null,
    disclaimer: india ? DISCLAIMER_LONG_IN : DISCLAIMER_LONG_US,
    signingNote: SIGNING_NOTE, legend: TAG_LEGEND,
  };
  return { ok: true, draft: { ...draftBase, text: renderDraftText(draftBase) } };
}

// ---------------------------------------------------------------------------------------------------------
// Plain text
// ---------------------------------------------------------------------------------------------------------

/** The draft as plain text. The short disclaimer opens and closes it, and the long one sits at the end. */
export function renderDraftText(d: Omit<AgreementDraft, 'text'>): string {
  const L: string[] = [];
  const rule = '-'.repeat(60);
  L.push(d.header, '', d.title.toUpperCase(), rule, '');
  for (const c of d.clauses) {
    L.push(`${c.n}. ${c.heading}`, c.text);
    if (c.mtaTag) L.push(`[${c.mtaTag}]`);
    L.push(`(Source: ${c.source})`, '');
  }
  if (d.fixturesAnnex) L.push(d.fixturesAnnex.title, d.fixturesAnnex.text, '');
  L.push(d.moveInAnnex.title, d.moveInAnnex.text, '');
  if (d.warnings.length) L.push('Before you sign', ...d.warnings.map((w) => `- ${w}`), '');
  L.push(rule, 'AFTER SIGNING: CHECKLIST');
  for (const s of d.checklist) {
    L.push(`${s.id}. ${s.step} (${s.source})`);
    if (s.url && !s.source.includes(s.url)) L.push(`   Link: ${s.url}`);
  }
  L.push('');
  if (d.country === 'IN') {
    L.push(d.feesNote);
    if (d.stampSource) L.push(`Source: ${d.stampSource.label}: ${d.stampSource.url}`);
    L.push('');
  }
  if (d.stateNote) {
    const n = d.stateNote;
    L.push(`STATE NOTES: ${n.name}`, n.notes, `Attach or copy from the official source: ${n.attach}`, `Check locally: ${n.check}`, FEDERAL_LEAD_NOTE, STATE_NOTES_RULE, '');
  }
  L.push(rule, d.signingNote, d.legend, `Facts last checked ${CHECKED_ON}.`, '', d.disclaimer, '', d.header, '');
  return L.join('\n');
}

export function agreementFileName(d: Pick<AgreementDraft, 'kind' | 'stateName'>): string {
  const slug = `${d.kind === 'US_LEASE' ? 'lease' : d.kind === 'LEAVE_AND_LICENCE' ? 'leave-and-licence' : 'rent-agreement'}-${d.stateName}`
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return `draft-${slug}.txt`;
}

// ---------------------------------------------------------------------------------------------------------
// Starting values from a tenancy
// ---------------------------------------------------------------------------------------------------------

const INDIA_CITY_HINTS: readonly { re: RegExp; state: IndiaState; city: string }[] = [
  { re: /\b(bengaluru|bangalore)\b/i, state: 'Karnataka', city: 'Bengaluru' },
  { re: /\bmumbai\b/i, state: 'Maharashtra', city: 'Mumbai' },
  { re: /\bpune\b/i, state: 'Maharashtra', city: 'Pune' },
  { re: /\bdelhi\b/i, state: 'Delhi', city: 'Delhi' },
];

/** A guess at the state and city from the address. Only a starting point; the form says so. */
export function guessIndiaPlace(address: string): { state: IndiaState; city: string } | null {
  const hit = INDIA_CITY_HINTS.find((h) => h.re.test(address));
  return hit ? { state: hit.state, city: hit.city } : null;
}

export function todayIso(now: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

const majorUnits = (cents: number) => (cents / 100).toFixed(cents % 100 === 0 ? 0 : 2);

/**
 * What the form starts with, from the tenancy: parties, address, deposit, country and state, and the move-in report
 * when it is on record. Rent, dates and the other terms are not stored on a tenancy, so the landlord enters them.
 * India gets the Model Tenancy Act default for entry notice (24 hours), tagged in the form and the draft.
 */
export function initialInput(t: Tenancy, landlordName: string, today: string = todayIso()): AgreementInput {
  const india = t.country === 'IN';
  const moveIn = t.inspections.find((i) => i.kind === 'MOVE_IN');
  const guess = india ? guessIndiaPlace(t.address) : null;
  const values: Values = {
    agreement_date: today,
    landlord_name: looksLikeEmail(landlordName) ? '' : landlordName,
    tenant_name: looksLikeEmail(t.tenantName) ? '' : t.tenantName,
    property_address: t.unit ? `${t.unit}, ${t.address}` : t.address,
    deposit_amount: t.depositCents > 0 ? majorUnits(t.depositCents) : '',
    rent_due_day: india ? '5' : '1',
    payment_mode: india ? 'bank transfer or UPI' : 'bank transfer',
  };
  if (moveIn?.capturedAt) {
    values.inspection_report_id = moveIn.id;
    values.inspection_date = todayIso(new Date(moveIn.capturedAt));
  }
  if (india) {
    values.entry_notice_hours = MTA_ENTRY_NOTICE_HOURS;
    values.other_tenant_charges = 'any other charges the parties agree in writing';
    values.landlord_charges = 'any other charges the parties agree in writing';
    values.landlord_repairs = 'any repairs the parties agree in writing';
    values.tenant_repairs = 'any repairs the parties agree in writing';
    if (guess) values.city = guess.city;
  }
  const state = india ? (guess?.state ?? '') : (t.state ?? '');
  const kind: IndiaKind = state === 'Maharashtra' ? 'LEAVE_AND_LICENCE' : 'RENT_AGREEMENT';
  return { country: t.country, state, indiaKind: kind, builtBefore1978: 'unknown', optional: {}, depositIsOwn: t.depositCents > 0, values };
}

// ---------------------------------------------------------------------------------------------------------
// Model Tenancy Act hints (suggestions, never limits)
// ---------------------------------------------------------------------------------------------------------

/** Two months' rent, as the text a field holds. Null while the rent is empty or invalid. */
export function suggestedDeposit(rentText: string | undefined): string | null {
  const rent = parseAmount(rentText);
  if (rent === null || rent <= 0) return null;
  const v = rent * MTA_DEPOSIT_MONTHS;
  return Number.isInteger(v) ? String(v) : v.toFixed(2);
}

/** True while an India field still holds the Model Tenancy Act figure, which is when it carries the tag. */
export function isMtaValue(input: AgreementInput, key: 'deposit_amount' | 'entry_notice_hours'): boolean {
  if (input.country !== 'IN') return false;
  const value = (input.values[key] ?? '').trim();
  if (key === 'entry_notice_hours') return value === MTA_ENTRY_NOTICE_HOURS;
  const suggested = suggestedDeposit(input.values.rent_amount);
  return !input.depositIsOwn && suggested !== null && parseAmount(value) === Number(suggested);
}

/** True when the deposit is more than two months' rent. Only a hint in the form; it never blocks. */
export function depositAboveSuggestion(rentText: string | undefined, depositText: string | undefined): boolean {
  const rent = parseAmount(rentText);
  const dep = parseAmount(depositText);
  return rent !== null && dep !== null && rent > 0 && dep > rent * MTA_DEPOSIT_MONTHS;
}
