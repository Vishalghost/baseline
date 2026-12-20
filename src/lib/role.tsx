import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { DEMO_REGION_ACTORS, DEMO_REGION_PROFILES, type Actor, type DemoRegion, type Profile } from '../domain/actor';
import { isRole, type Role } from '../domain/roles';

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
export function RoleProvider({ children, initialRole, initialRegion }: { children: ReactNode; initialRole?: Role; initialRegion?: DemoRegion }) {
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
    };
  }, [current, region, signInDemo, signOut]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useRole(): SessionValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useRole must be used inside RoleProvider');
  return ctx;
}
