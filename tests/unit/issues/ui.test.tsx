import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../../src/App';
import type { Role } from '../../../src/domain/roles';
import { DEMO_ACTORS } from '../../../src/domain/actor';
import { api, resetMockApi } from '../../../src/lib/api';
import { RoleProvider } from '../../../src/lib/role';

function renderAt(path: string, role: Role) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <RoleProvider initialRole={role}>
        <App />
      </RoleProvider>
    </MemoryRouter>,
  );
}

const noFixerLinks = () => {
  const hrefs = [...document.querySelectorAll('a')].map((a) => a.getAttribute('href') ?? '');
  expect(hrefs.filter((h) => h.startsWith('tel:') || h.includes('wa.me'))).toEqual([]);
  expect(screen.queryByText(/call landlord/i)).toBeNull();
  expect(screen.queryByText(/whatsapp/i)).toBeNull();
};

beforeEach(() => {
  sessionStorage.clear();
  resetMockApi();
});

describe('tenant: report a problem', () => {
  it('sends a report and confirms with the category and status, not the estimate', async () => {
    const user = userEvent.setup();
    renderAt('/tenancies/t-1/issues/new', 'tenant');
    await user.selectOptions(await screen.findByLabelText('Room'), 'Bathroom');
    await user.type(screen.getByLabelText('What is the problem?'), 'Tap leaking in the bathroom');
    await user.type(screen.getByLabelText(/Details/), 'It drips all day.');
    await user.click(screen.getByRole('button', { name: /Send to landlord/ }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Sent to your landlord' })).toBeInTheDocument();
    expect(screen.getByText('Plumbing')).toBeInTheDocument();
    expect(screen.getByText('New')).toBeInTheDocument();
    expect(screen.queryByText(/estimate|₹/i)).toBeNull();
    noFixerLinks();
    const mine = await api.listIssues(DEMO_ACTORS.tenant);
    expect(mine.some((i) => i.title === 'Tap leaking in the bathroom' && i.room === 'Bathroom')).toBe(true);
  });

  it('shows a safety tip after an emergency report', async () => {
    const user = userEvent.setup();
    renderAt('/tenancies/t-1/issues/new', 'tenant');
    await user.selectOptions(await screen.findByLabelText('Room'), 'Kitchen');
    await user.type(screen.getByLabelText('What is the problem?'), 'Socket sparking');
    await user.click(screen.getByRole('button', { name: /Send to landlord/ }));
    expect(await screen.findByText(/Stay safe while you wait/)).toBeInTheDocument();
    expect(screen.getByText(/MCB/)).toBeInTheDocument();
  });

  it('shows validation errors from the API and keeps the form', async () => {
    const user = userEvent.setup();
    renderAt('/tenancies/t-1/issues/new', 'tenant');
    await screen.findByLabelText('Room');
    await user.click(screen.getByRole('button', { name: /Send to landlord/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/room/i);
    expect(screen.getByLabelText('What is the problem?')).toBeInTheDocument();
  });

  it('offers a file input that opens the rear camera on phones', async () => {
    renderAt('/tenancies/t-1/issues/new', 'tenant');
    const input = await screen.findByLabelText('Photo of the problem');
    expect(input).toHaveAttribute('type', 'file');
    expect(input).toHaveAttribute('accept', 'image/*');
    expect(input).toHaveAttribute('capture', 'environment');
  });

  it('previews a chosen photo and lets the tenant remove it', async () => {
    const user = userEvent.setup();
    renderAt('/tenancies/t-1/issues/new', 'tenant');
    const input = await screen.findByLabelText('Photo of the problem');
    // jsdom has no canvas, so the original small file is kept as is.
    await user.upload(input, new File(['abc'], 'leak.jpg', { type: 'image/jpeg' }));
    const img = await screen.findByAltText(/Photo of the problem you are reporting/);
    expect((img as HTMLImageElement).src).toMatch(/^data:image\/jpeg/);
    await user.click(screen.getByRole('button', { name: /Remove photo/ }));
    expect(screen.queryByAltText(/Photo of the problem you are reporting/)).toBeNull();
  });

  it('is for the tenant of that tenancy only', async () => {
    renderAt('/tenancies/t-2/issues/new', 'tenant');
    expect(await screen.findByRole('alert')).toHaveTextContent(/not found/i);
    resetMockApi();
    renderAt('/tenancies/t-1/issues/new', 'landlord');
    expect(await screen.findByText(/not available for landlords/i)).toBeInTheDocument();
  });
});

describe('tenant: seeing issues', () => {
  it('lists only the tenant\'s own issues with status chips and no fixer links', async () => {
    renderAt('/issues', 'tenant');
    expect(await screen.findByRole('heading', { level: 1, name: 'My reports' })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Kitchen sink leaking under the cabinet' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Window latch is loose' })).toBeInTheDocument();
    expect(screen.queryByText(/Rats in the kitchen/)).toBeNull();
    expect(screen.getAllByText('New').length).toBeGreaterThan(0);
    expect(screen.getByText('Resolved')).toBeInTheDocument();
    noFixerLinks();
  });

  it('shows the tenant issue view with status and category but no tel:, wa.me, quote or assessment', async () => {
    renderAt('/issues/is-1', 'tenant');
    expect(await screen.findByRole('heading', { level: 1, name: 'Switchboard sparking near the bed' })).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Issue status' })).toBeInTheDocument();
    expect(screen.getByText(/Auto-triage: Electrical/)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /AI assessment/ })).toBeNull();
    expect(screen.queryByText(/estimate/i)).toBeNull();
    expect(screen.queryByText(/₹/)).toBeNull();
    expect(screen.queryByRole('button', { name: /Acknowledge|Resolve|fixer called/i })).toBeNull();
    expect(screen.queryByRole('heading', { name: /^Call / })).toBeNull();
    noFixerLinks();
  });

  it('does not show another tenant\'s issue', async () => {
    renderAt('/issues/is-4', 'tenant');
    expect(await screen.findByRole('alert')).toHaveTextContent(/not found/i);
    expect(screen.queryByText(/Rats in the kitchen/)).toBeNull();
  });

  it('has a prominent Report a problem button and recent issues on the dashboard, and no recording links', async () => {
    renderAt('/dashboard', 'tenant');
    expect(await screen.findByRole('link', { name: /Report a problem/ })).toHaveAttribute('href', '/tenancies/t-1/issues/new');
    expect(await screen.findByRole('heading', { name: 'Your recent reports' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /record|capture|compare/i })).toBeNull();
    noFixerLinks();
  });

  it('removes every record and capture link from the tenant\'s tenancy page', async () => {
    renderAt('/tenancies/t-1', 'tenant');
    await screen.findByRole('heading', { level: 1, name: /Prestige Lakeside/ });
    expect(screen.getByRole('link', { name: /Report a problem/ })).toBeInTheDocument();
    for (const a of document.querySelectorAll('a')) {
      expect(a.getAttribute('href') ?? '').not.toMatch(/capture|compare|review/);
    }
    expect(screen.queryByText(/start recording/i)).toBeNull();
    noFixerLinks();
  });

  it('has no recording link on a tenancy that has not been recorded either', async () => {
    renderAt('/tenancies/t-1', 'tenant');
    await screen.findByRole('heading', { level: 1, name: /Prestige Lakeside/ });
    expect(screen.queryByRole('link', { name: /record/i })).toBeNull();
  });
});

