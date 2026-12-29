import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Inbox, Plus } from 'lucide-react';
import { AsyncView } from '../../components/AsyncView';
import { EmptyState } from '../../components/EmptyState';
import { api, type Country, type Issue, type Tenancy } from '../../lib/api';
import { useRole } from '../../lib/role';
import { URGENCY_LABEL, type Urgency } from '../../lib/triage';
import { useLive } from '../../lib/useLive';
import { CategoryChip, StatusChip, UrgencyBadge, byUrgencyThenDate, eventSummary, isOpen, latestEvent, relativeTime, triageLine, when, STATUS_HINT } from './IssueBits';

export function IssueList() {
  const { role } = useRole();
  return role === 'landlord' ? <LandlordInbox /> : <TenantIssues />;
}

type StatusFilter = 'open' | 'resolved' | 'all';
type UrgencyFilter = Urgency | 'all';

function LandlordInbox() {
  const { actor } = useRole();
  const { state, retry } = useLive(
    async () => ({ issues: await api.listIssues(actor), tenancies: await api.listTenancies(actor) }),
    actor.userId,
  );
  return (
    <>
      <div className="page-head">
        <div>
          <p className="eyebrow">Maintenance</p>
          <h1>Issues</h1>
        </div>
        <Link className="btn btn--secondary" to="/contacts">Service contacts</Link>
      </div>
      <AsyncView state={state} retry={retry}>{(d) => <InboxBody issues={d.issues} tenancies={d.tenancies} />}</AsyncView>
    </>
  );
}

/** The newest thing that happened on an issue, so a list shows movement without opening each one. */
function LatestLine({ issue, market }: { issue: Issue; market?: Country }) {
  const e = latestEvent(issue);
  if (!e || e.kind === 'REPORTED') return null;
  return <p className="small latest-line">Latest: {eventSummary(e)} <span className="muted">· {relativeTime(e.at, undefined, market)}</span></p>;
}

function Pressed({ on, onClick, children }: { on: boolean; onClick: () => void; children: string }) {
  return (
    <button type="button" className={`chip chip--filter${on ? ' chip--on' : ''}`} aria-pressed={on} onClick={onClick}>
      {children}
    </button>
  );
}

export function InboxBody({ issues, tenancies }: { issues: Issue[]; tenancies: Tenancy[] }) {
  const [status, setStatus] = useState<StatusFilter>('open');
  const [urgency, setUrgency] = useState<UrgencyFilter>('all');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const where = useMemo(() => new Map(tenancies.map((t) => [t.id, t.unit || t.address])), [tenancies]);
  const markets = useMemo(() => new Map(tenancies.map((t) => [t.id, t.country])), [tenancies]);

  const shown = useMemo(
    () =>
      issues
        .filter((i) => (status === 'all' ? true : status === 'open' ? isOpen(i) : !isOpen(i)))
        .filter((i) => urgency === 'all' || i.triage.urgency === urgency)
        .filter((i) => !unreadOnly || !i.readByLandlord)
        // Open work first, then the most urgent, then the newest.
        .sort((a, b) => Number(!isOpen(a)) - Number(!isOpen(b)) || byUrgencyThenDate(a, b)),
    [issues, status, urgency, unreadOnly],
  );

  return (
    <div className="stack">
      <div className="issue-filters" role="group" aria-label="Filter issues">
        <div className="chip-row" role="group" aria-label="Status">
          <Pressed on={status === 'open'} onClick={() => setStatus('open')}>Open</Pressed>
          <Pressed on={status === 'resolved'} onClick={() => setStatus('resolved')}>Resolved</Pressed>
          <Pressed on={status === 'all'} onClick={() => setStatus('all')}>All</Pressed>
        </div>
        <div className="chip-row" role="group" aria-label="Urgency">
          <Pressed on={urgency === 'all'} onClick={() => setUrgency('all')}>Any urgency</Pressed>
          {(['EMERGENCY', 'SOON', 'ROUTINE'] as const).map((u) => (
            <Pressed key={u} on={urgency === u} onClick={() => setUrgency(u)}>{URGENCY_LABEL[u]}</Pressed>
          ))}
        </div>
        <Pressed on={unreadOnly} onClick={() => setUnreadOnly(!unreadOnly)}>Unread only</Pressed>
      </div>
      <p className="muted small" role="status">{shown.length} {shown.length === 1 ? 'issue' : 'issues'}</p>
      {shown.length === 0 ? (
        <EmptyState
          icon={Inbox}
          title={issues.length === 0 ? 'No issues reported' : 'Nothing matches these filters'}
          description={issues.length === 0 ? 'When a tenant reports a problem it shows up here, most urgent first.' : 'Try a different filter.'}
        />
      ) : (
        <ul className="list">
          {shown.map((i) => (
            <li key={i.id} className={`card issue-card issue-card--${i.triage.urgency.toLowerCase()}${isOpen(i) ? '' : ' issue-card--done'}`}>
              <div className="issue-card__top">
                {!i.readByLandlord && <span className="unread-dot" role="img" aria-label="Unread" />}
                <UrgencyBadge urgency={i.triage.urgency} />
                <StatusChip status={i.status} />
                <span className="muted small issue-card__when">{when(i.createdAt, markets.get(i.tenancyId))}</span>
              </div>
              <h2 className="issue-card__title"><Link to={`/issues/${i.id}`}>{i.title}</Link></h2>
              <p className="muted small">{i.room} · {where.get(i.tenancyId) ?? 'Tenancy'}</p>
              <div className="triage-card">
                <p className="triage-card__line"><strong>Auto-triage:</strong> {triageLine(i.triage)}</p>
                <p className="small">{i.triage.summary}</p>
              </div>
              <LatestLine issue={i} market={markets.get(i.tenancyId)} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function TenantIssues() {
  const { actor } = useRole();
  const { state, retry } = useLive(
    async () => ({ issues: await api.listIssues(actor), tenancies: await api.listTenancies(actor) }),
    actor.userId,
  );
  return (
    <AsyncView state={state} retry={retry}>
      {({ issues, tenancies }) => {
        const home = tenancies[0];
        const marketOf = (i: Issue) => tenancies.find((t) => t.id === i.tenancyId)?.country;
        const report = home && (
          <Link className="btn" to={`/tenancies/${home.id}/issues/new`}>
            <Plus size={18} strokeWidth={2} aria-hidden="true" /> Report a problem
          </Link>
        );
        return (
          <>
            <div className="page-head">
              <div>
                <p className="eyebrow">Maintenance</p>
                <h1>My reports</h1>
              </div>
              {report}
            </div>
            {issues.length === 0 ? (
              <EmptyState icon={Inbox} title="No problems reported" description="If something in your home needs fixing, report it here and your landlord is told." action={report} />
            ) : (
              <ul className="list">
                {issues.map((i) => (
                  <li key={i.id} className="card issue-card">
                    <div className="issue-card__top">
                      {!i.readByTenant && <span className="unread-dot" role="img" aria-label="New update" />}
                      <StatusChip status={i.status} />
                      <CategoryChip category={i.triage.category} />
                      <span className="muted small issue-card__when">{when(i.createdAt, marketOf(i))}</span>
                    </div>
                    <h2 className="issue-card__title"><Link to={`/issues/${i.id}`}>{i.title}</Link></h2>
                    <p className="muted small">{i.room}</p>
                    <p className="small">{STATUS_HINT[i.status]}</p>
                    <LatestLine issue={i} market={marketOf(i)} />
                  </li>
                ))}
              </ul>
            )}
          </>
        );
      }}
    </AsyncView>
  );
}
