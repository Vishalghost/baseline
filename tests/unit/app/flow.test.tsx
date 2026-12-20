import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../../src/App';
import { DEMO_ACTORS } from '../../../src/domain/actor';
import { ReportBody } from '../../../src/features/report/Report';
import { ReviewBody } from '../../../src/features/review/Review';
import { api, resetMockApi } from '../../../src/lib/api';
import { RoleProvider } from '../../../src/lib/role';

function renderAt(path: string, role: 'landlord' | 'tenant') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <RoleProvider initialRole={role}>
        <App />
      </RoleProvider>
    </MemoryRouter>,
  );
}

const card = async (heading: string) => {
  const h = await screen.findByRole('heading', { level: 2, name: heading });
  return within(h.closest('li')!);
};

beforeEach(() => resetMockApi());

describe('role guard', () => {
  it('shows tenants a not-available state on the review route, with no decision buttons', async () => {
    renderAt('/tenancies/t-2/review', 'tenant');
    expect(await screen.findByText(/not available for tenants/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Confirm' })).toBeNull();
    expect(screen.queryByText(/Needs review/)).toBeNull();
  });

  it('guards the price list and hides its nav link from tenants', async () => {
    renderAt('/price-list', 'tenant');
    expect(await screen.findByText(/not available for tenants/i)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Price list' })).toBeNull();
  });

  it('lets the landlord in', async () => {
    renderAt('/tenancies/t-2/review', 'landlord');
    expect(await screen.findByText('Counter edge', { exact: false })).toBeInTheDocument();
  });

  it('reacts when the demo bar switches to the other side while on the page', async () => {
    renderAt('/tenancies/t-2/review', 'landlord');
    await screen.findAllByRole('button', { name: 'Confirm' });
    await userEvent.click(screen.getByRole('button', { name: /See what Rohan Mehta sees/ }));
    // The review page is landlord-only, so the switch lands on the tenant's own home.
    expect(await screen.findByRole('heading', { level: 1, name: 'Move-out report' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Confirm' })).toBeNull();
  });
});

describe('error states', () => {
  it('renders a not-found ErrorState for a tenancy that is not the tenant\'s', async () => {
    renderAt('/tenancies/t-2', 'tenant');
    expect(await screen.findByRole('alert')).toHaveTextContent(/not found/i);
    expect(screen.queryByRole('heading', { level: 1, name: /Sobha Dream Acres/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /try again/i })).toBeNull();
  });

  it('renders not-found for a report on someone else\'s tenancy and for unknown ids', async () => {
    renderAt('/tenancies/t-3/report', 'landlord');
    expect(await screen.findByRole('alert')).toHaveTextContent(/not found/i);
  });

  it('keeps capture landlord-only: a tenant gets the role guard, not the camera', async () => {
    renderAt('/tenancies/t-2/capture', 'tenant');
    expect(await screen.findByText(/not available for tenants/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Kitchen' })).toBeNull();
  });

  it('keeps capture behind the tenancy check for a landlord who does not own it', async () => {
    renderAt('/tenancies/t-3/capture', 'landlord');
    expect(await screen.findByRole('alert')).toHaveTextContent(/not found/i);
    expect(screen.queryByRole('button', { name: 'Kitchen' })).toBeNull();
  });

  it('shows a single heading on the 404 page', () => {
    renderAt('/nope', 'landlord');
    expect(screen.getAllByRole('heading', { name: 'Page not found' })).toHaveLength(1);
  });
});

describe('confirm, issue, report', () => {
  it('disables Confirm until a price item is chosen', async () => {
    renderAt('/tenancies/t-2/review', 'landlord');
    const c = await card('Kitchen: Counter edge');
    expect(c.getByRole('button', { name: 'Confirm' })).toBeDisabled();
    await userEvent.selectOptions(c.getByLabelText('Price-list item'), 'p-3');
    expect(c.getByRole('button', { name: 'Confirm' })).toBeEnabled();
    expect(c.getByText('₹4,500.00')).toBeInTheDocument();
  });

  it('persists decisions across remount, gates Issue on pending items, then locks the review', async () => {
    const user = userEvent.setup();
    const first = renderAt('/tenancies/t-2/review', 'landlord');
    const c = await card('Kitchen: Counter edge');
    const issue = screen.getByRole('button', { name: 'Issue report' });
    expect(issue).toBeDisabled();
    expect(screen.getByText(/3 remaining items/)).toBeInTheDocument();
    await user.selectOptions(c.getByLabelText('Price-list item'), 'p-3');
    await user.click(c.getByRole('button', { name: 'Confirm' }));
    expect(await c.findByText('Confirmed')).toBeInTheDocument();
    first.unmount();

    const again = renderAt('/tenancies/t-2/review', 'landlord');
    expect(await (await card('Kitchen: Counter edge')).findByText('Confirmed')).toBeInTheDocument();
    for (const name of ['Living room: Window sill', 'Bedroom: Carpet near door']) {
      await user.click((await card(name)).getByRole('button', { name: 'Reject' }));
      expect(await (await card(name)).findByText('Rejected')).toBeInTheDocument();
    }
    await user.click(screen.getByRole('button', { name: 'Issue report' }));
    expect(await screen.findByText(/Report issued — changes are locked/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Confirm' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Reject' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Issue report' })).toBeNull();
    again.unmount();

    renderAt('/tenancies/t-2/report', 'landlord');
    await screen.findByRole('heading', { level: 2, name: 'Kitchen: Counter edge' });
    expect(screen.queryByRole('heading', { level: 2, name: 'Bedroom: Carpet near door' })).toBeNull();
    const total = (await screen.findByText('Total deductions')).closest('tr')!;
    expect(within(total).getByText('₹4,500.00')).toBeInTheDocument();
  });

  it('shows an issued tenancy read-only with no way to change it', async () => {
    renderAt('/tenancies/t-1/review', 'landlord');
    expect(await screen.findByText(/Report issued — changes are locked/)).toBeInTheDocument();
    await card('Kitchen: Counter edge');
    expect(screen.queryByRole('button', { name: 'Confirm' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Issue report' })).toBeNull();
    expect(screen.getAllByLabelText('Price-list item').every((el) => (el as HTMLSelectElement).disabled)).toBe(true);
  });

  it('lets fresh data replace local review edits (ReviewBody)', async () => {
    const landlordActor = DEMO_ACTORS.landlord;
    const load = async () => ({
      findings: await api.listFindings(landlordActor, 't-2'),
      prices: await api.listPriceItems(landlordActor),
      tenancy: await api.getTenancy(landlordActor, 't-2'),
    });
    const stale = await load();
    const view = render(
      <RoleProvider initialRole="landlord"><ReviewBody data={stale} /></RoleProvider>,
    );
    const c = within((await screen.findByRole('heading', { level: 2, name: 'Bedroom: Carpet near door' })).closest('li')!);
    await userEvent.click(c.getByRole('button', { name: 'Reject' }));
    expect(await c.findByText('Rejected')).toBeInTheDocument();
    resetMockApi();
    view.rerender(<RoleProvider initialRole="landlord"><ReviewBody data={await load()} /></RoleProvider>);
    const fresh = within((await screen.findByRole('heading', { level: 2, name: 'Bedroom: Carpet near door' })).closest('li')!);
    expect(fresh.getByText('Needs review')).toBeInTheDocument();
  });

  it('drops local dispute overrides when the report reloads (ReportBody)', async () => {
    const user = userEvent.setup();
    const load = async () => (await api.getReport(DEMO_ACTORS.tenant, 't-1'))!;
    const view = render(
      <MemoryRouter><RoleProvider initialRole="tenant"><ReportBody report={await load()} id="t-1" /></RoleProvider></MemoryRouter>,
    );
    const c = await card('Living room: North wall');
    await user.click(c.getByRole('button', { name: /^Dispute Living room North wall/ }));
    await user.type(c.getByLabelText(/why do you dispute/i), 'Was there before.');
    await user.click(c.getByRole('button', { name: /Submit dispute/ }));
    expect(await c.findByText('Disputed')).toBeInTheDocument();
    resetMockApi();
    view.rerender(<MemoryRouter><RoleProvider initialRole="tenant"><ReportBody report={await load()} id="t-1" /></RoleProvider></MemoryRouter>);
    const fresh = await card('Living room: North wall');
    expect(fresh.queryByText('Disputed')).toBeNull();
    expect(fresh.getByRole('button', { name: /^Dispute Living room North wall/ })).toBeEnabled();
  });
});

describe('dispute', () => {
  it('lets the tenant dispute once, then shows the AI original, and remembers it', async () => {
    const user = userEvent.setup();
    const first = renderAt('/tenancies/t-1/report', 'tenant');
    const c = await card('Living room: North wall');
    expect(c.queryByText(/Show AI/)).toBeNull();
    await user.click(c.getByRole('button', { name: /^Dispute Living room North wall/ }));
    await user.type(c.getByLabelText(/why do you dispute/i), 'That scuff was there at move-in.');
    await user.click(c.getByRole('button', { name: /Submit dispute/ }));

    expect(await c.findByText('Disputed')).toBeInTheDocument();
    expect(c.getByRole('button', { name: /^Dispute Living room North wall/ })).toBeDisabled();
    await user.click(c.getByText(/Show AI.s original suggestion/));
    expect(c.getByText(/15 cm scuff/)).toBeInTheDocument();

    const total = screen.getByText('Total deductions').closest('tr')!;
    // Disputing does not remove a charge from the total; it moves into "of which disputed".
    expect(within(total).getByText('₹5,300.00')).toBeInTheDocument();
    const disputedRow = screen.getByText('Of which disputed by tenant').closest('tr')!;
    expect(within(disputedRow).getByText('₹5,300.00')).toBeInTheDocument();
    first.unmount();

    renderAt('/tenancies/t-1/report', 'tenant');
    const again = await card('Living room: North wall');
    expect(await again.findByRole('button', { name: /^Dispute Living room North wall/ })).toBeDisabled();
  });

  it('shows the tenant only confirmed items', async () => {
    renderAt('/tenancies/t-1/report', 'tenant');
    await screen.findByRole('heading', { level: 2, name: 'Living room: North wall' });
    expect(screen.queryByRole('heading', { level: 2, name: 'Kitchen: Counter edge' })).toBeNull();
  });
});

describe('shell behaviour', () => {
  it('moves focus to main and sets the title on route change', async () => {
    renderAt('/dashboard', 'landlord');
    await screen.findByRole('link', { name: /Prestige Lakeside/ });
    expect(document.title).toBe('Tenancies · Baseline');
    await userEvent.click(screen.getByRole('link', { name: 'Price list' }));
    expect(document.title).toBe('Price list · Baseline');
    expect(screen.getByRole('main')).toHaveFocus();
  });

  it('does not wrap the invite input in a status region', async () => {
    renderAt('/tenancies/t-1', 'landlord');
    await userEvent.click(await screen.findByRole('button', { name: 'Create invite link' }));
    const input = await screen.findByLabelText('Invite link');
    expect(input.closest('[role="status"]')).toBeNull();
  });

  it('capture chips are plain buttons, not toggles', async () => {
    renderAt('/tenancies/t-5/capture?kind=MOVE_OUT', 'landlord');
    expect(await screen.findByRole('button', { name: 'Kitchen' })).not.toHaveAttribute('aria-pressed');
  });
});

describe('new tenancy and invites', () => {
  it('creates a tenancy from the dashboard modal and opens it', async () => {
    const user = userEvent.setup();
    renderAt('/dashboard', 'landlord');
    await user.click(await screen.findByRole('button', { name: /New tenancy/ }));
    const dialog = within(await screen.findByRole('dialog', { name: 'New tenancy' }));
    await user.type(dialog.getByLabelText('Property address'), 'Mantri Espana, Bellandur, Bengaluru 560103');
    await user.type(dialog.getByLabelText(/Flat or unit/), 'Flat 7C');
    await user.type(dialog.getByLabelText('Tenant email'), 'kavya@example.com');
    await user.type(dialog.getByLabelText(/Security deposit/), '90,000');
    await user.click(dialog.getByRole('button', { name: 'Create tenancy' }));
    expect(await screen.findByRole('heading', { level: 1, name: /Mantri Espana/ })).toBeInTheDocument();
    expect(screen.getByText('₹90,000.00')).toBeInTheDocument();
    expect((await api.listTenancies(DEMO_ACTORS.landlord)).map((t) => t.id)).toContain('t-100');
  });

  it('shows a validation error and closes on Escape', async () => {
    const user = userEvent.setup();
    renderAt('/dashboard', 'landlord');
    await user.click(await screen.findByRole('button', { name: /New tenancy/ }));
    const dialog = within(await screen.findByRole('dialog'));
    await user.type(dialog.getByLabelText('Property address'), 'Somewhere');
    await user.type(dialog.getByLabelText('Tenant email'), 'a@b.co');
    await user.type(dialog.getByLabelText(/Security deposit/), 'lots');
    await user.click(dialog.getByRole('button', { name: 'Create tenancy' }));
    expect(await dialog.findByRole('alert')).toHaveTextContent(/deposit in rupees/i);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('hides New tenancy from tenants', async () => {
    renderAt('/dashboard', 'tenant');
    await screen.findByRole('heading', { level: 1, name: 'Tenancies' });
    expect(screen.queryByRole('button', { name: /New tenancy/ })).toBeNull();
  });

  it('offers a WhatsApp share link carrying the invite url', async () => {
    renderAt('/tenancies/t-1', 'landlord');
    await userEvent.click(await screen.findByRole('button', { name: 'Create invite link' }));
    const share = await screen.findByRole('link', { name: /Share on WhatsApp/ });
    const href = share.getAttribute('href')!;
    expect(href.startsWith('https://wa.me/?text=')).toBe(true);
    const text = decodeURIComponent(href.slice('https://wa.me/?text='.length));
    const invite = (screen.getByLabelText('Invite link') as HTMLInputElement).value;
    expect(text).toContain(invite);
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeInTheDocument();
  });
});

describe('review bar and tenant report arithmetic', () => {
  it('tracks reviewed count and running total in the sticky bar', async () => {
    const user = userEvent.setup();
    renderAt('/tenancies/t-2/review', 'landlord');
    expect(await screen.findByText('0 of 3 reviewed')).toBeInTheDocument();
    const c = await card('Kitchen: Counter edge');
    await user.selectOptions(c.getByLabelText('Price-list item'), 'p-3');
    await user.click(c.getByRole('button', { name: 'Confirm' }));
    expect(await screen.findByText('1 of 3 reviewed')).toBeInTheDocument();
    expect(screen.getByText('Running total').nextSibling).toHaveTextContent('₹4,500.00');
  });

  it('shows deposit minus deductions equals refund on the report', async () => {
    renderAt('/tenancies/t-1/report', 'tenant');
    const fig = await screen.findByRole('region', { name: 'Deposit summary' });
    expect(within(fig).getByText('₹1,50,000.00')).toBeInTheDocument();
    expect(within(fig).getByText('₹5,300.00')).toBeInTheDocument();
    expect(within(fig).getByText('₹1,44,700.00')).toBeInTheDocument();
  });
});
