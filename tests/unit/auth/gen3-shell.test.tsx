// The header, the landing page and failure handling with VITE_BACKEND=gen3 (the Gen 3 client is faked).
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../../src/App';
import { titleFor } from '../../../src/components/AppLayout';
import { RoleProvider } from '../../../src/lib/role';
import { fake, resetFake, signOut } from './fakeBackend';

vi.mock('@aws-amplifygen3/backend-client-js', () => import('./fakeBackend'));

/** Stands in for a code chunk that cannot be fetched. */
const chunk = vi.hoisted(() => ({ fails: false }));
vi.mock('../../../src/features/auth/backendMode', async (original) => {
  const real = await original<typeof import('../../../src/features/auth/backendMode')>();
  return { ...real, loadGen3: () => (chunk.fails ? Promise.reject(new TypeError('Failed to fetch dynamically imported module')) : real.loadGen3()) };
});

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <RoleProvider>
        <App />
      </RoleProvider>
    </MemoryRouter>,
  );

const signedIn = (withProfile: boolean) => {
  fake.user = { id: 'u1', email: 'asha@mail.test', name: 'Asha Verma' };
  if (withProfile) fake.profile = { user_id: 'u1', role: 'landlord', display_name: 'Asha Verma', country: 'IN', phone: null };
};

beforeEach(() => {
  vi.stubEnv('VITE_BACKEND', 'gen3');
  vi.stubEnv('VITE_AMPLIFY_BACKEND_URL', 'http://localhost:3001');
  vi.stubEnv('VITE_AMPLIFY_BACKEND_PUBLISHABLE_KEY', 'hpk_v1.local');
  chunk.fails = false;
  resetFake();
});
afterEach(() => vi.unstubAllEnvs());

describe('failures', () => {
  it('shows a form error and re-enables sign-in when the code cannot be loaded', async () => {
    const u = userEvent.setup();
    renderAt('/sign-in');
    await u.type(await screen.findByLabelText('Email'), 'asha@mail.test');
    await u.type(screen.getByLabelText('Password'), 'longpassword');
    chunk.fails = true;
    const form = screen.getByLabelText('Password').closest('form')!;
    await u.click(within(form).getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/reload the page/i);
    expect(within(form).getByRole('button', { name: 'Sign in' })).toBeEnabled();
  });

  it.each([
    ['throws', () => signOut.mockRejectedValueOnce(new Error('boom'))],
    ['answers with an error and keeps the session', () => signOut.mockImplementationOnce(async () => ({ error: null }))],
  ])('says so when signing out %s', async (_how, arrange) => {
    signedIn(true);
    arrange();
    const u = userEvent.setup();
    renderAt('/');
    await u.click(await screen.findByRole('button', { name: 'Sign out' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not sign you out/i);
    await u.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(await screen.findByRole('link', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('header', () => {
  it('has no demo bar for a signed-in person', async () => {
    signedIn(true);
    renderAt('/help');
    await screen.findByRole('button', { name: 'Sign out' });
    expect(screen.queryByText(/demo sandbox/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /reset demo data|see what/i })).not.toBeInTheDocument();
  });

  it('offers no "Sign in" link to someone signed in without a profile', async () => {
    signedIn(false);
    renderAt('/complete-profile');
    await screen.findByRole('heading', { name: /complete your profile/i });
    expect(screen.queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument();
  });

  it('titles the profile page', () => {
    expect(titleFor('/complete-profile')).toBe('Complete your profile · Baseline');
    vi.stubEnv('VITE_BACKEND', '');
    expect(titleFor('/complete-profile')).toBe('Page not found · Baseline');
  });
});

describe('landing page', () => {
  it('leads to sign-in and account creation, with no demo accounts', async () => {
    const u = userEvent.setup();
    renderAt('/');
    const link = screen.getByRole('link', { name: /sign in or create an account/i });
    expect(screen.queryByRole('button', { name: /continue as/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/demo|no signup/i)).not.toBeInTheDocument();
    await u.click(link);
    expect(await screen.findByRole('button', { name: /create an account/i })).toBeInTheDocument();
  });
});
