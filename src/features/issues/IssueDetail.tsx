import { useEffect } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Bot, Check, ChevronLeft, TriangleAlert } from 'lucide-react';
import { AsyncView } from '../../components/AsyncView';
import { api, ISSUE_STATUS_ORDER, type Contact, type Issue, type IssueStatus, type Tenancy } from '../../lib/api';
import { formatDateTime, formatMoney } from '../../lib/format';
import { useRole } from '../../lib/role';
import { CATEGORY_LABEL, safetyTip, SEVERITY_LABEL } from '../../lib/triage';
import { useLive } from '../../lib/useLive';
import { FixerCard } from './FixerCard';
import { CategoryChip, STATUS_HINT, STATUS_LABEL, StatusChip, UrgencyBadge, tenantHeadline, triageLine } from './IssueBits';
import { MessageComposer } from './MessageComposer';
import { StatusActions } from './StatusActions';
import { Timeline } from './Timeline';

export function IssueDetail() {
  const { issueId = '' } = useParams();
  return <DetailView key={issueId} id={issueId} />;
}

function DetailView({ id }: { id: string }) {
  const { actor, role } = useRole();
  // Live: a message, a status change or a new contact made anywhere shows up here without a reload.
  const { state, retry } = useLive(async () => {
    const issue = await api.getIssue(actor, id);
    const tenancy = await api.getTenancy(actor, issue.tenancyId);
    const contacts = role === 'landlord' ? await api.listContacts(actor) : [];
    return { issue, tenancy, contacts };
  }, `${id}:${actor.userId}`);
  return (
    <AsyncView state={state} retry={retry}>
      {(d) => <DetailBody issue={d.issue} tenancy={d.tenancy} contacts={d.contacts} />}
    </AsyncView>
  );
}

const STEP_ORDER: readonly IssueStatus[] = ISSUE_STATUS_ORDER;

