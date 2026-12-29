import { Check, CircleDot, Clock, Siren, TriangleAlert, type LucideIcon } from 'lucide-react';
import type { Country, Issue, IssueEvent, IssueStatus, Trade } from '../../lib/api';
import { localeFor } from '../../lib/format';
import { CATEGORY_LABEL, TRADE_LABEL, URGENCY_LABEL, URGENCY_RANK, callPhrase, type IssueCategory, type Urgency } from '../../lib/triage';

export const STATUS_LABEL: Record<IssueStatus, string> = {
  NEW: 'New',
  ACKNOWLEDGED: 'Acknowledged',
  FIXER_CALLED: 'Fixer called',
  RESOLVED: 'Resolved',
};

/** What the tenant is told each status means. */
export const STATUS_HINT: Record<IssueStatus, string> = {
  NEW: 'Sent to your landlord. They have not opened it yet.',
  ACKNOWLEDGED: 'Your landlord has seen this and is arranging a fix.',
  FIXER_CALLED: 'Your landlord has called someone to fix it.',
  RESOLVED: 'Marked as fixed.',
};

const URGENCY_CLASS: Record<Urgency, string> = { EMERGENCY: 'badge--danger', SOON: 'badge--warn', ROUTINE: 'badge--ok' };
const URGENCY_ICON: Record<Urgency, LucideIcon> = { EMERGENCY: Siren, SOON: TriangleAlert, ROUTINE: Clock };

/** Red, amber or green with an icon and the word, so colour is never the only signal. */
export function UrgencyBadge({ urgency }: { urgency: Urgency }) {
  const Icon = URGENCY_ICON[urgency];
  return (
    <span className={`badge ${URGENCY_CLASS[urgency]}`}>
      <Icon size={14} strokeWidth={2} aria-hidden="true" /> {URGENCY_LABEL[urgency]}
    </span>
  );
}

export function StatusChip({ status }: { status: IssueStatus }) {
  const Icon = status === 'RESOLVED' ? Check : CircleDot;
  return (
    <span className={`badge ${status === 'NEW' ? 'badge--info' : 'badge--neutral'}`}>
      <Icon size={14} strokeWidth={2} aria-hidden="true" /> {STATUS_LABEL[status]}
    </span>
  );
}

export function CategoryChip({ category }: { category: IssueCategory }) {
  return <span className="badge badge--neutral">{CATEGORY_LABEL[category]}</span>;
}

/** "Auto-triage: Electrical · Emergency · Call an electrician". Landlord's view of the triage. */
export function triageLine(t: Pick<Issue['triage'], 'category' | 'urgency' | 'trade'>): string {
  return `${CATEGORY_LABEL[t.category]} · ${URGENCY_LABEL[t.urgency]} · Call ${callPhrase(t.trade)}`;
}

export const tradeName = (t: Issue['triage']['trade']) => TRADE_LABEL[t];

export const isOpen = (i: Pick<Issue, 'status'>) => i.status !== 'RESOLVED';

/** Most urgent first, then newest. */
export function byUrgencyThenDate(a: Issue, b: Issue): number {
  return URGENCY_RANK[a.triage.urgency] - URGENCY_RANK[b.triage.urgency] || b.createdAt.localeCompare(a.createdAt);
}

/** Date and time without a zone label, for lists. */
export function when(iso: string, market?: Country): string {
  return new Intl.DateTimeFormat(localeFor(market), { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(iso));
}

/** "just now", "5 minutes ago", "yesterday", "3 days ago"; older than a month falls back to the date. */
export function relativeTime(iso: string, now: number = Date.now(), market?: Country): string {
  const diff = new Date(iso).getTime() - now;
  const secs = Math.round(diff / 1000);
  const abs = Math.abs(secs);
  if (abs < 45) return 'just now';
  const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  if (abs < 3600) return rtf.format(Math.round(secs / 60), 'minute');
  if (abs < 86_400) return rtf.format(Math.round(secs / 3600), 'hour');
  if (abs < 86_400 * 30) return rtf.format(Math.round(secs / 86_400), 'day');
  return new Intl.DateTimeFormat(localeFor(market), { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso));
}

/** "Ibrahim Khan (Carpenter) is booked". */
export const fixerLine = (f: { name: string; trade: Trade }) => `${f.name} (${TRADE_LABEL[f.trade]}) is booked`;

/** The most recent timeline entry, or undefined for an issue with none. */
export const latestEvent = (i: Pick<Issue, 'events'>): IssueEvent | undefined => i.events[i.events.length - 1];

/** One line saying what an event was, for lists and the bell. Never includes anything a tenant may not see. */
export function eventSummary(e: IssueEvent): string {
  if (e.kind === 'MESSAGE') return `${e.byName}: ${e.text.length > 90 ? `${e.text.slice(0, 89)}…` : e.text}`;
  if (e.kind === 'REPORTED') return `${e.byName} reported the problem`;
  const base = `${STATUS_LABEL[e.status]}`;
  return e.fixer ? `${base}: ${fixerLine(e.fixer)}` : `${base} by ${e.byName}`;
}

/** What the tenant should read first: where things stand, in plain words. */
export function tenantHeadline(issue: Pick<Issue, 'status' | 'events'>): string {
  switch (issue.status) {
    case 'NEW':
      return 'Sent to your landlord';
    case 'ACKNOWLEDGED':
      return 'Your landlord is on it';
    case 'RESOLVED':
      return 'Marked as fixed';
    case 'FIXER_CALLED': {
      const fixer = [...issue.events].reverse().flatMap((e) => (e.kind === 'STATUS' && e.fixer ? [e.fixer] : []))[0];
      return fixer ? `Your landlord has booked ${callPhrase(fixer.trade)}` : 'Your landlord has called someone to fix it';
    }
  }
}
