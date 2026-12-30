// The adapter with email verification on (the Gen 3 client is faked; nothing is sent).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fake, insert, resend, resetFake, signInEmail, signUpEmail } from './fakeBackend';

vi.mock('@aws-amplifygen3/backend-client-js', () => import('./fakeBackend'));

async function load() {
  vi.stubEnv('VITE_AMPLIFY_BACKEND_URL', 'http://localhost:3001');
  vi.stubEnv('VITE_AMPLIFY_BACKEND_PUBLISHABLE_KEY', 'hpk_v1.local');
  return import('../../../src/lib/gen3Api');
}

const account = { email: ' Asha@Mail.test ', password: 'longpassword', name: ' Asha Verma ' };
const callbackURL = `${window.location.origin}/sign-in`;

beforeEach(resetFake);

describe('sign-up', () => {
  it('with no session asks the person to check their email, and writes no profile', async () => {
    const { gen3Auth } = await load();
    await expect(gen3Auth.signUp(account)).resolves.toEqual({ status: 'verify-email' });
    expect(signUpEmail).toHaveBeenCalledWith({ email: 'Asha@Mail.test', password: 'longpassword', name: 'Asha Verma', callbackURL });
    expect(insert).not.toHaveBeenCalled();
  });

  it('answers the same for an address the backend says is already registered', async () => {
    fake.signUpResult.error = { code: 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL', status: 422, message: 'User already exists.' };
    const { gen3Auth } = await load();
    await expect(gen3Auth.signUp(account)).resolves.toEqual({ status: 'verify-email' });
  });

  it('never writes the profile into a session that belongs to someone else', async () => {
    fake.signUpResult.data.user = { id: 'other', email: 'other@mail.test', name: 'Other' };
    const { gen3Auth } = await load();
    await expect(gen3Auth.signUp({ ...account, role: 'tenant', country: 'IN' })).resolves.toEqual({ status: 'verify-email' });
    expect(insert).not.toHaveBeenCalled();
  });

  it('with a session and no role yet, sends the person to their profile', async () => {
    fake.signUpResult.data.user = { id: 'u1', email: 'asha@mail.test', name: 'Asha Verma' };
    const { gen3Auth } = await load();
    await expect(gen3Auth.signUp(account)).resolves.toEqual({ status: 'needs-profile' });
    expect(insert).not.toHaveBeenCalled();
  });

  it('reports an unreachable server and a throttle without calling them a mistake in the form', async () => {
    const { gen3Auth } = await load();
    fake.signUpResult.error = { status: 0, message: 'Failed to fetch' };
    await expect(gen3Auth.signUp(account)).rejects.toThrow(/reach the server/i);
    fake.signUpResult.error = { status: 429, code: 'over_request_rate_limit' };
    await expect(gen3Auth.signUp(account)).rejects.toThrow(/too many/i);
  });
});

describe('sign-in', () => {
  it('refused as unverified is its own error', async () => {
    fake.signInError = { code: 'EMAIL_NOT_VERIFIED', status: 403, message: 'Email not verified' };
    const { gen3Auth, EmailNotVerifiedError } = await load();
    await expect(gen3Auth.signIn('a@b.co', 'longpassword')).rejects.toBeInstanceOf(EmailNotVerifiedError);
  });

  it('a wrong password still says the two do not match', async () => {
    fake.signInError = { code: 'INVALID_EMAIL_OR_PASSWORD', status: 401 };
    const { gen3Auth } = await load();
    await expect(gen3Auth.signIn('a@b.co', 'longpassword')).rejects.toThrow(/do not match/i);
    expect(signInEmail).toHaveBeenCalledTimes(1);
  });

  it('the first sign-in after verification asks for a profile', async () => {
    const { gen3Auth, ProfileRequiredError } = await load();
    await expect(gen3Auth.signIn('asha@mail.test', 'longpassword')).rejects.toBeInstanceOf(ProfileRequiredError);
  });
});

describe('resend', () => {
  it('asks for a link back to this site', async () => {
    const { gen3Auth } = await load();
    await gen3Auth.resendVerification(' a@b.co ');
    expect(resend).toHaveBeenCalledWith({ email: 'a@b.co', callbackURL });
  });

  it('reports a throttle', async () => {
    fake.resendError = { status: 429, code: 'over_request_rate_limit' };
    const { gen3Auth } = await load();
    await expect(gen3Auth.resendVerification('a@b.co')).rejects.toThrow(/too many/i);
  });
});

describe('complete profile', () => {
  it('returns the existing profile when the insert conflicts, keeping the stored role', async () => {
    fake.user = { id: 'u1', email: 'a@b.co', name: 'A' };
    fake.profile = { user_id: 'u1', role: 'landlord', display_name: 'A', country: 'IN', phone: null };
    fake.insertError = { code: 'WRITE_CONFLICT', message: 'duplicate key value violates unique constraint "profiles_pkey"' };
    const { gen3Auth } = await load();
    await expect(gen3Auth.completeProfile({ name: 'A', role: 'tenant', country: 'IN' })).resolves.toEqual({ userId: 'u1', role: 'landlord' });
  });
});
