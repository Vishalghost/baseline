import type { Role } from './roles';

/** The caller of every Api method. The real backend derives this from the signed-in session. */
export interface Actor {
  role: Role;
  userId: string;
}

/** What the UI shows about a signed-in person. */
export interface Profile {
  name: string;
  initials: string;
  email: string;
  /** One line shown on the demo account card. */
  blurb: string;
  /** Demo landlords only: their own phone (E.164), shown to their tenants. */
  phone?: string;
}

/** Which demo market a signed-in demo account belongs to. */
export type DemoRegion = 'IN' | 'US';

export const DEMO_LANDLORD_ID = 'u-landlord-ananya';
export const DEMO_TENANT_ID = 'u-tenant-rohan';

/** One demo user per role. Signing in as a demo account picks one of these. */
export const DEMO_ACTORS: Record<Role, Actor> = {
  landlord: { role: 'landlord', userId: DEMO_LANDLORD_ID },
  tenant: { role: 'tenant', userId: DEMO_TENANT_ID },
};

export const DEMO_PROFILES: Record<Role, Profile> = {
  landlord: {
    name: 'Ananya Rao',
    initials: 'AR',
    email: 'ananya@demo.baseline.example',
    blurb: 'Review 3 AI findings and issue the report',
    phone: '+919845012345',
  },
  tenant: {
    name: 'Rohan Mehta',
    initials: 'RM',
    email: 'rohan@demo.baseline.example',
    blurb: 'See what you are being charged for and dispute a line',
  },
};

/** Where a demo account lands after signing in. */
export const DEMO_HOME: Record<Role, string> = {
  landlord: '/dashboard',
  tenant: '/tenancies/t-1/report',
};

export const DEMO_US_LANDLORD_ID = 'u-landlord-maria';
export const DEMO_US_TENANT_ID = 'u-tenant-jordan';

/** The US demo pair (Austin, TX, in dollars). Fictional people; phone numbers are in the reserved 555-01xx range. */
export const DEMO_US_ACTORS: Record<Role, Actor> = {
  landlord: { role: 'landlord', userId: DEMO_US_LANDLORD_ID },
  tenant: { role: 'tenant', userId: DEMO_US_TENANT_ID },
};

export const DEMO_US_PROFILES: Record<Role, Profile> = {
  landlord: {
    name: 'Maria Alvarez',
    initials: 'MA',
    email: 'maria@demo.baseline.example',
    blurb: 'Austin, TX: an AC problem and a leaking faucet, in dollars',
    phone: '+15125550134',
  },
  tenant: {
    name: 'Jordan Lee',
    initials: 'JL',
    email: 'jordan@demo.baseline.example',
    blurb: 'Austin, TX: report a problem and follow the fix',
  },
};

export const DEMO_US_HOME: Record<Role, string> = {
  landlord: '/dashboard',
  tenant: '/tenancies/t-6',
};

export const DEMO_REGION_ACTORS: Record<DemoRegion, Record<Role, Actor>> = { IN: DEMO_ACTORS, US: DEMO_US_ACTORS };
export const DEMO_REGION_PROFILES: Record<DemoRegion, Record<Role, Profile>> = { IN: DEMO_PROFILES, US: DEMO_US_PROFILES };
export const DEMO_REGION_HOME: Record<DemoRegion, Record<Role, string>> = { IN: DEMO_HOME, US: DEMO_US_HOME };
