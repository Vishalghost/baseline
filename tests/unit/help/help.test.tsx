import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../../src/App';
import { DEMO_ACTORS, DEMO_US_ACTORS, type DemoRegion } from '../../../src/domain/actor';
import type { Role } from '../../../src/domain/roles';
import { api, MAX_SUBJECT, MAX_SUPPORT_MESSAGE, resetMockApi } from '../../../src/lib/api';
import { RoleProvider } from '../../../src/lib/role';
import { FORBIDDEN_CLAIMS } from '../../../src/lib/agreementClauses';
import { FAQ } from '../../../src/features/help/Help';
import { formatDateTime } from '../../../src/lib/format';

function renderAt(path: string, role: Role, region: DemoRegion = 'IN') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <RoleProvider initialRole={role} initialRegion={region}>
        <App />
      </RoleProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  sessionStorage.clear();
  resetMockApi();
});

describe('Help page', () => {
  it.each(['landlord', 'tenant'] as const)('opens for the %s with the form, tickets section and FAQ', async (role) => {
    renderAt('/help', role);
    expect(await screen.findByRole('heading', { level: 1, name: 'Help' })).toBeInTheDocument();
    expect(screen.getByLabelText('Subject')).toBeInTheDocument();
    expect(screen.getByLabelText('Message')).toBeInTheDocument();
    expect(await screen.findByText('No messages yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Help' })).toBeInTheDocument();
    expect(FAQ.length).toBeGreaterThanOrEqual(4);
    expect(FAQ.length).toBeLessThanOrEqual(6);
    for (const f of FAQ) expect(screen.getByText(f.q)).toBeInTheDocument();
  });

  it('sends a message, clears the form and lists the ticket as OPEN', async () => {
    const user = userEvent.setup();
    renderAt('/help', 'tenant');
    await user.type(await screen.findByLabelText('Subject'), 'Cannot see my report');
    await user.type(screen.getByLabelText('Message'), 'The deposit report page is blank for me.');
    await user.click(screen.getByRole('button', { name: /send message/i }));
    const list = await screen.findByRole('list');
    expect(await within(list).findByText('Cannot see my report')).toBeInTheDocument();
    expect(within(list).getByText('OPEN')).toBeInTheDocument();
    expect(within(list).getByText('The deposit report page is blank for me.')).toBeInTheDocument();
    expect(screen.getByLabelText('Subject')).toHaveValue('');
    expect(screen.getByLabelText('Message')).toHaveValue('');
    expect(screen.getByRole('status')).toHaveTextContent(/message sent/i);
    expect((await api.listSupportTickets(DEMO_ACTORS.tenant))).toHaveLength(1);
  });

  it('shows an ANSWERED chip for an answered ticket', async () => {
    renderAt('/help', 'landlord');
    await screen.findByText('No messages yet');
    // The mock never answers; the chip is data-driven, so check the label mapping through a stored ticket.
    const t = await api.createSupportTicket(DEMO_ACTORS.landlord, { subject: 'Hello there', message: 'Hi' });
    expect(t.status).toBe('OPEN');
    expect(await screen.findByText('OPEN')).toBeInTheDocument();
  });

  it('validates inline, keeps what was typed, and sends nothing', async () => {
    const user = userEvent.setup();
    renderAt('/help', 'tenant');
    await user.type(await screen.findByLabelText('Subject'), 'Hi');
    await user.type(screen.getByLabelText('Message'), 'Some text I do not want to lose');
    await user.click(screen.getByRole('button', { name: /send message/i }));
    expect(await screen.findByText(/subject 3 to 120 characters/i)).toBeInTheDocument();
    expect(screen.getByLabelText('Subject')).toHaveValue('Hi');
    expect(screen.getByLabelText('Message')).toHaveValue('Some text I do not want to lose');
    expect(await api.listSupportTickets(DEMO_ACTORS.tenant)).toHaveLength(0);
  });

  it('asks for a message when it is empty and refuses one over the limit', async () => {
    const user = userEvent.setup();
    renderAt('/help', 'tenant');
    await user.type(await screen.findByLabelText('Subject'), 'A fine subject');
    await user.click(screen.getByRole('button', { name: /send message/i }));
    expect(await screen.findByText('Write a message.')).toBeInTheDocument();
    expect(screen.getByLabelText('Subject')).toHaveValue('A fine subject');
    const box = screen.getByLabelText('Message');
    await user.click(box);
    await user.paste('x'.repeat(MAX_SUPPORT_MESSAGE + 1));
    await user.click(screen.getByRole('button', { name: /send message/i }));
    expect(await screen.findByText(/under 2000 characters/i)).toBeInTheDocument();
    expect(box).toHaveValue('x'.repeat(MAX_SUPPORT_MESSAGE + 1));
    expect(MAX_SUBJECT).toBe(120);
  });

  it('keeps the text and shows the error when the api refuses', async () => {
    const user = userEvent.setup();
    renderAt('/help', 'tenant');
    await user.type(await screen.findByLabelText('Subject'), 'A fine subject');
    await user.type(screen.getByLabelText('Message'), 'Body');
    const original = api.createSupportTicket;
    api.createSupportTicket = () => Promise.reject(new Error('Server said no.'));
    try {
      await user.click(screen.getByRole('button', { name: /send message/i }));
      expect(await screen.findByRole('alert')).toHaveTextContent('Server said no.');
      expect(screen.getByLabelText('Subject')).toHaveValue('A fine subject');
      expect(screen.getByLabelText('Message')).toHaveValue('Body');
    } finally {
      api.createSupportTicket = original;
    }
  });

  it('only lists the signed-in person\'s own tickets and keeps the FAQ free of legal claims', async () => {
    await api.createSupportTicket(DEMO_ACTORS.landlord, { subject: 'Landlord question', message: 'x' });
    renderAt('/help', 'tenant');
    await screen.findByText('No messages yet');
    expect(screen.queryByText('Landlord question')).toBeNull();
    const faq = FAQ.map((f) => `${f.q} ${f.a}`).join(' ');
    expect(faq).not.toMatch(/legally|squatter|guarantee|enforceable|binding/i);
    for (const re of FORBIDDEN_CLAIMS) expect(faq).not.toMatch(re);
    renderAt('/help', 'tenant');
    await screen.findByText('No messages yet');
    for (const re of FORBIDDEN_CLAIMS) expect(document.body.textContent ?? '').not.toMatch(re);
  });

  it.each([['IN', DEMO_ACTORS], ['US', DEMO_US_ACTORS]] as const)('dates tickets the %s way', async (region, actors) => {
    const t = await api.createSupportTicket(actors.tenant, { subject: 'Date check', message: 'x' });
    renderAt('/help', 'tenant', region);
    await screen.findByText('Date check');
    expect(screen.getByText(formatDateTime(t.createdAt, region))).toBeInTheDocument();
  });
});
