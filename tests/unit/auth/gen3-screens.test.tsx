// Sign-in, sign-up and complete-profile with VITE_BACKEND=gen3 (the Gen 3 client is faked).
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../../src/App';
import { RoleProvider } from '../../../src/lib/role';
import { fake, insert, resend, resetFake, signOut, signUpEmail } from './fakeBackend';

vi.mock('@aws-amplifygen3/backend-client-js', () => import('./fakeBackend'));

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <RoleProvider>
        <App />
      </RoleProvider>
    </MemoryRouter>,
  );
}

const user = () => userEvent.setup();
const heading = (name: RegExp) => screen.findByRole('heading', { level: 1, name });
const signedInWithoutProfile = () => {
  fake.user = { id: 'u1', email: 'asha@mail.test', name: 'Asha Verma' };
};
const profile = () => ({ user_id: 'u1', role: 'landlord' as const, display_name: 'Asha Verma', country: 'IN' as const, phone: null });

beforeEach(() => {
  vi.stubEnv('VITE_BACKEND', 'gen3');
  vi.stubEnv('VITE_AMPLIFY_BACKEND_URL', 'http://localhost:3001');
  vi.stubEnv('VITE_AMPLIFY_BACKEND_PUBLISHABLE_KEY', 'hpk_v1.local');
  resetFake();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

async function fillSignIn(u: ReturnType<typeof user>) {
  await u.type(screen.getByLabelText('Email'), 'asha@mail.test');
  await u.type(screen.getByLabelText('Password'), 'longpassword');
  await u.click(screen.getByRole('button', { name: 'Sign in', hidden: false }));
}

describe('gen3 sign-in and sign-up', () => {
  it('shows real accounts, not demo ones', async () => {
    renderAt('/sign-in');
    await heading(/^sign in$/i);
    expect(screen.getByLabelText('Email')).toBeEnabled();
    expect(screen.queryByText(/demo/i, { selector: 'h2, h3' })).not.toBeInTheDocument();
  });

  it('sign-up without a session says to check the email, with resend held for a minute', async () => {
    const u = user();
    renderAt('/sign-in');
    await heading(/^sign in$/i);
    await u.click(screen.getByRole('button', { name: /create an account/i }));
    await u.type(screen.getByLabelText('Name'), 'Asha Verma');
    await u.type(screen.getByLabelText('Email'), 'asha@mail.test');
    await u.type(screen.getByLabelText('Password'), 'longpassword');
    await u.click(screen.getByRole('button', { name: /^create account$/i }));
    await heading(/check your email/i);
    expect(signUpEmail).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/if asha@mail\.test can be used for a new account/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /send the link again/i })).toBeDisabled();
    expect(screen.getByText(/in \d+ seconds/i)).toBeInTheDocument();
  });

  it('shows sign-up field errors accessibly and creates nothing', async () => {
    const u = user();
    renderAt('/sign-in');
    await heading(/^sign in$/i);
    await u.click(screen.getByRole('button', { name: /create an account/i }));
    await u.click(screen.getByRole('button', { name: /^create account$/i }));
    const name = screen.getByLabelText('Name');
    expect(name).toHaveAttribute('aria-invalid', 'true');
    expect(name).toHaveAccessibleDescription(/enter your name/i);
    expect(name).toHaveFocus();
    expect(screen.getByLabelText('Password')).toHaveAccessibleDescription(/at least 10/i);
    expect(signUpEmail).not.toHaveBeenCalled();
  });

  it('an unverified sign-in has its own message, and resend opens after 60 seconds', async () => {
    fake.signInError = { code: 'EMAIL_NOT_VERIFIED', status: 403 };
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const u = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
    renderAt('/sign-in');
    await heading(/^sign in$/i);
    await fillSignIn(u);
    expect(await screen.findByText(/confirm your email address/i)).toBeInTheDocument();
    expect(screen.queryByText(/do not match/i)).not.toBeInTheDocument();
    const again = screen.getByRole('button', { name: /send the link again/i });
    expect(again).toBeDisabled();
    act(() => void vi.advanceTimersByTime(61_000));
    expect(again).toBeEnabled();
    fireEvent.click(again);
    expect(await screen.findByText(/if a new link is due/i)).toBeInTheDocument();
    expect(resend).toHaveBeenCalledWith({ email: 'asha@mail.test', callbackURL: `${window.location.origin}/sign-in` });
    expect(again).toBeDisabled();
  });

  it('sends a first sign-in with no profile to complete it', async () => {
    const u = user();
    renderAt('/sign-in');
    await heading(/^sign in$/i);
    await fillSignIn(u);
    await heading(/complete your profile/i);
  });
});

