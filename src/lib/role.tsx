import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { DEMO_REGION_ACTORS, DEMO_REGION_PROFILES, type Actor, type DemoRegion, type Profile } from '../domain/actor';
import { isRole, type Role } from '../domain/roles';
import { isGen3, loadGen3 } from '../features/auth/backendMode';
import type { SessionState } from './gen3Api';

export type AccountState = SessionState | { status: 'loading' } | { status: 'error'; message: string };

/** The real backend's session. Null in the demo (mock) build. */
export interface Account {
  state: AccountState;
  /** Re-reads the session and profile. */
  refresh: () => Promise<void>;
  /** True after a sign-out that left the person signed in, or could not be confirmed. */
  signOutFailed: boolean;
}

interface SessionValue {
  signedIn: boolean;
  /** The signed-in role. Falls back to landlord while signed out; routes are guarded, so it is unused then. */
  role: Role;
  actor: Actor;
  profile: Profile;
  /** The demo market of the signed-in account (India unless a US demo account was chosen). */
  region: DemoRegion;
  /** Signs in as the demo account for this role, in the given market, or the current one. */
  signInDemo: (role: Role, region?: DemoRegion) => void;
  signOut: () => void;
  account: Account | null;
}

const SessionContext = createContext<SessionValue | null>(null);
const KEY = 'baseline.role';
const REGION_KEY = 'baseline.region';

function readRegion(): DemoRegion {
  try {
    return sessionStorage.getItem(REGION_KEY) === 'US' ? 'US' : 'IN';
  } catch {
    return 'IN';
  }
}

function readStored(): Role | null {
  try {
    const v = sessionStorage.getItem(KEY);
    return isRole(v) ? v : null;
  } catch {
    return null;
  }
}

function store(role: Role | null, region: DemoRegion = 'IN') {
  try {
    if (role) {
      sessionStorage.setItem(KEY, role);
      sessionStorage.setItem(REGION_KEY, region);
    } else {
      sessionStorage.removeItem(KEY);
      sessionStorage.removeItem(REGION_KEY);
    }
  } catch {
    /* storage unavailable: the session lives in memory only */
  }
}

/** `initialRole` starts the session already signed in as that demo account (used by tests). */
export function RoleProvider(props: { children: ReactNode; initialRole?: Role; initialRegion?: DemoRegion }) {
  return isGen3() ? <AccountProvider>{props.children}</AccountProvider> : <DemoProvider {...props} />;
}

function DemoProvider({ children, initialRole, initialRegion }: { children: ReactNode; initialRole?: Role; initialRegion?: DemoRegion }) {
  const [current, setCurrent] = useState<Role | null>(() => initialRole ?? readStored());
  const [region, setRegion] = useState<DemoRegion>(() => initialRegion ?? (initialRole ? 'IN' : readRegion()));
  // Without an explicit region the current one is kept, so the header's role switch stays in the same market.
  const signInDemo = useCallback((r: Role, reg?: DemoRegion) => {
    const next = reg ?? region;
    store(r, next);
    setRegion(next);
    setCurrent(r);
  }, [region]);
  const signOut = useCallback(() => {
    store(null);
    setRegion('IN');
    setCurrent(null);
  }, []);
  const value = useMemo<SessionValue>(() => {
    const role = current ?? 'landlord';
    return {
      signedIn: current !== null,
      role,
      region,
      actor: DEMO_REGION_ACTORS[region][role],
      profile: DEMO_REGION_PROFILES[region][role],
      signInDemo,
      signOut,
      account: null,
    };
  }, [current, region, signInDemo, signOut]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

/** There are no demo accounts on the real backend. */
const noDemo = () => {};

/** The same session shape, filled from the signed-in user and their profile. */
function AccountProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AccountState>({ status: 'loading' });
  // Only the newest read may answer: a slow one must not overwrite a later sign-in or sign-out.
  const latest = useRef(0);
  const read = useCallback(async () => {
    const mine = ++latest.current;
    let next: AccountState;
    try {
      const { gen3Auth } = await loadGen3();
      next = await gen3Auth.getSessionState();
    } catch (e) {
      next = { status: 'error', message: e instanceof Error ? e.message : 'Something went wrong. Try again.' };
    }
    if (mine === latest.current) setState(next);
    return next;
  }, []);
  const refresh = useCallback(async () => {
    await read();
  }, [read]);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  const [signOutFailed, setSignOutFailed] = useState(false);
  const signOut = useCallback(() => {
    void (async () => {
      setSignOutFailed(false);
      let threw = false;
      try {
        const { gen3Auth } = await loadGen3();
        await gen3Auth.signOut();
      } catch {
        threw = true;
      }
      // The backend can also answer with an error without throwing: the session itself is the proof.
      const after = await read();
      setSignOutFailed(after.status !== 'signed-out' && (threw || after.status !== 'error'));
    })();
  }, [read]);
  const value = useMemo<SessionValue>(() => {
    const ready = state.status === 'ready' ? state : null;
    const name = ready?.name ?? '';
    const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join('');
    const role = ready?.actor.role ?? 'landlord';
    return {
      signedIn: ready !== null,
      role,
      region: ready?.country === 'US' ? 'US' : 'IN',
      actor: ready?.actor ?? { role, userId: '' },
      profile: { name, initials, email: ready?.email ?? '', blurb: '' },
      signInDemo: noDemo,
      signOut,
      account: { state, refresh, signOutFailed: signOutFailed && state.status !== 'signed-out' },
    };
  }, [state, refresh, signOut, signOutFailed]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useRole(): SessionValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useRole must be used inside RoleProvider');
  return ctx;
}