describe('landlord: inbox', () => {
  it('sorts by urgency, then date, with unread dots and the triage card', async () => {
    renderAt('/issues', 'landlord');
    await screen.findByRole('heading', { level: 2, name: 'Switchboard sparking near the bed' });
    const titles = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    // Open issues only by default: emergency, then soon by newest first (is-2 on 17 Dec, is-4 on 16 Dec).
    expect(titles).toEqual(['Switchboard sparking near the bed', 'Kitchen sink leaking under the cabinet', 'Rats in the kitchen at night', 'Bedroom door handle feels loose']);
    const first = screen.getByRole('heading', { level: 2, name: 'Switchboard sparking near the bed' }).closest('li')!;
    expect(within(first).getByText(/Auto-triage:/).parentElement).toHaveTextContent('Auto-triage: Electrical · Emergency · Call an electrician');
    expect(within(first).getByRole('img', { name: 'Unread' })).toBeInTheDocument();
    const read = screen.getByRole('heading', { level: 2, name: 'Rats in the kitchen at night' }).closest('li')!;
    expect(within(read).queryByRole('img', { name: 'Unread' })).toBeNull();
  });

  it('filters by status, urgency and unread', async () => {
    const user = userEvent.setup();
    renderAt('/issues', 'landlord');
    await screen.findByRole('heading', { level: 2, name: 'Switchboard sparking near the bed' });
    await user.click(screen.getByRole('button', { name: 'Resolved' }));
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Window latch is loose']);
    await user.click(screen.getByRole('button', { name: 'All' }));
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(5);
    await user.click(screen.getByRole('button', { name: 'Emergency' }));
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Any urgency' }));
    await user.click(screen.getByRole('button', { name: 'Unread only' }));
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(2);
    await user.click(screen.getByRole('button', { name: 'Resolved' }));
    expect(screen.getByText('Nothing matches these filters')).toBeInTheDocument();
  });

  it('shows the bell with the unread count, and it drops after opening an issue', async () => {
    const user = userEvent.setup();
    renderAt('/dashboard', 'landlord');
    // The bell is a button that opens a panel of the newest unread issues (it used to be a plain link to /issues).
    const bell = await screen.findByRole('button', { name: 'Notifications: 2 unread issues' });
    await user.click(bell);
    const panel = within(await screen.findByRole('region', { name: 'Unread updates' }));
    await user.click(panel.getByRole('link', { name: /Switchboard sparking near the bed/ }));
    await screen.findByRole('heading', { level: 1, name: 'Switchboard sparking near the bed' });
    await user.click(screen.getByRole('link', { name: 'All issues' }));
    expect(await screen.findByRole('button', { name: 'Notifications: 1 unread issue' })).toBeInTheDocument();
  });

  it('has Issues and Contacts in the nav for landlords, and Issues only for tenants', async () => {
    renderAt('/dashboard', 'landlord');
    await screen.findByRole('link', { name: /Prestige Lakeside/ });
    const nav = within(screen.getByRole('navigation', { name: 'Primary' }));
    expect(nav.getByRole('link', { name: 'Issues' })).toBeInTheDocument();
    expect(nav.getByRole('link', { name: 'Contacts' })).toBeInTheDocument();
  });

  it('hides Contacts from tenants, who get a bell of their own', async () => {
    renderAt('/dashboard', 'tenant');
    await screen.findByRole('heading', { level: 1, name: 'Tenancies' });
    const nav = within(screen.getByRole('navigation', { name: 'Primary' }));
    expect(nav.getByRole('link', { name: 'Issues' })).toBeInTheDocument();
    expect(nav.queryByRole('link', { name: 'Contacts' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Notifications: no unread issues' })).toBeInTheDocument();
  });
});

describe('landlord: issue detail', () => {
  it('shows the AI assessment as an estimate, with its basis and source label', async () => {
    renderAt('/issues/is-1', 'landlord');
    const card = within((await screen.findByRole('heading', { name: /AI assessment/ })).closest('section')!);
    expect(card.getByText('Moderate')).toBeInTheDocument();
    expect(card.getByText(/arcing/)).toBeInTheDocument();
    // A one-price quote (low equals high) shows a single figure, not "₹800.00 to ₹800.00".
    expect(card.getByText('₹800.00')).toBeInTheDocument();
    expect(card.queryByText(/ to /)).toBeNull();
    expect(card.getByText(/Basis: From your price list: Switchboard repair/)).toBeInTheDocument();
    expect(card.getByText(/not a final price/i)).toBeInTheDocument();
    expect(card.getByText(/Auto-triage \(rules\) · AI vision coming with backend/)).toBeInTheDocument();
    expect(card.getByText('Estimate')).toBeInTheDocument();
  });

  it('labels the fallback range as typical Bengaluru', async () => {
    renderAt('/issues/is-2', 'landlord');
    expect(await screen.findByText(/Basis: Typical Bengaluru service charge, parts extra/)).toBeInTheDocument();
  });

  it('offers Call and WhatsApp for the matching contact', async () => {
    renderAt('/issues/is-1', 'landlord');
    const call = await screen.findByRole('link', { name: 'Call Manjunath Gowda (electrician)' });
    expect(call).toHaveAttribute('href', 'tel:+919886002345');
    const wa = screen.getByRole('link', { name: 'WhatsApp Manjunath Gowda' });
    const href = wa.getAttribute('href')!;
    expect(href.startsWith('https://wa.me/919886002345?text=')).toBe(true);
    const text = decodeURIComponent(href.split('?text=')[1]!);
    expect(text).toContain('Switchboard sparking near the bed');
    expect(text).toContain('Prestige Lakeside');
    expect(wa).toHaveAttribute('target', '_blank');
    expect(wa).toHaveAttribute('rel', expect.stringContaining('noopener'));
  });

  it('offers to add a contact when none matches the trade', async () => {
    await api.deleteContact(DEMO_ACTORS.landlord, 'c-1');
    renderAt('/issues/is-2', 'landlord');
    // The add-a-contact form is now inline (it used to be a link to /contacts).
    const add = await screen.findByRole('form', { name: /Add a plumber/ });
    expect(within(add).getByLabelText('Name')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^Call / })).toBeNull();
  });

  it('moves the status forward with the action buttons and never back', async () => {
    const user = userEvent.setup();
    renderAt('/issues/is-2', 'landlord');
    await screen.findByRole('heading', { level: 1, name: 'Kitchen sink leaking under the cabinet' });
    await user.click(screen.getByRole('button', { name: 'Acknowledge' }));
    expect(await screen.findByRole('button', { name: 'Acknowledge' })).toBeDisabled();
    expect(await screen.findAllByText('Acknowledged')).not.toHaveLength(0);
    await user.click(screen.getByRole('button', { name: 'Mark fixer called' }));
    await user.click(screen.getByRole('button', { name: 'Resolve' }));
    expect(await screen.findAllByText('Resolved')).not.toHaveLength(0);
    for (const name of ['Acknowledge', 'Mark fixer called', 'Resolve']) {
      expect(screen.getByRole('button', { name })).toBeDisabled();
    }
    expect((await api.getIssue(DEMO_ACTORS.landlord, 'is-2')).status).toBe('RESOLVED');
  });

  it('marks the issue read when opened', async () => {
    renderAt('/issues/is-1', 'landlord');
    await screen.findByRole('heading', { level: 1, name: 'Switchboard sparking near the bed' });
    await screen.findByRole('button', { name: 'Notifications: 1 unread issue' });
    expect((await api.getIssue(DEMO_ACTORS.landlord, 'is-1')).readByLandlord).toBe(true);
  });

  it('shows not found for another landlord\'s issue', async () => {
    renderAt('/issues/is-5', 'landlord');
    expect(await screen.findByRole('alert')).toHaveTextContent(/not found/i);
  });
});

describe('landlord: dashboard and tenancy', () => {
  it('lists emergencies first under Needs attention', async () => {
    renderAt('/dashboard', 'landlord');
    const strip = within((await screen.findByRole('heading', { name: /Needs attention/ })).closest('section')!);
    const rows = strip.getAllByRole('listitem').map((li) => li.textContent ?? '');
    expect(rows[0]).toContain('Switchboard sparking near the bed');
    expect(rows[1]).toContain('Kitchen sink leaking under the cabinet');
    expect(strip.queryByText('Window latch is loose')).toBeNull();
  });

  it('links to compare before/after when move-in is sealed', async () => {
    renderAt('/dashboard', 'landlord');
    await screen.findByRole('link', { name: /Prestige Lakeside/ });
    const links = screen.getAllByRole('link', { name: 'Compare before/after' });
    expect(links.map((a) => a.getAttribute('href'))).toEqual(expect.arrayContaining(['/tenancies/t-1/compare']));
  });

  it('shows open issues per tenancy and the compare link on the tenancy page', async () => {
    renderAt('/tenancies/t-1', 'landlord');
    expect(await screen.findByRole('link', { name: 'Compare before/after' })).toHaveAttribute('href', '/tenancies/t-1/compare');
    expect(screen.getByText('2 open of 3')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Switchboard sparking near the bed' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Report a problem/ })).toBeNull();
  });

  it('does not offer compare before the move-in is recorded', async () => {
    const created = await api.createTenancy(DEMO_ACTORS.landlord, { address: 'Test Heights', tenantEmail: 'a@b.co', depositCents: 5000000 });
    renderAt(`/tenancies/${created.id}`, 'landlord');
    await screen.findByRole('heading', { level: 1, name: /Test Heights/ });
    expect(screen.queryByRole('link', { name: 'Compare before/after' })).toBeNull();
  });
});

describe('landlord: contacts', () => {
  it('lists, adds, edits and deletes contacts', async () => {
    const user = userEvent.setup();
    renderAt('/contacts', 'landlord');
    expect(await screen.findByRole('heading', { level: 2, name: 'Suresh Kulkarni' })).toBeInTheDocument();
    expect(screen.getByText('+91 98450 01234')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Add contact' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Add contact' }));
    await user.click(dialog.getByRole('button', { name: 'Add contact' }));
    expect(await dialog.findByRole('alert')).toHaveTextContent(/name/i);
    await user.type(dialog.getByLabelText('Name'), 'Gopal Reddy');
    await user.selectOptions(dialog.getByLabelText('What they do'), 'cleaner');
    await user.type(dialog.getByLabelText('Phone'), '12345');
    await user.click(dialog.getByRole('button', { name: 'Add contact' }));
    expect(await dialog.findByRole('alert')).toHaveTextContent(/Indian mobile/i);
    await user.clear(dialog.getByLabelText('Phone'));
    await user.type(dialog.getByLabelText('Phone'), '+91 98860 01234');
    await user.click(dialog.getByRole('button', { name: 'Add contact' }));
    expect(await screen.findByRole('heading', { level: 2, name: 'Gopal Reddy' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Edit Gopal Reddy' }));
    const edit = within(await screen.findByRole('dialog', { name: 'Edit contact' }));
    await user.clear(edit.getByLabelText('Name'));
    await user.type(edit.getByLabelText('Name'), 'Gopal R');
    await user.click(edit.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByRole('heading', { level: 2, name: 'Gopal R' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Delete Gopal R' }));
    await user.click(screen.getByRole('button', { name: /Yes, delete Gopal R/ }));
    expect(screen.queryByRole('heading', { level: 2, name: 'Gopal R' })).toBeNull();
    expect((await api.listContacts(DEMO_ACTORS.landlord)).map((c) => c.name)).not.toContain('Gopal R');
  });

  it('is landlord only', async () => {
    renderAt('/contacts', 'tenant');
    expect(await screen.findByText(/not available for tenants/i)).toBeInTheDocument();
    expect(screen.queryByText('Suresh Kulkarni')).toBeNull();
  });
});

describe('landing copy', () => {
  it('says the tenant reports problems and the landlord records and compares', () => {
    renderAt('/', 'landlord');
    expect(screen.getByRole('heading', { name: /The tenant reports problems/ })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /The landlord records/ })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /The landlord compares/ })).toBeInTheDocument();
  });
});
