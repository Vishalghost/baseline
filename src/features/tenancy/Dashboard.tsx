import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FileText, Gavel, Home, Plus, Siren } from 'lucide-react';
import { AsyncView } from '../../components/AsyncView';
import { EmptyState } from '../../components/EmptyState';
import { IconTile } from '../../components/IconTile';
import { YourHome } from '../../components/YourHome';
import { byUrgencyThenDate, isOpen } from '../issues/IssueBits';
import { IssueRow } from '../issues/IssueRow';
import { api, type Issue, type Tenancy } from '../../lib/api';
import { formatMoney } from '../../lib/format';
import { useRole } from '../../lib/role';
import { useLive } from '../../lib/useLive';
import { NewTenancyForm } from './NewTenancyForm';
import { StatusBadge } from './StatusBadge';
import { Stepper } from './Stepper';

function nextAction(t: Tenancy, landlord: boolean): { to: string; label: string; primary: boolean } {
  if (t.status === 'REPORT_ISSUED') return { to: `/tenancies/${t.id}/report`, label: 'View report', primary: true };
  if (landlord && t.status === 'MOVE_OUT_REVIEW') return { to: `/tenancies/${t.id}/review`, label: 'Review findings', primary: true };
  return { to: `/tenancies/${t.id}`, label: 'Open tenancy', primary: false };
}

/** The "before" is on record once the move-in inspection is sealed, so a comparison can be opened. */
export const canCompare = (t: Tenancy) => t.inspections.some((i) => i.kind === 'MOVE_IN' && i.capturedAt);

export function Dashboard() {
  const { role, actor, profile } = useRole();
  const navigate = useNavigate();
  const { state, retry } = useLive(
    async () => ({ tenancies: await api.listTenancies(actor), issues: await api.listIssues(actor) }),
    actor.userId,
  );
  const [creating, setCreating] = useState(false);
  const landlord = role === 'landlord';
  return (
    <>
      <div className="page-head">
        <div>
          <p className="eyebrow">Welcome, {profile.name.split(' ')[0]}</p>
          <h1>Tenancies</h1>
        </div>
        {landlord && (
          <button type="button" className="btn" onClick={() => setCreating(true)}>
            <Plus size={18} strokeWidth={2} aria-hidden="true" /> New tenancy
          </button>
        )}
      </div>
      {creating && (
        <NewTenancyForm
          onClose={() => setCreating(false)}
          onCreated={(t) => {
            setCreating(false);
            navigate(`/tenancies/${t.id}`);
          }}
        />
      )}
      <AsyncView state={state} retry={retry}>
        {({ tenancies, issues }) =>
          tenancies.length === 0 ? (
            <EmptyState
              icon={Home}
              title="No tenancies yet"
              description="Create a tenancy and invite your tenant to start a baseline."
            />
          ) : (
            <div className="stack">
              {landlord && <NeedsAttention issues={issues} tenancies={tenancies} />}
              {landlord && (
                <dl className="summary">
                  <div><dt>Tenancies</dt><dd className="num">{tenancies.length}</dd></div>
                  <div><dt>Open issues</dt><dd className="num">{issues.filter(isOpen).length}</dd></div>
                  <div><dt>Awaiting your review</dt><dd className="num">{tenancies.filter((t) => t.status === 'MOVE_OUT_REVIEW').length}</dd></div>
                  <div><dt>Reports issued</dt><dd className="num">{tenancies.filter((t) => t.status === 'REPORT_ISSUED').length}</dd></div>
                </dl>
              )}
              {!landlord && tenancies.map((t) => (
                <YourHome key={t.id} tenancy={t} issues={issues.filter((i) => i.tenancyId === t.id)} />
              ))}
              <ul className="list">
                {tenancies.map((t) => {
                  const act = nextAction(t, landlord);
                  const open = issues.filter((i) => i.tenancyId === t.id && isOpen(i));
                  const emergencies = open.filter((i) => i.triage.urgency === 'EMERGENCY').length;
                  return (
                    <li key={t.id} className="card tcard">
                      <IconTile icon={t.status === 'REPORT_ISSUED' ? FileText : t.status === 'MOVE_OUT_REVIEW' ? Gavel : Home} tone={landlord ? 'landlord' : 'tenant'} />
                      <div className="tcard__main">
                        {t.unit && <p className="eyebrow">{t.unit}</p>}
                        <h2><Link to={`/tenancies/${t.id}`}>{t.address}</Link></h2>
                        <p className="muted">
                          {landlord ? `Tenant ${t.tenantName}` : 'Your tenancy'} · Deposit{' '}
                          <span className="num">{formatMoney(t.depositCents, t.currency)}</span>
                        </p>
                        {open.length > 0 && (
                          <p className="small">
                            <span className={`badge ${emergencies > 0 ? 'badge--danger' : 'badge--info'}`}>
                              {open.length} open {open.length === 1 ? 'issue' : 'issues'}{emergencies > 0 ? `, ${emergencies} emergency` : ''}
                            </span>
                          </p>
                        )}
                        <Stepper tenancy={t} />
                      </div>
                      <div className="tcard__side">
                        <StatusBadge status={t.status} />
                        <Link className={`btn btn--sm${act.primary ? '' : ' btn--secondary'}`} to={act.to}>{act.label}</Link>
                        {landlord && canCompare(t) && (
                          <Link className="btn btn--secondary btn--sm" to={`/tenancies/${t.id}/compare`}>Compare before/after</Link>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
              {!landlord && <RecentIssues issues={issues} tenancies={tenancies} />}
            </div>
          )
        }
      </AsyncView>
    </>
  );
}

/** Landlord only: the open issues that need a decision, emergencies first. */
function NeedsAttention({ issues, tenancies }: { issues: Issue[]; tenancies: Tenancy[] }) {
  const open = issues.filter(isOpen).sort(byUrgencyThenDate);
  if (open.length === 0) return null;
  const where = new Map(tenancies.map((t) => [t.id, t.unit || t.address]));
  const emergencies = open.filter((i) => i.triage.urgency === 'EMERGENCY').length;
  return (
    <section className={`card attention${emergencies > 0 ? ' attention--emergency' : ''}`} aria-labelledby="attn-h">
      <div className="attention__head">
        <h2 id="attn-h">
          {emergencies > 0 && <Siren size={20} strokeWidth={1.75} aria-hidden="true" />} Needs attention
        </h2>
        <Link to="/issues">View all issues</Link>
      </div>
      <ul className="list list--tight">
        {open.slice(0, 4).map((i) => (
          <IssueRow key={i.id} issue={i} landlord where={where.get(i.tenancyId)} market={tenancies.find((t) => t.id === i.tenancyId)?.country} />
        ))}
      </ul>
    </section>
  );
}

function RecentIssues({ issues, tenancies }: { issues: Issue[]; tenancies: Tenancy[] }) {
  if (issues.length === 0) return null;
  return (
    <section className="card" aria-labelledby="recent-h">
      <div className="attention__head">
        <h2 id="recent-h">Your recent reports</h2>
        <Link to="/issues">See all</Link>
      </div>
      <ul className="list list--tight">
        {issues.slice(0, 3).map((i) => <IssueRow key={i.id} issue={i} landlord={false} market={tenancies.find((t) => t.id === i.tenancyId)?.country} />)}
      </ul>
    </section>
  );
}
