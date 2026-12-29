import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Check, Copy, FilePen, Link2, Mail, MessageCircle, Video, Wrench } from 'lucide-react';
import { AsyncView } from '../../components/AsyncView';
import { IconTile } from '../../components/IconTile';
import { YourHome } from '../../components/YourHome';
import { isOpen } from '../issues/IssueBits';
import { IssueRow } from '../issues/IssueRow';
import { api } from '../../lib/api';
import { formatDateTime, formatMoney } from '../../lib/format';
import { useRole } from '../../lib/role';
import { useLive } from '../../lib/useLive';
import { canCompare } from './Dashboard';
import { StatusBadge } from './StatusBadge';
import { Stepper } from './Stepper';

export function TenancyDetail() {
  const { id = '' } = useParams();
  // Keyed so the invite state resets when :id changes.
  return <TenancyView key={id} id={id} />;
}

/** The text a landlord sends. The link is the only thing the tenant needs. */
function inviteText(address: string, inviteUrl: string): string {
  return `Hi! I'm using Baseline to record the condition of ${address} so we can settle the deposit fairly. Join as the tenant here: ${inviteUrl}`;
}

export function whatsappUrl(address: string, inviteUrl: string): string {
  return `https://wa.me/?text=${encodeURIComponent(inviteText(address, inviteUrl))}`;
}

/** `?&body=` is the form both iOS and Android accept when no recipient is filled in. */
export function smsUrl(address: string, inviteUrl: string): string {
  return `sms:?&body=${encodeURIComponent(inviteText(address, inviteUrl))}`;
}

export function mailtoUrl(address: string, inviteUrl: string): string {
  const subject = encodeURIComponent('Join me on Baseline');
  return `mailto:?subject=${subject}&body=${encodeURIComponent(inviteText(address, inviteUrl))}`;
}

