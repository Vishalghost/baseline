import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Bell, CheckCheck } from 'lucide-react';
import { eventSummary, latestEvent, relativeTime } from '../features/issues/IssueBits';
import { api, type Issue, type Tenancy } from '../lib/api';
import { useRole } from '../lib/role';
import { useLive, useNow } from '../lib/useLive';

const SHOWN = 5;

/** What the viewer has not opened yet: landlord = issues they have not read, tenant = issues with a landlord update. */
function loadBell(actorRole: 'landlord' | 'tenant', load: () => Promise<[number, Issue[], Tenancy[]]>) {
  return load().then(([n, issues, tenancies]) => {
    const unread = issues
      .filter((i) => (actorRole === 'landlord' ? !i.readByLandlord : !i.readByTenant))
      .sort((a, b) => (latestEvent(b)?.at ?? b.createdAt).localeCompare(latestEvent(a)?.at ?? a.createdAt));
    const markets = new Map(tenancies.map((t) => [t.id, t.country]));
    return { n, items: unread.slice(0, SHOWN), markets };
  });
}

/** The bell for both roles: a live unread count and a panel with the newest unread issues. */
export function NotificationBell() {
  const { actor, role } = useRole();
  const { pathname } = useLocation();
  const now = useNow();
  const { state } = useLive(
    () => loadBell(role, async () => [await api.unreadIssueCount(actor), await api.listIssues(actor), await api.listTenancies(actor)]),
    actor.userId,
  );
  const n = state.status === 'ready' ? state.data.n : 0;
  const items = state.status === 'ready' ? state.data.items : [];

  const [open, setOpen] = useState(false);
  // Moving to another page closes the panel.
  const [at, setAt] = useState(pathname);
  if (at !== pathname) {
    setAt(pathname);
    setOpen(false);
  }
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrap.current && e.target instanceof Node && !wrap.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const label = n > 0 ? `Notifications: ${n} unread ${n === 1 ? 'issue' : 'issues'}` : 'Notifications: no unread issues';
  return (
    <div className="bell-wrap" ref={wrap}>
      <button
        ref={button}
        type="button"
        className="icon-btn bell"
        aria-label={label}
        aria-expanded={open}
        aria-controls="bell-panel"
        title={role === 'landlord' ? 'New issues and replies' : 'Updates from your landlord'}
        onClick={() => setOpen((o) => !o)}
      >
        <Bell size={20} strokeWidth={1.75} aria-hidden="true" />
        {n > 0 && <span className="bell__count" aria-hidden="true">{n > 9 ? '9+' : n}</span>}
      </button>
      {open && (
        <div id="bell-panel" className="bell-panel" role="region" aria-label="Unread updates">
          <p className="bell-panel__head">{role === 'landlord' ? 'New on your issues' : 'Updates from your landlord'}</p>
          {items.length === 0 ? (
            <p className="bell-panel__empty"><CheckCheck size={18} strokeWidth={1.75} aria-hidden="true" /> You are all caught up.</p>
          ) : (
            <ul className="bell-panel__list">
              {items.map((i) => {
                const e = latestEvent(i);
                return (
                  <li key={i.id}>
                    <Link to={`/issues/${i.id}`} className="bell-item" onClick={() => setOpen(false)}>
                      <span className="unread-dot" aria-hidden="true" />
                      <span className="bell-item__text">
                        <strong>{i.title}</strong>
                        {e && <span className="small">{eventSummary(e)}</span>}
                        <span className="muted small">{relativeTime(e?.at ?? i.createdAt, now, state.status === 'ready' ? state.data.markets.get(i.tenancyId) : undefined)}</span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
          <Link to="/issues" className="bell-panel__all" onClick={() => setOpen(false)}>
            {role === 'landlord' ? 'All issues' : 'My reports'}
            {n > items.length ? ` (${n - items.length} more unread)` : ''}
          </Link>
        </div>
      )}
    </div>
  );
}
