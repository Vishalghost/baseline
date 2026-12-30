// A stand-in for the Gen 3 client: auth and the `profiles` table only. Nothing is sent anywhere.
import { vi } from 'vitest';

export type AuthError = { code?: string; status?: number; message?: string } | null;
export interface Row { user_id: string; role: 'landlord' | 'tenant'; display_name: string; country: 'IN' | 'US'; phone: string | null }
type User = { id: string; email: string; name: string };

export const fake = {
  user: null as User | null,
  profile: null as Row | null,
  signUpResult: { data: { user: null as User | null, session: null as unknown }, error: null as AuthError },
  signInError: null as AuthError,
  /** What signing in successfully puts in the session. */
  signInUser: { id: 'u1', email: 'asha@mail.test', name: 'Asha Verma' } as User,
  resendError: null as AuthError,
  insertError: null as { code: string; message: string } | null,
};

export const signUpEmail = vi.fn<(params: unknown) => Promise<typeof fake.signUpResult>>(async () => {
  if (fake.signUpResult.data.user) fake.user = fake.signUpResult.data.user;
  return fake.signUpResult;
});
export const signInEmail = vi.fn<(params: unknown) => Promise<{ error: AuthError }>>(async () => {
  if (!fake.signInError) fake.user = fake.signInUser;
  return { error: fake.signInError };
});
export const resend = vi.fn<(params: unknown) => Promise<{ data: null; error: AuthError }>>(async () => ({ data: null, error: fake.resendError }));
export const insert = vi.fn(async (row: Row) => {
  if (!fake.insertError) fake.profile = row;
  return { error: fake.insertError };
});
export const signOut = vi.fn(async () => {
  fake.user = null;
  return { error: null };
});

export const createClient = () => ({
  auth: {
    signUp: { email: signUpEmail },
    signIn: { email: signInEmail },
    signOut,
    resendVerificationEmail: resend,
    getSession: async () => ({ data: { session: fake.user ? { user: fake.user } : null }, error: null }),
  },
  from: () => ({
    insert,
    select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: fake.profile, error: null }) }) }),
  }),
});

export function resetFake() {
  fake.user = null;
  fake.profile = null;
  fake.signUpResult = { data: { user: null, session: null }, error: null };
  fake.signInError = null;
  fake.resendError = null;
  fake.insertError = null;
  for (const f of [signUpEmail, signInEmail, resend, insert, signOut]) f.mockClear();
  sessionStorage.clear();
}