/** Where the issue is. Same four steps for both sides. */
export function StatusStepper({ status }: { status: IssueStatus }) {
  const at = STEP_ORDER.indexOf(status);
  return (
    <ol className="stepper stepper--issue" aria-label="Issue status">
      {STEP_ORDER.map((s, n) => {
        const st = n < at || status === 'RESOLVED' ? 'done' : n === at ? 'current' : 'todo';
        return (
          <li key={s} className={`stepper__step stepper__step--${st}`} aria-current={st === 'current' ? 'step' : undefined}>
            <span className="stepper__dot" aria-hidden="true">{st === 'done' && <Check size={12} strokeWidth={3} />}</span>
            <span className="stepper__label">
              {STATUS_LABEL[s]}
              <span className="sr-only">{st === 'done' ? ' (done)' : st === 'current' ? ' (current)' : ''}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export function DetailBody({ issue, tenancy, contacts }: { issue: Issue; tenancy: Tenancy; contacts: Contact[] }) {
  const { actor, role } = useRole();
  const landlord = role === 'landlord';

  // Opening an issue clears this side's unread dot, and so does an update that lands while it is open.
  const unread = landlord ? !issue.readByLandlord : !issue.readByTenant;
  useEffect(() => {
    if (unread) void api.markIssueRead(actor, issue.id).catch(() => undefined);
  }, [unread, actor, issue.id]);

  const tip = !landlord && issue.status !== 'RESOLVED' ? safetyTip(issue.triage, tenancy.country) : null;

  return (
    <div className="stack">
      <div>
        <Link className="back-link" to="/issues"><ChevronLeft size={18} strokeWidth={1.75} aria-hidden="true" /> {landlord ? 'All issues' : 'My reports'}</Link>
        <div className="page-head" style={{ marginTop: 'var(--space-3)' }}>
          <div>
            <p className="eyebrow">{issue.room} · {tenancy.unit || tenancy.address}</p>
            <h1>{issue.title}</h1>
            <p className="muted small">Reported {formatDateTime(issue.createdAt, tenancy.country)}{landlord ? ` by ${tenancy.tenantName}` : ''}</p>
          </div>
          <div className="chip-row">
            {landlord && <UrgencyBadge urgency={issue.triage.urgency} />}
            <StatusChip status={issue.status} />
            {!landlord && <CategoryChip category={issue.triage.category} />}
          </div>
        </div>
      </div>

      <section className={`card stack${landlord ? '' : ' status-hero'}`} aria-labelledby="st-h">
        {landlord ? <h2 id="st-h">Status</h2> : <h2 id="st-h" className="status-hero__title">{tenantHeadline(issue)}</h2>}
        {!landlord && <p className="muted" role="status">{STATUS_HINT[issue.status]}</p>}
        <StatusStepper status={issue.status} />
        {landlord && <StatusActions issue={issue} contacts={contacts} />}
      </section>

      {tip && (
        <div className="callout callout--danger" role="note">
          <TriangleAlert size={20} strokeWidth={1.75} aria-hidden="true" />
          <p><strong>Stay safe while you wait.</strong> {tip}</p>
        </div>
      )}

      <div className="issue-detail-grid">
        <div className="stack">
          <section className="card stack" aria-labelledby="what-h">
            <h2 id="what-h">What was reported</h2>
            {issue.photo && (
              <figure className="issue-photo">
                <img src={issue.photo} alt={`Photo of the problem: ${issue.title}`} />
              </figure>
            )}
            {issue.description ? <p className="prewrap">{issue.description}</p> : <p className="muted">No details added.</p>}
            {!landlord && <p className="muted small">Auto-triage: {CATEGORY_LABEL[issue.triage.category]}</p>}
          </section>
          <section className="card stack" aria-labelledby="act-h">
            <h2 id="act-h">Updates and messages</h2>
            <Timeline events={issue.events} viewer={role} market={tenancy.country} />
            <MessageComposer
              issueId={issue.id}
              placeholder={landlord ? `Message ${tenancy.tenantName}` : 'Message your landlord'}
            />
          </section>
        </div>

        {landlord && (
          <div className="stack">
            <Assessment issue={issue} />
            <FixerCard issue={issue} tenancy={tenancy} contacts={contacts} />
          </div>
        )}
      </div>
    </div>
  );
}

/** Landlord only. Severity, cause, fix and an estimate, always labelled as an estimate. */
function Assessment({ issue }: { issue: Issue }) {
  const a = issue.triage.assessment;
  if (!a) return null;
  const q = a.quote;
  return (
    <section className="card stack assessment" aria-labelledby="ai-h">
      <div className="assessment__head">
        <h2 id="ai-h"><Bot size={20} strokeWidth={1.75} aria-hidden="true" /> AI assessment</h2>
        <span className="muted small">
          {issue.triage.source === 'rules' ? 'Auto-triage (rules) · AI vision coming with backend' : 'AI assessment'}
        </span>
      </div>
      <p className="triage-card__line"><strong>Auto-triage:</strong> {triageLine(issue.triage)}</p>
      <dl className="facts">
        <div><dt>Severity</dt><dd>{SEVERITY_LABEL[a.severity]}</dd></div>
        <div><dt>What probably happened</dt><dd>{a.likelyCause}</dd></div>
        <div><dt>Suggested fix</dt><dd>{a.recommendedFix}</dd></div>
        <div>
          <dt>Estimate</dt>
          <dd>
            {q ? (
              <>
                <span className="num estimate">{q.lowMinor === q.highMinor ? formatMoney(q.lowMinor, q.currency) : `${formatMoney(q.lowMinor, q.currency)} to ${formatMoney(q.highMinor, q.currency)}`}</span>
                <span className="muted small block">Basis: {q.basis}. An estimate, not a final price.</span>
              </>
            ) : (
              <span className="muted">No estimate: add a matching item to your price list.</span>
            )}
          </dd>
        </div>
      </dl>
    </section>
  );
}
