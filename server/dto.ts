// Row to response mappers. The response shapes match the `Api` interface in src/lib/api.ts, so the browser
// adapter returns them as they are. This file is the ONE place that decides what a tenant may see, so the
// stripping rules sit together:
//   - a tenant never gets triage.assessment (cause, fix, price estimate);
//   - a fixer is only ever a name and a trade (the events table has no phone to leak);
//   - a report holds confirmed items only, and the AI's original text only on a disputed item.
import { CATEGORY_LABEL, type Assessment, type TriageResult } from '../src/lib/triage';
import type {
  Caller, FindingRow, InspectionRow, IssueEventRow, IssueRow, Role, TenancyRow,
} from './types';

export interface InspectionDto {
  id: string;
  kind: 'MOVE_IN' | 'MOVE_OUT';
  capturedAt: string | null;
  frameCount: number;
  rooms: string[];
}

export interface TenancyDto {
  id: string;
  address: string;
  unit: string;
  tenantName: string;
  depositCents: number;
  currency: 'INR' | 'USD';
  country: 'IN' | 'US';
  state: string | null;
  status: TenancyRow['status'];
  inspections: InspectionDto[];
}

export const inspectionDto = (i: InspectionRow): InspectionDto => ({
  id: i.id, kind: i.kind, capturedAt: i.captured_at, frameCount: i.frame_count, rooms: [...i.rooms],
});

export const tenancyDto = (t: TenancyRow, inspections: InspectionRow[]): TenancyDto => ({
  id: t.id,
  address: t.address,
  unit: t.unit,
  // The invited email until the tenant has joined and given their name.
  tenantName: t.tenant_name ?? t.tenant_email,
  depositCents: t.deposit_minor,
  currency: t.currency,
  country: t.country,
  state: t.state,
  status: t.status,
  inspections: inspections.map(inspectionDto),
});

export type IssueEventDto = {
  id: string;
  at: string;
  by: Role;
  byName: string;
} & (
  | { kind: 'REPORTED' }
  | { kind: 'STATUS'; status: IssueRow['status']; note: string | null; fixer: { name: string; trade: IssueEventRow['fixer_trade'] } | null }
  | { kind: 'MESSAGE'; text: string }
);

export function eventDto(e: IssueEventRow): IssueEventDto {
  const base = { id: e.id, at: e.created_at, by: e.by_role, byName: e.by_name };
  if (e.kind === 'MESSAGE') return { ...base, kind: 'MESSAGE', text: e.body ?? '' };
  if (e.kind === 'STATUS') {
    return {
      ...base,
      kind: 'STATUS',
      status: e.status ?? 'NEW',
      note: e.note,
      fixer: e.fixer_name ? { name: e.fixer_name, trade: e.fixer_trade } : null,
    };
  }
  return { ...base, kind: 'REPORTED' };
}

export type TriageDto = Omit<TriageResult, 'assessment'> & { assessment: Assessment | null };

/**
 * The landlord gets the whole triage. A tenant gets it with the assessment removed AND with no model-written text
 * at all: `summary` is replaced by a line the server builds from the category and urgency (both fixed lists), so
 * nothing a model said, or was tricked into saying, can reach a tenant.
 */
export function triageFor(role: Role, t: TriageResult): TriageDto {
  const { assessment, ...rest } = t;
  if (role === 'landlord') return { ...rest, assessment };
  const urgent = t.urgency === 'EMERGENCY' ? ' It looks urgent, so your landlord has been marked to see it first.' : '';
  return { ...rest, summary: `${CATEGORY_LABEL[t.category]} problem reported.${urgent}`, assessment: null };
}

export interface IssueDto {
  id: string;
  tenancyId: string;
  room: string;
  title: string;
  description: string;
  /** A short-lived URL for the photo, or null. */
  photo: string | null;
  createdAt: string;
  status: IssueRow['status'];
  reporterId: string;
  triage: TriageDto;
  readByLandlord: boolean;
  readByTenant: boolean;
  events: IssueEventDto[];
}

export function issueDto(caller: Pick<Caller, 'role'>, i: IssueRow, events: IssueEventRow[], photoUrl: string | null): IssueDto {
  return {
    id: i.id,
    tenancyId: i.tenancy_id,
    room: i.room,
    title: i.title,
    description: i.description,
    photo: photoUrl,
    createdAt: i.created_at,
    status: i.status,
    reporterId: i.reporter_id,
    triage: triageFor(caller.role, i.triage),
    readByLandlord: i.read_by_landlord,
    readByTenant: i.read_by_tenant,
    events: events
      .filter((e) => e.issue_id === i.id)
      .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))
      .map(eventDto),
  };
}

export interface ReportItemDto {
  id: string;
  status: 'CONFIRMED';
  room: string;
  feature: string;
  scene: FindingRow['scene'];
  moveInAt: string;
  moveOutAt: string;
  priceLabel: string;
  amountCents: number;
  disputed: boolean;
  disputeReason: string | null;
  aiOriginal: FindingRow['ai_original'] | null;
}

export const reportItemDto = (f: FindingRow): ReportItemDto => ({
  id: f.id,
  status: 'CONFIRMED',
  room: f.room,
  feature: f.feature,
  scene: f.scene,
  moveInAt: f.move_in_at,
  moveOutAt: f.move_out_at,
  priceLabel: f.price_label ?? '',
  amountCents: f.amount_minor,
  disputed: f.dispute_reason !== null,
  disputeReason: f.dispute_reason,
  // The AI's first suggestion is shown only on an item the tenant disputes.
  aiOriginal: f.dispute_reason !== null ? { ...f.ai_original } : null,
});

export interface FindingDto {
  id: string;
  tenancyId: string;
  room: string;
  feature: string;
  verdict: FindingRow['verdict'];
  reason: string;
  confidence: number;
  status: FindingRow['status'];
  priceItemId: string | null;
  amountCents: number;
  moveInAt: string;
  moveOutAt: string;
  scene: FindingRow['scene'];
  disputed: boolean;
}

/** Landlord-only shape. */
export const findingDto = (f: FindingRow): FindingDto => ({
  id: f.id,
  tenancyId: f.tenancy_id,
  room: f.room,
  feature: f.feature,
  verdict: f.verdict,
  reason: f.reason,
  confidence: f.confidence,
  status: f.status,
  priceItemId: f.price_item_id,
  amountCents: f.amount_minor,
  moveInAt: f.move_in_at,
  moveOutAt: f.move_out_at,
  scene: f.scene,
  disputed: f.dispute_reason !== null,
});
