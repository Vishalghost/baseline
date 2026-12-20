import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../../src/App';
import { DEMO_ACTORS } from '../../../src/domain/actor';
import type { Role } from '../../../src/domain/roles';
import { api, resetMockApi } from '../../../src/lib/api';
import { RoleProvider } from '../../../src/lib/role';

function renderAt(path: string, role?: Role) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <RoleProvider initialRole={role}>
        <App />
      </RoleProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  resetMockApi();
  sessionStorage.clear();
});

describe('review3: session and navigation', () => {
  it('BUG: demo bar "See what Rohan sees" strands the landlord on a tenancy the tenant cannot open (t-100 matches the t-1 prefix check)', async () => {
    const created = await api.createTenancy(DEMO_ACTORS.landlord, {
      address: 'Test Heights, Pune 411001',
      tenantEmail: 'tenant@example.com',
      depositCents: 5000000,
    });
    expect(created.id).toBe('t-100');
    renderAt(`/tenancies/${created.id}`, 'landlord');
    await screen.findByRole('heading', { level: 1, name: /Test Heights/ });
    await userEvent.click(screen.getByRole('button', { name: /See what Rohan Mehta sees/ }));
    // The tenant's home is the shared demo report; the tenant must not be left on an error for a foreign tenancy.
    expect(await screen.findByRole('heading', { level: 1, name: /Move-out report/ })).toBeInTheDocument();
  });

  it('BUG: the requested ?kind=MOVE_OUT query is dropped when a signed-out visitor is sent through sign-in', async () => {
    renderAt('/tenancies/t-1/capture?kind=MOVE_OUT');
    await userEvent.click(await screen.findByRole('button', { name: /Continue as Ananya/ }));
    expect(await screen.findByText(/move-out inspection/i)).toBeInTheDocument();
  });

  it('signed-out deep link to a protected page lands on sign-in, and sign-out returns to the landing page', async () => {
    renderAt('/dashboard');
    expect(await screen.findByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Continue as Ananya/ }));
    await screen.findByRole('heading', { level: 1, name: 'Tenancies' });
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(await screen.findByRole('heading', { level: 1, name: /No baseline, no deduction/ })).toBeInTheDocument();
    expect(sessionStorage.getItem('baseline.role')).toBeNull();
  });
});

describe('review3: issued tenancy is read-only in the UI', () => {
  it('BUG: tenancy detail of an ISSUED report still offers "Start recording" / "Add frames"', async () => {
    renderAt('/tenancies/t-1', 'tenant');
    await screen.findByRole('heading', { level: 1, name: /Prestige Lakeside/ });
    const insp = screen.getByRole('heading', { level: 2, name: 'Inspections' }).closest('section')!;
    expect(within(insp).queryAllByRole('link', { name: /start recording|add frames/i })).toHaveLength(0);
  });
});
