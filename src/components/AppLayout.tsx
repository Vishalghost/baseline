import { useEffect, useRef, useState } from 'react';
import { NavLink, Link, Outlet, matchPath, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, HardDrive, LogOut, RotateCcw, ScrollText, TriangleAlert } from 'lucide-react';
import { DEMO_REGION_HOME, DEMO_REGION_PROFILES } from '../domain/actor';
import { otherRole } from '../domain/roles';
import { resetDemoData } from '../lib/api';
import { useRole } from '../lib/role';
import { useStorageStatus } from '../lib/useLive';
import { Avatar, RoleBadge } from './Avatar';
import { Disclaimer } from './Disclaimer';
import { NotificationBell } from './NotificationBell';

const TITLES: [string, string][] = [
  ['/', 'Home'],
  ['/sign-in', 'Sign in'],
  ['/dashboard', 'Tenancies'],
  ['/tenancies/:id', 'Tenancy'],
  ['/tenancies/:id/capture', 'Record a walkthrough'],
  ['/tenancies/:id/review', 'Review findings'],
  ['/tenancies/:id/report', 'Move-out report'],
  ['/tenancies/:id/compare', 'Before and after'],
  ['/tenancies/:id/issues/new', 'Report a problem'],
  ['/issues', 'Issues'],
  ['/issues/:issueId', 'Issue'],
  ['/contacts', 'Service contacts'],
  ['/price-list', 'Price list'],
  ['/tenancies/:id/agreement', 'Draft rental agreement'],
  ['/emergency', 'Emergency contacts'],
  ['/help', 'Help'],
];

export function titleFor(pathname: string): string {
  const hit = TITLES.find(([pattern]) => matchPath({ path: pattern, end: true }, pathname));
  return hit ? `${hit[1]} · Baseline` : 'Page not found · Baseline';
}

export function AppLayout() {
  const { role, region, signedIn, profile, signInDemo, signOut } = useRole();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const mainRef = useRef<HTMLElement>(null);
  const first = useRef(true);

  useEffect(() => {
    document.title = titleFor(pathname);
    // Move focus to the new page so keyboard and screen reader users start at its top.
    // Skipped on first load, where the browser already starts at the document.
    if (first.current) {
      first.current = false;
      return;
    }
    mainRef.current?.focus();
  }, [pathname]);

  const saved = useStorageStatus() === 'saved';
  const [confirmingReset, setConfirmingReset] = useState(false);
  const reset = () => {
    resetDemoData();
    setConfirmingReset(false);
    // Anything the visitor created is gone, so leave pages that may point at it.
    navigate('/dashboard');
  };

  const other = otherRole(role);
  const otherName = DEMO_REGION_PROFILES[region][other].name;
  const switchSide = () => {
    // The shared demo tenancy reads fine from both sides, so stay on it, except on the pages only one role
    // may open; otherwise go to that side's home.
    const sharedId = region === 'US' ? 't-6' : 't-1';
    const shared = (pathname === `/tenancies/${sharedId}` || pathname.startsWith(`/tenancies/${sharedId}/`)) && !/\/(review|compare|capture|agreement|issues\/new)(\/|$)/.test(pathname);
    signInDemo(other);
    if (!shared) navigate(DEMO_REGION_HOME[region][other]);
  };
  // Leave the protected page before ending the session, or the route guard would send the
  // visitor to /sign-in instead of the landing page.
  const leaving = useRef(false);
  useEffect(() => {
    if (leaving.current && pathname === '/') {
      leaving.current = false;
      signOut();
    }
  }, [pathname, signOut]);
  const leave = () => {
    if (pathname === '/') {
      signOut();
      return;
    }
    leaving.current = true;
    navigate('/');
  };

  return (
    <div className="app">
      <a className="skip-link" href="#main">Skip to content</a>
      <header className="app-header">
        <div className="app-header__inner">
          <Link to="/" className="brand">
            <span className="brand__mark" aria-hidden="true"><ScrollText size={18} strokeWidth={2} /></span>
            Baseline
          </Link>
          {signedIn ? (
            <>
              <nav className="nav" aria-label="Primary">
                <NavLink to="/dashboard">Tenancies</NavLink>
                <NavLink to="/issues">Issues</NavLink>
                {role === 'landlord' && <NavLink to="/contacts">Contacts</NavLink>}
                {role === 'landlord' && <NavLink to="/price-list">Price list</NavLink>}
                {role === 'tenant' && <NavLink to="/emergency">Emergency</NavLink>}
                <NavLink to="/help">Help</NavLink>
              </nav>
              <div className="identity">
                <NotificationBell />
                <Avatar initials={profile.initials} role={role} />
                <span className="identity__text">
                  <span className="identity__name">{profile.name}</span>
                  <RoleBadge role={role} />
                </span>
                <button type="button" className="icon-btn" onClick={leave} aria-label="Sign out" title="Sign out">
                  <LogOut size={20} strokeWidth={1.75} aria-hidden="true" />
                </button>
              </div>
            </>
          ) : (
            <nav className="nav nav--end" aria-label="Primary">
              <Link className="btn btn--secondary btn--sm" to="/sign-in">Sign in</Link>
            </nav>
          )}
        </div>
      </header>
      {signedIn && (
        <div className="demo-bar">
          <div className="demo-bar__inner">
            <span>
              <strong>Demo sandbox</strong> · viewing as {profile.name}
            </span>
            <span className="demo-bar__actions">
              <span className={`storage-hint${saved ? '' : ' storage-hint--warn'}`}>
                {saved ? <HardDrive size={14} strokeWidth={1.75} aria-hidden="true" /> : <TriangleAlert size={14} strokeWidth={1.75} aria-hidden="true" />}
                {saved ? 'Saved on this device' : 'Not saved (private mode)'}
              </span>
              {confirmingReset ? (
                <span className="demo-bar__confirm" role="group" aria-label="Confirm reset">
                  Erase every change you made?
                  <button type="button" className="link-btn" onClick={reset}>Yes, reset</button>
                  <button type="button" className="link-btn link-btn--plain" onClick={() => setConfirmingReset(false)}>Keep my data</button>
                </span>
              ) : (
                <button type="button" className="link-btn link-btn--plain" onClick={() => setConfirmingReset(true)}>
                  <RotateCcw size={14} strokeWidth={1.75} aria-hidden="true" /> Reset demo data
                </button>
              )}
              <button type="button" className="link-btn" onClick={switchSide}>
                See what {otherName} sees <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
              </button>
            </span>
          </div>
        </div>
      )}
      <main id="main" ref={mainRef} className="app-main" tabIndex={-1}>
        <Outlet />
      </main>
      <footer className="app-footer">
        <div className="app-footer__inner">
          <Disclaimer />
        </div>
      </footer>
    </div>
  );
}
