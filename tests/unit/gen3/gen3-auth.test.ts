// The browser adapter's sign-up and "complete your profile" path (the Gen 3 client is mocked; nothing is sent).
import { beforeEach, describe, expect, it, vi } from 'vitest';

const signUpEmail = vi.fn(async () => ({ data: { user: { id: 'u1' } }, error: null }));
const insert = vi.fn(async () => ({ error: null }));
let session: { user: { id: string } } | null = null;
let profileRow: { user_id: string } | null = null;

vi.mock('@aws-amplifygen3/backend-client-js', () => ({
  createClient: () => ({
    auth: {
      signUp: { email: signUpEmail },
      signIn: { email: async () => ({ error: null }) },
      getSession: async () => ({ data: { session } }),
    },
    from: () => ({
      insert,
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: profileRow, error: null }) }) }),
    }),
  }),
}));

async function load() {
  vi.stubEnv('VITE_AMPLIFY_BACKEND_URL', 'http://localhost:3001');
  vi.stubEnv('VITE_AMPLIFY_BACKEND_PUBLISHABLE_KEY', 'hpk_v1.local');
  return import('../../../src/lib/gen3Api');
}

const good = { email: 'a@b.co', password: 'longpassword', name: 'Ananya', role: 'landlord' as const, country: 'IN' as const, phone: '+919845012345' };

describe('gen3Auth sign-up validation (BE-07)', () => {
  beforeEach(() => {
    signUpEmail.mockClear();
    insert.mockClear();
    session = null;
    profileRow = null;
  });

  it('validates phone, role, name, email and password BEFORE any account is created', async () => {
    const { gen3Auth } = await load();
    const bad = [
      { ...good, phone: '123' },
      { ...good, role: 'admin' as never },
      { ...good, name: '   ' },
      { ...good, name: 'a\u0000b' },
      { ...good, country: 'FR' as never },
      { ...good, email: 'nope' },
      { ...good, password: 'short' },
    ];
    for (const input of bad) await expect(gen3Auth.signUp(input)).rejects.toThrow();
    expect(signUpEmail).not.toHaveBeenCalled();
    expect(insert).not.toHaveBeenCalled();
  });

  it('creates the account and then the profile for good input', async () => {
    const { gen3Auth } = await load();
    await expect(gen3Auth.signUp(good)).resolves.toEqual({ status: 'signed-in', actor: { userId: 'u1', role: 'landlord' } });
    expect(signUpEmail).toHaveBeenCalledTimes(1);
    expect(insert).toHaveBeenCalledWith({ user_id: 'u1', role: 'landlord', display_name: 'Ananya', country: 'IN', phone: '+919845012345' });
  });
});

describe('complete your profile', () => {
  beforeEach(() => {
    insert.mockClear();
    profileRow = null;
  });

  it('a signed-in person with no profile is asked for one, not told to sign up', async () => {
    session = { user: { id: 'u9' } };
    const { gen3Auth, ProfileRequiredError } = await load();
    await expect(gen3Auth.needsProfile()).resolves.toBe(true);
    await expect(gen3Auth.signIn('a@b.co', 'longpassword')).rejects.toBeInstanceOf(ProfileRequiredError);
    await expect(gen3Auth.completeProfile({ name: 'Rohan', role: 'tenant', country: 'IN' })).resolves.toEqual({ userId: 'u9', role: 'tenant' });
    expect(insert).toHaveBeenCalledWith({ user_id: 'u9', role: 'tenant', display_name: 'Rohan', country: 'IN', phone: null });
  });

  it('refuses a bad profile and a signed-out caller; someone with a profile needs nothing', async () => {
    const { gen3Auth } = await load();
    session = null;
    await expect(gen3Auth.completeProfile({ name: 'R', role: 'tenant', country: 'IN' })).rejects.toThrow();
    await expect(gen3Auth.needsProfile()).resolves.toBe(false);
    session = { user: { id: 'u9' } };
    await expect(gen3Auth.completeProfile({ name: 'R', role: 'tenant', country: 'IN', phone: '1' })).rejects.toThrow(/phone/i);
    profileRow = { user_id: 'u9' };
    await expect(gen3Auth.needsProfile()).resolves.toBe(false);
    expect(insert).not.toHaveBeenCalled();
  });
});
