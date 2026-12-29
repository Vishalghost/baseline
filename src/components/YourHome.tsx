import { Link } from 'react-router-dom';
import { ArrowRight, FileText, Home, MessageSquare, Plus, ShieldAlert, Wrench } from 'lucide-react';
import { StatusChip, eventSummary, isOpen, relativeTime } from '../features/issues/IssueBits';
import type { Issue, Tenancy } from '../lib/api';
import { useNow } from '../lib/useLive';
import { IconTile } from './IconTile';

interface Props {
  tenancy: Tenancy;
  /** Issues of this tenancy. */
  issues: Issue[];
  /** False on the tenancy page, where the address is already the page title. */
  showAddress?: boolean;
}

/** The tenant's home at a glance: open problems with live status, the latest update, the deposit report, and one big way to report. */
export function YourHome({ tenancy, issues, showAddress = true }: Props) {
  const now = useNow();
  const open = issues.filter(isOpen);
  // The newest thing the landlord did or said, or failing that the newest thing of any kind.
  const events = issues.flatMap((i) => i.events.map((e) => ({ e, issue: i })));
  const newest = (list: typeof events) => list.sort((a, b) => b.e.at.localeCompare(a.e.at))[0];
  const update = newest(events.filter((x) => x.e.by === 'landlord')) ?? newest(events);
  const issued = tenancy.status === 'REPORT_ISSUED';
  const heading = `home-${tenancy.id}`;
  const unread = issues.filter((i) => !i.readByTenant).length;

  return (
    <section className="card home" aria-labelledby={heading}>
      <div className="home__head">
        <IconTile icon={Home} tone="tenant" size="lg" />
        <div className="home__title">
          <p className="eyebrow">Your home{tenancy.unit && showAddress ? ` · ${tenancy.unit}` : ''}</p>
          <h2 id={heading}>{showAddress ? tenancy.address : 'At a glance'}</h2>
        </div>
        <Link className="btn btn--lg home__report" to={`/tenancies/${tenancy.id}/issues/new`}>
          <Plus size={20} strokeWidth={2} aria-hidden="true" /> Report a problem
        </Link>
      </div>
      <div className="home__grid">
        <div className="home__panel">
          <h3><Wrench size={16} strokeWidth={1.75} aria-hidden="true" /> Open problems</h3>
          {open.length === 0 ? (
            <p className="muted">Nothing open. If something needs fixing, report it.</p>
          ) : (
            <ul className="home__list">
              {open.slice(0, 3).map((i) => (
                <li key={i.id}>
                  {!i.readByTenant && <span className="unread-dot" role="img" aria-label="New update" />}
                  <Link to={`/issues/${i.id}`}>{i.title}</Link>
                  <StatusChip status={i.status} />
                </li>
              ))}
              {open.length > 3 && <li className="muted small">and {open.length - 3} more</li>}
            </ul>
          )}
        </div>
        <div className="home__panel">
          <h3><MessageSquare size={16} strokeWidth={1.75} aria-hidden="true" /> Latest update{unread > 0 ? ` (${unread} new)` : ''}</h3>
          {update ? (
            <>
              <p>{eventSummary(update.e)}</p>
              <p className="muted small">
                On <Link to={`/issues/${update.issue.id}`}>{update.issue.title}</Link> · {relativeTime(update.e.at, now, tenancy.country)}
              </p>
            </>
          ) : (
            <p className="muted">No updates yet. Your landlord's replies show up here.</p>
          )}
        </div>
        <div className="home__panel">
          <h3><FileText size={16} strokeWidth={1.75} aria-hidden="true" /> Deposit report</h3>
          {issued ? (
            <>
              <p><span className="badge badge--ok">Issued</span></p>
              <Link to={`/tenancies/${tenancy.id}/report`}>View the report <ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" /></Link>
            </>
          ) : (
            <>
              <p><span className="badge badge--neutral">Not issued</span></p>
              <p className="muted small">Your landlord issues it after the move-out walkthrough.</p>
            </>
          )}
        </div>
      </div>
      <p className="home__foot">
        <Link to="/emergency"><ShieldAlert size={16} strokeWidth={1.75} aria-hidden="true" /> Emergency contacts</Link>
        <span className="muted small"> Your landlord's number and the national emergency numbers.</span>
      </p>
    </section>
  );
}