function TenancyView({ id }: { id: string }) {
  const { role, actor } = useRole();
  const { state, retry } = useLive(
    async () => ({ t: await api.getTenancy(actor, id), issues: await api.listIssues(actor, id) }),
    `${id}:${actor.userId}`,
  );
  const [invite, setInvite] = useState<string | null>(null);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const makeInvite = () => {
    setInviteError(null);
    setCopied(false);
    api.createInvite(actor, id).then(
      (r) => setInvite(r.url),
      () => setInviteError('Could not create an invite link. Try again.'),
    );
  };

  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setInviteError('Copy is not available here. Select the link and copy it by hand.');
    }
  };

  return (
    <AsyncView state={state} retry={retry}>
      {({ t, issues }) => (
        <div className="stack">
          <div className="page-head">
            <div>
              {t.unit && <p className="eyebrow">{t.unit}</p>}
              <h1>{t.address}</h1>
              <p className="muted">
                {role === 'landlord' ? `Tenant ${t.tenantName} · ` : ''}Deposit{' '}
                <span className="num">{formatMoney(t.depositCents, t.currency)}</span>
              </p>
            </div>
            <div className="page-head__side">
              <StatusBadge status={t.status} />
              {role === 'landlord' && (
                <Link className="btn btn--secondary" to={`/tenancies/${t.id}/agreement`}>
                  <FilePen size={16} strokeWidth={1.75} aria-hidden="true" /> Agreement
                </Link>
              )}
              {role === 'landlord' && canCompare(t) && (
                <Link className="btn btn--secondary" to={`/tenancies/${t.id}/compare`}>Compare before/after</Link>
              )}
            </div>
          </div>
          {role === 'tenant' && <YourHome tenancy={t} issues={issues} showAddress={false} />}
          <div className="card"><Stepper tenancy={t} /></div>
          <section aria-labelledby="iss" className="stack">
            <div className="attention__head">
              <h2 id="iss">Maintenance issues</h2>
              <Link to="/issues">{role === 'landlord' ? 'Open inbox' : 'My reports'}</Link>
            </div>
            {issues.length === 0 ? (
              <div className="card tcard">
                <IconTile icon={Wrench} tone={role === 'landlord' ? 'landlord' : 'tenant'} />
                <div className="tcard__main">
                  <p className="muted" style={{ margin: 0 }}>
                    {role === 'landlord' ? 'No problems reported by the tenant.' : 'Nothing reported. If something needs fixing, tell your landlord.'}
                  </p>
                </div>
              </div>
            ) : (
              <div className="card">
                <p className="muted small">{issues.filter(isOpen).length} open of {issues.length}</p>
                <ul className="list list--tight">
                  {issues.slice(0, 5).map((i) => <IssueRow key={i.id} issue={i} landlord={role === 'landlord'} market={t.country} />)}
                </ul>
              </div>
            )}
          </section>
          <section aria-labelledby="insp" className="stack">
            <h2 id="insp">Inspections</h2>
            <ul className="list">
              {t.inspections.map((i) => (
                <li key={i.id} className="card tcard">
                  <IconTile icon={Video} tone={i.kind === 'MOVE_IN' ? 'primary' : 'warn'} />
                  <div className="tcard__main">
                    <h3 className="card__title">{i.kind === 'MOVE_IN' ? 'Move-in inspection' : 'Move-out inspection'}</h3>
                    {i.capturedAt ? (
                      <p className="muted">
                        {i.frameCount} frames · {i.rooms.length} rooms · {formatDateTime(i.capturedAt, t.country)}
                      </p>
                    ) : (
                      <p className="muted">{role === 'landlord' ? 'Not recorded yet.' : 'Your landlord has not recorded this yet.'}</p>
                    )}
                    <div className="btn-row">
                      {role === 'landlord' && !i.capturedAt && t.status !== 'REPORT_ISSUED' && (
                        <Link className="btn btn--secondary btn--sm" to={`/tenancies/${t.id}/capture?kind=${i.kind}`}>
                          Start recording
                        </Link>
                      )}
                      {i.kind === 'MOVE_OUT' && role === 'landlord' && i.capturedAt && (
                        <Link className="btn btn--sm" to={`/tenancies/${t.id}/review`}>Review findings</Link>
                      )}
                      {i.kind === 'MOVE_OUT' && i.capturedAt && (
                        <Link className="btn btn--secondary btn--sm" to={`/tenancies/${t.id}/report`}>View report</Link>
                      )}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </section>
          {role === 'landlord' && (
            <section aria-labelledby="inv" className="card stack">
              <div className="tcard">
                <IconTile icon={Link2} tone="tenant" />
                <div className="tcard__main">
                  <h2 id="inv" className="card__title">Invite tenant</h2>
                  <p className="muted">Single-use link, expires in 14 days. The tenant joins free.</p>
                </div>
              </div>
              <div className="btn-row">
                <button type="button" className="btn" onClick={makeInvite}>Create invite link</button>
              </div>
              <p role="status" className="muted small" style={{ margin: 0 }}>
                {invite ? 'Invite link created.' : ''}
              </p>
              {invite && (
                <div className="stack stack--tight">
                  <div>
                    <label htmlFor="invite-url">Invite link</label>
                    <input id="invite-url" readOnly value={invite} onFocus={(e) => e.currentTarget.select()} />
                  </div>
                  <div className="btn-row">
                    <button type="button" className="btn btn--secondary btn--sm" onClick={() => void copy(invite)}>
                      {copied ? <Check size={16} strokeWidth={2} aria-hidden="true" /> : <Copy size={16} strokeWidth={1.75} aria-hidden="true" />}
                      {copied ? 'Copied' : 'Copy link'}
                    </button>
                    {t.country === 'US' ? (
                      <>
                        <a className="btn btn--secondary btn--sm" href={smsUrl(t.address, invite)}>
                          <MessageCircle size={16} strokeWidth={1.75} aria-hidden="true" /> Send by SMS
                        </a>
                        <a className="btn btn--secondary btn--sm" href={mailtoUrl(t.address, invite)}>
                          <Mail size={16} strokeWidth={1.75} aria-hidden="true" /> Send by email
                        </a>
                      </>
                    ) : (
                      <a className="btn btn--secondary btn--sm" href={whatsappUrl(t.address, invite)} target="_blank" rel="noopener noreferrer">
                        <MessageCircle size={16} strokeWidth={1.75} aria-hidden="true" /> Share on WhatsApp
                      </a>
                    )}
                  </div>
                </div>
              )}
              {inviteError && <p role="alert" className="form-error">{inviteError}</p>}
            </section>
          )}
        </div>
      )}
    </AsyncView>
  );
}
