import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../../src/App';
import { resetMockApi } from '../../../src/lib/api';
import { RoleProvider } from '../../../src/lib/role';
import type { Role } from '../../../src/domain/roles';

/** `role` signs in as that demo account; null starts signed out. */
function renderAt(path: string, role: Role | null = 'landlord') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <RoleProvider {...(role ? { initialRole: role } : {})}>
        <App />
      </RoleProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  sessionStorage.clear();
  resetMockApi();
});

describe('app shell', () => {
  it('renders the landing pitch, demo account cards and disclaimer', () => {
    renderAt('/', null);
    expect(screen.getByRole('heading', { level: 1, name: /no baseline, no deduction/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Continue as Ananya — Landlord/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Continue as Rohan — Tenant/ })).toBeInTheDocument();
    expect(screen.getByText(/not legal advice/i)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/placeholder/i);
  });

  it('lists tenancies on the dashboard with rupee deposits', async () => {
    renderAt('/dashboard');
    expect(await screen.findByRole('link', { name: /Prestige Lakeside/ })).toBeInTheDocument();
    expect(screen.getByText('₹1,50,000.00')).toBeInTheDocument();
  });

  it('shows Dispute only to the tenant, reached through the demo bar', async () => {
    renderAt('/tenancies/t-1/report');
    await screen.findByRole('heading', { level: 1, name: /move-out report/i });
    expect(screen.queryByRole('button', { name: /dispute/i })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: /See what Rohan Mehta sees/ }));
    expect((await screen.findAllByRole('button', { name: /dispute/i })).length).toBeGreaterThan(0);
  });

  it('renders 404 for unknown routes', () => {
    renderAt('/nope');
    expect(screen.getAllByText('Page not found').length).toBeGreaterThan(0);
  });
});

describe('sign-in and sessions', () => {
  it.each(['/dashboard', '/tenancies/t-1', '/tenancies/t-1/report', '/price-list'])(
    'sends a signed-out visitor from %s to /sign-in',
    async (path) => {
      renderAt(path, null);
      expect(await screen.findByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: /move-out report/i })).toBeNull();
    },
  );

  it('offers two demo accounts and a disabled email form, with no placeholder wording', () => {
    renderAt('/sign-in', null);
    expect(screen.getByRole('button', { name: /Continue as Ananya — Landlord/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Continue as Rohan — Tenant/ })).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toBeDisabled();
    expect(screen.getByLabelText('Password')).toBeDisabled();
    expect(screen.getByText(/Accounts open at launch/)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/placeholder/i);
  });

  it('signs in as a demo account, shows the identity chip, and signs out to the landing page', async () => {
    const user = userEvent.setup();
    renderAt('/sign-in', null);
    await user.click(screen.getByRole('button', { name: /Continue as Ananya — Landlord/ }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Tenancies' })).toBeInTheDocument();
    const header = within(screen.getByRole('banner'));
    expect(header.getByText('Ananya Rao')).toBeInTheDocument();
    expect(header.getByText('Landlord')).toBeInTheDocument();
    expect(screen.getByText(/Demo sandbox/)).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: /demo role/i })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(await screen.findByRole('heading', { level: 1, name: /no baseline/i })).toBeInTheDocument();
    expect(sessionStorage.getItem('baseline.role')).toBeNull();
  });

  it('returns to the page the visitor wanted after demo sign-in', async () => {
    renderAt('/tenancies/t-1/report', null);
    await userEvent.click(await screen.findByRole('button', { name: /Continue as Rohan — Tenant/ }));
    expect(await screen.findByRole('heading', { level: 1, name: /move-out report/i })).toBeInTheDocument();
  });
});
