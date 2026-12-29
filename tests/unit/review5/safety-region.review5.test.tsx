import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { api, resetMockApi } from '../../../src/lib/api';
import { L, USL, UST, renderAt, usTenancyOfIndianLandlord } from './helpers';

beforeEach(() => {
  sessionStorage.clear();
  resetMockApi();
});

describe('review5: US market', () => {
  it.each([
    ['gas leak', 'Gas smell in the kitchen', 'Strong smell of gas near the stove'],
    ['electrical spark', 'Outlet sparking', 'The outlet sparked and there is a burning smell'],
  ])('BUG: US tenant with a %s emergency is told to call 112, not 911', async (_n, title, description) => {
    const issue = await api.createIssue(UST, 't-6', { room: 'Kitchen', title, description, photo: null });
    renderAt(`/issues/${issue.id}`, 'tenant', 'US');
    const tip = (await screen.findByText('Stay safe while you wait.')).closest('[role="note"]')!;
    expect(tip.textContent).not.toMatch(/\b112\b|\b101\b|MCB/);
    expect(tip.textContent).toMatch(/911/);
  });

  it('BUG: US tenancy page shows dates day-first (en-IN) instead of en-US', async () => {
    renderAt('/tenancies/t-6', 'landlord', 'US');
    await screen.findByText('Move-in inspection');
    expect(screen.getByText(/40 frames/).textContent).toMatch(/Aug 15, 2026/);
  });

  it('BUG: US issue list / detail dates are day-first', async () => {
    renderAt('/issues/is-8', 'landlord', 'US');
    const reported = await screen.findByText(/^Reported .*2026/);
    expect(reported.textContent).toMatch(/Dec 20, 2026/);
  });

  it('BUG: US invite offers WhatsApp only; spec says SMS or email for the US', async () => {
    renderAt('/tenancies/t-6', 'landlord', 'US');
    await userEvent.click(await screen.findByRole('button', { name: 'Create invite link' }));
    await screen.findByLabelText('Invite link');
    const hrefs = screen.queryAllByRole('link').map((a) => a.getAttribute('href') ?? '');
    expect(hrefs.some((h) => h.startsWith('sms:') || h.startsWith('mailto:'))).toBe(true);
  });

  it('BUG: India-first landlord cannot add a US fixer from a US issue (phone validated as Indian)', async () => {
    const { issue } = await usTenancyOfIndianLandlord('Air conditioner not cooling');
    const user = userEvent.setup();
    renderAt(`/issues/${issue.id}`, 'landlord');
    await user.type(await screen.findByLabelText('Name'), 'Austin AC Co');
    await user.type(screen.getByLabelText('Phone'), '(512) 555-0134');
    await user.click(screen.getByRole('button', { name: /^Save appliance/ }));
    await waitFor(async () => expect((await api.listContacts(L)).some((c) => c.phone === '+15125550134')).toBe(true));
  });

  it('BUG: a saved US contact of an India-first landlord cannot be edited, even with no change', async () => {
    await api.saveContact(L, { name: 'Lone Star', trade: 'plumber', phone: '(512) 555-0142', country: 'US' });
    const user = userEvent.setup();
    renderAt('/contacts', 'landlord');
    await user.click(await screen.findByRole('button', { name: 'Edit Lone Star' }));
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('BUG: an issue on a US tenancy is quoted in INR from the Indian price list', async () => {
    const { issue } = await usTenancyOfIndianLandlord('Switchboard is not working');
    const seen = await api.getIssue(L, issue.id);
    expect(seen.triage.assessment?.quote?.currency ?? 'USD').toBe('USD');
  });

  it('control: the US demo role switch keeps the US market', async () => {
    renderAt('/tenancies/t-6', 'landlord', 'US');
    await userEvent.click(await screen.findByRole('button', { name: /See what Jordan Lee sees/ }));
    await screen.findByText(/viewing as Jordan Lee/);
    expect(screen.queryByText(/Not found/)).toBeNull();
    expect((await api.listPriceItems(USL)).every((p) => p.currency === 'USD')).toBe(true);
  });
});