describe('complete profile', () => {
  it('is where a signed-in person without a profile is sent from a protected page', async () => {
    signedInWithoutProfile();
    renderAt('/dashboard');
    await heading(/complete your profile/i);
    expect(screen.getByLabelText('Name')).toHaveValue('Asha Verma');
    expect(screen.getByText(/cannot be changed later/i)).toBeInTheDocument();
  });

  it('sends a signed-out visitor to sign-in, and someone with a profile away', async () => {
    const first = renderAt('/complete-profile');
    await heading(/^sign in$/i);
    first.unmount();
    signedInWithoutProfile();
    fake.profile = profile();
    renderAt('/complete-profile');
    await heading(/^(tenancies|your home)$/i);
    expect(screen.queryByRole('heading', { name: /complete your profile/i })).not.toBeInTheDocument();
  });

  it('shows validation errors accessibly and saves nothing', async () => {
    signedInWithoutProfile();
    const u = user();
    renderAt('/complete-profile');
    await heading(/complete your profile/i);
    await u.clear(screen.getByLabelText('Name'));
    await u.click(screen.getByRole('button', { name: /save profile/i }));
    expect(screen.getByLabelText('Name')).toHaveAccessibleDescription(/enter your name/i);
    expect(screen.getByLabelText('Name')).toHaveFocus();
    expect(screen.getByRole('group', { name: /your role/i })).toHaveAccessibleDescription(/choose landlord or tenant/i);
    expect(screen.getByLabelText('Country')).toHaveAttribute('aria-invalid', 'true');
    await u.selectOptions(screen.getByLabelText('Country'), 'US');
    await u.type(screen.getByLabelText(/phone/i), '123');
    await u.click(screen.getByRole('button', { name: /save profile/i }));
    expect(screen.getByLabelText(/phone/i)).toHaveAccessibleDescription(/valid phone number/i);
    expect(insert).not.toHaveBeenCalled();
  });

  async function fill(u: ReturnType<typeof user>, role: RegExp) {
    await heading(/complete your profile/i);
    await u.click(screen.getByRole('radio', { name: role }));
    await u.selectOptions(screen.getByLabelText('Country'), 'IN');
    await u.type(screen.getByLabelText(/phone/i), '98450 12345');
    await u.click(screen.getByRole('button', { name: /save profile/i }));
  }

  it('saves the profile and moves on', async () => {
    signedInWithoutProfile();
    const u = user();
    renderAt('/complete-profile');
    await fill(u, /tenant/i);
    await heading(/^(tenancies|your home)$/i);
    expect(insert).toHaveBeenCalledWith({ user_id: 'u1', role: 'tenant', display_name: 'Asha Verma', country: 'IN', phone: '+919845012345' });
  });

  it('when the profile already exists with another role, says so and continues', async () => {
    signedInWithoutProfile();
    const u = user();
    renderAt('/complete-profile');
    await heading(/complete your profile/i);
    fake.profile = profile();
    fake.insertError = { code: 'WRITE_CONFLICT', message: 'duplicate key' };
    await fill(u, /tenant/i);
    expect(await screen.findByText(/already have a profile as a landlord/i)).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: /continue/i }));
    await heading(/^(tenancies|your home)$/i);
  });

  it('can sign out instead', async () => {
    signedInWithoutProfile();
    const u = user();
    renderAt('/complete-profile');
    await heading(/complete your profile/i);
    await u.click(screen.getByRole('button', { name: /sign out/i }));
    await heading(/^sign in$/i);
    expect(signOut).toHaveBeenCalled();
  });
});
