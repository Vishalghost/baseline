import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../../src/App';
import { YourHome } from '../../../src/components/YourHome';
import { DetailBody } from '../../../src/features/issues/IssueDetail';
import { DEMO_ACTORS } from '../../../src/domain/actor';
import type { Role } from '../../../src/domain/roles';
import { api, resetDemoData } from '../../../src/lib/api';
import { RoleProvider } from '../../../src/lib/role';

const landlord = DEMO_ACTORS.landlord;

function renderAt(path: string, role: Role) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <RoleProvider initialRole={role}>
        <App />
      </RoleProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  sessionStorage.clear();
  resetDemoData();
});
afterEach(() => vi.restoreAllMocks());

describe('timeline', () => {
  it('renders the events oldest first, with who and what', async () => {
    renderAt('/issues/is-2', 'landlord');
    const list = within(await screen.findByRole('list', { name: 'Activity timeline' }));
    const items = list.getAllByRole('listitem').map((li) => li.textContent ?? '');
    expect(items).toHaveLength(4);
    expect(items[0]).toMatch(/Rohan Mehta.*Reported the problem/);
    expect(items[1]).toContain('Hi, any idea when someone can come');
    expect(items[2]).toMatch(/You.*Sorry for the wait, Rohan/);
    expect(items[3]).toContain('Thanks. I will be home all day');
  });

  it('shows status events with the note and the named fixer', async () => {
    renderAt('/issues/is-3', 'landlord');
    const list = within(await screen.findByRole('list', { name: 'Activity timeline' }));
    expect(list.getByText('Ibrahim Khan (Carpenter) is booked')).toBeInTheDocument();
    expect(list.getByText('Ibrahim will come on Saturday morning.')).toBeInTheDocument();
    expect(list.getByText(/Latch replaced and the window closes firmly now/)).toBeInTheDocument();
  });

  it('puts the viewer\'s own messages on the right', async () => {
    renderAt('/issues/is-2', 'tenant');
    const list = within(await screen.findByRole('list', { name: 'Activity timeline' }));
    const own = list.getByText(/Hi, any idea when someone/).closest('li')!;
    const theirs = list.getByText(/Sorry for the wait/).closest('li')!;
    expect(own).toHaveClass('timeline__item--own');
    expect(theirs).not.toHaveClass('timeline__item--own');
  });
});

describe('messages between tenant and landlord', () => {
  it('a tenant message sent with Enter reaches the landlord, who sees it live in an open tab', async () => {
    const user = userEvent.setup();
    const tenantTab = renderAt('/issues/is-1', 'tenant');
    const landlordTab = renderAt('/issues/is-1', 'landlord');
    const t = within(tenantTab.container);
    const l = within(landlordTab.container);
    await l.findByRole('list', { name: 'Activity timeline' });

    const box = await t.findByLabelText('Write a message');
    await user.type(box, 'Is someone coming today?{Enter}');

    // Stored for both sides...
    await waitFor(async () => {
      const events = (await api.getIssue(landlord, 'is-1')).events;
      expect(events[events.length - 1]).toMatchObject({ kind: 'MESSAGE', by: 'tenant', text: 'Is someone coming today?' });
    });
    // ...shown on the tenant's own timeline, cleared from the box...
    expect(await t.findByText('Is someone coming today?')).toBeInTheDocument();
    expect(box).toHaveValue('');
    // ...and pushed into the landlord's open tab without a reload.
    expect(await l.findByText('Is someone coming today?')).toBeInTheDocument();
  });

  it('Shift+Enter adds a line instead of sending', async () => {
    const user = userEvent.setup();
    renderAt('/issues/is-1', 'tenant');
    const box = await screen.findByLabelText('Write a message');
    await user.type(box, 'line one{Shift>}{Enter}{/Shift}line two');
    expect(box).toHaveValue('line one\nline two');
    expect((await api.getIssue(landlord, 'is-1')).events.filter((e) => e.kind === 'MESSAGE')).toHaveLength(0);
  });

  it('limits the text to 1000 characters and keeps the text with an error when sending fails', async () => {
    const user = userEvent.setup();
    vi.spyOn(api, 'addIssueMessage').mockRejectedValueOnce(new Error('The network dropped.'));
    renderAt('/issues/is-1', 'tenant');
    const box = await screen.findByLabelText('Write a message');
    expect(box).toHaveAttribute('maxlength', '1000');
    await user.type(box, 'hello{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent('The network dropped.');
    expect(box).toHaveValue('hello');
    await user.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(box).toHaveValue(''));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('disables Send until there is text', async () => {
    renderAt('/issues/is-1', 'tenant');
    expect(await screen.findByRole('button', { name: 'Send' })).toBeDisabled();
  });
});

describe('live refresh', () => {
  it('updates an open issue list when the data changes from outside', async () => {
    renderAt('/issues', 'landlord');
    expect(await screen.findByRole('heading', { level: 2, name: 'Kitchen sink leaking under the cabinet' })).toBeInTheDocument();
    await api.updateIssueStatus(landlord, 'is-2', 'RESOLVED');
    // Open issues only by default, so a resolved one leaves the list on its own.
    await waitFor(() => expect(screen.queryByRole('heading', { level: 2, name: 'Kitchen sink leaking under the cabinet' })).toBeNull());
  });

  it('shows a new problem in the landlord inbox the moment the tenant reports it', async () => {
    renderAt('/issues', 'landlord');
    await screen.findByRole('heading', { level: 2, name: 'Switchboard sparking near the bed' });
    await api.createIssue(DEMO_ACTORS.tenant, 't-1', { room: 'Bathroom', title: 'Shower head cracked', description: '', photo: null });
    expect(await screen.findByRole('heading', { level: 2, name: 'Shower head cracked' })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Notifications: 3 unread issues' })).toBeInTheDocument();
  });

  it('moves the tenant\'s status header when the landlord acts elsewhere', async () => {
    renderAt('/issues/is-2', 'tenant');
    expect(await screen.findByRole('heading', { level: 2, name: 'Sent to your landlord' })).toBeInTheDocument();
    await api.updateIssueStatus(landlord, 'is-2', 'FIXER_CALLED', { contactId: 'c-1', note: 'Suresh comes at 10.' });
    expect(await screen.findByRole('heading', { level: 2, name: 'Your landlord has booked a plumber' })).toBeInTheDocument();
    expect(await screen.findByText('Suresh Kulkarni (Plumber) is booked')).toBeInTheDocument();
    expect(screen.getByText('Suresh comes at 10.')).toBeInTheDocument();
  });
});

describe('bell for the tenant', () => {
  it('counts landlord updates, lists them, and clears when the issue is opened', async () => {
    const user = userEvent.setup();
    renderAt('/dashboard', 'tenant');
    expect(await screen.findByRole('button', { name: 'Notifications: no unread issues' })).toBeInTheDocument();

    await api.addIssueMessage(landlord, 'is-1', 'An electrician is on the way.');
    const bell = await screen.findByRole('button', { name: 'Notifications: 1 unread issue' });
    await user.click(bell);
    const panel = within(screen.getByRole('region', { name: 'Unread updates' }));
    const link = panel.getByRole('link', { name: /Switchboard sparking near the bed/ });
    expect(link).toHaveTextContent('Ananya Rao: An electrician is on the way.');

    await user.click(link);
    await screen.findByRole('heading', { level: 1, name: 'Switchboard sparking near the bed' });
    expect(await screen.findByRole('button', { name: 'Notifications: no unread issues' })).toBeInTheDocument();
    expect((await api.getIssue(DEMO_ACTORS.tenant, 'is-1')).readByTenant).toBe(true);
  });

  it('does not count the tenant\'s own messages', async () => {
    renderAt('/dashboard', 'tenant');
    await screen.findByRole('button', { name: 'Notifications: no unread issues' });
    await api.addIssueMessage(DEMO_ACTORS.tenant, 'is-2', 'Any news?');
    expect(await api.unreadIssueCount(DEMO_ACTORS.tenant)).toBe(0);
    expect(screen.getByRole('button', { name: 'Notifications: no unread issues' })).toBeInTheDocument();
  });
});

describe('landlord status actions', () => {
  it('Fixer called opens a picker, trade match first, and passes the contactId and note', async () => {
    const user = userEvent.setup();
    const spy = vi.spyOn(api, 'updateIssueStatus');
    renderAt('/issues/is-2', 'landlord');
    await user.type(await screen.findByLabelText(/Note for your tenant/), 'Come after 5pm');
    await user.click(screen.getByRole('button', { name: 'Mark fixer called' }));

    const picker = within(screen.getByRole('group', { name: 'Who is fixing it?' }));
    const options = picker.getAllByRole('radio');
    // is-2 is a plumbing problem: the plumber is suggested and pre-selected, then the rest, then "no one".
    expect(options[0]).toBeChecked();
    expect(picker.getByLabelText(/Suresh Kulkarni/)).toBe(options[0]);
    expect(options[options.length - 1]).toHaveAccessibleName('Do not name anyone yet');

    await user.click(picker.getByRole('button', { name: 'Confirm fixer called' }));
    await waitFor(() => expect(spy).toHaveBeenCalledWith(landlord, 'is-2', 'FIXER_CALLED', { contactId: 'c-1', note: 'Come after 5pm' }));
    const issue = await api.getIssue(landlord, 'is-2');
    expect(issue.status).toBe('FIXER_CALLED');
    const last = issue.events[issue.events.length - 1];
    expect(last).toMatchObject({ kind: 'STATUS', fixer: { name: 'Suresh Kulkarni', trade: 'plumber' }, note: 'Come after 5pm' });
  });

  it('can mark the fixer called without naming anyone', async () => {
    const user = userEvent.setup();
    const spy = vi.spyOn(api, 'updateIssueStatus');
    renderAt('/issues/is-2', 'landlord');
    await user.click(await screen.findByRole('button', { name: 'Mark fixer called' }));
    await user.click(screen.getByLabelText('Do not name anyone yet'));
    await user.click(screen.getByRole('button', { name: 'Confirm fixer called' }));
    await waitFor(() => expect(spy).toHaveBeenCalledWith(landlord, 'is-2', 'FIXER_CALLED', {}));
  });

  it('sends the note with Acknowledge', async () => {
    const user = userEvent.setup();
    renderAt('/issues/is-1', 'landlord');
    await user.type(await screen.findByLabelText(/Note for your tenant/), 'Switch the MCB off');
    await user.click(screen.getByRole('button', { name: 'Acknowledge' }));
    await waitFor(async () => {
      const events = (await api.getIssue(landlord, 'is-1')).events;
      expect(events[events.length - 1]).toMatchObject({ kind: 'STATUS', status: 'ACKNOWLEDGED', note: 'Switch the MCB off' });
    });
    expect(await screen.findByLabelText(/Note for your tenant/)).toHaveValue('');
  });

  it('adds a fixer inline when there is none for the trade, then offers to call and select them', async () => {
    const user = userEvent.setup();
    await api.deleteContact(landlord, 'c-1');
    renderAt('/issues/is-2', 'landlord');
    const form = within(await screen.findByRole('form', { name: 'Add a plumber' }));
    await user.type(form.getByLabelText('Name'), 'Gopal Reddy');
    await user.type(form.getByLabelText('Phone'), '98860 01234');
    await user.click(form.getByRole('button', { name: 'Save plumber' }));

    // Stored as a plumber, in the landlord's own contacts.
    await waitFor(async () => {
      const saved = (await api.listContacts(landlord)).find((c) => c.name === 'Gopal Reddy');
      expect(saved).toMatchObject({ trade: 'plumber', phone: '+919886001234' });
    });
    const call = await screen.findByRole('link', { name: 'Call Gopal Reddy (plumber)' });
    expect(call).toHaveAttribute('href', 'tel:+919886001234');
    expect(await screen.findByRole('status')).toHaveTextContent('Saved Gopal Reddy');

    await user.click(screen.getByRole('button', { name: 'Select Gopal Reddy as fixer' }));
    await waitFor(async () => {
      const events = (await api.getIssue(landlord, 'is-2')).events;
      expect(events[events.length - 1]).toMatchObject({ kind: 'STATUS', status: 'FIXER_CALLED', fixer: { name: 'Gopal Reddy', trade: 'plumber' } });
    });
  });

  it('shows the form error for a bad phone and keeps what was typed', async () => {
    const user = userEvent.setup();
    await api.deleteContact(landlord, 'c-1');
    renderAt('/issues/is-2', 'landlord');
    const form = within(await screen.findByRole('form', { name: 'Add a plumber' }));
    await user.type(form.getByLabelText('Name'), 'Gopal Reddy');
    await user.type(form.getByLabelText('Phone'), '12345');
    await user.click(form.getByRole('button', { name: 'Save plumber' }));
    expect(await form.findByRole('alert')).toHaveTextContent(/Indian mobile/);
    expect(form.getByLabelText('Name')).toHaveValue('Gopal Reddy');
  });
});

describe('what a tenant never sees', () => {
  it.each(['is-1', 'is-2', 'is-3'])('has no estimate, +91 number or call button on %s', async (id) => {
    renderAt(`/issues/${id}`, 'tenant');
    await screen.findByRole('list', { name: 'Activity timeline' });
    const text = document.body.textContent ?? '';
    expect(text).not.toMatch(/estimate/i);
    expect(text).not.toContain('+91');
    expect(text).not.toMatch(/\u20B9/);
    expect(document.querySelector('a[href^="tel:"], a[href*="wa.me"]')).toBeNull();
    expect(screen.queryByRole('button', { name: /call/i })).toBeNull();
    expect(screen.queryByRole('heading', { name: /AI assessment/ })).toBeNull();
    expect(screen.queryByLabelText(/Note for your tenant/)).toBeNull();
  });

  it('shows the fixer\'s name and trade but never the phone', async () => {
    renderAt('/issues/is-3', 'tenant');
    expect(await screen.findByText('Ibrahim Khan (Carpenter) is booked')).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/98800|03456/);
  });
});

describe('tenant home', () => {
  it('summarises the home on the dashboard: address, open problems, latest update, deposit report and one big report button', async () => {
    renderAt('/dashboard', 'tenant');
    const home = within(await screen.findByRole('region', { name: /Prestige Lakeside/ }));
    expect(home.getByText('Your home · Flat 4B')).toBeInTheDocument();
    expect(home.getAllByRole('link', { name: 'Kitchen sink leaking under the cabinet' }).length).toBeGreaterThan(0);
    expect(home.queryByRole('link', { name: 'Window latch is loose' })).toBeNull();
    expect(home.getByText(/Thanks\. I will be home all day tomorrow|Sorry for the wait/)).toBeInTheDocument();
    expect(home.getByText('Issued')).toBeInTheDocument();
    expect(home.getByRole('link', { name: /View the report/ })).toHaveAttribute('href', '/tenancies/t-1/report');
    const report = screen.getAllByRole('link', { name: /Report a problem/ });
    expect(report).toHaveLength(1);
    expect(report[0]).toHaveAttribute('href', '/tenancies/t-1/issues/new');
    expect(report[0]).toHaveClass('btn--lg');
  });

  it('updates a status chip live on the tenancy page', async () => {
    renderAt('/tenancies/t-1', 'tenant');
    const home = within(await screen.findByRole('region', { name: 'At a glance' }));
    const open = await home.findAllByRole('link', { name: 'Kitchen sink leaking under the cabinet' });
    const row = open.map((a) => a.closest('li')!).find((li) => li.querySelector('.badge'))!;
    expect(within(row).getByText('New')).toBeInTheDocument();
    await api.updateIssueStatus(landlord, 'is-2', 'ACKNOWLEDGED');
    await waitFor(() => expect(within(row.parentElement!).getByText('Acknowledged')).toBeInTheDocument());
  });

  it('says "Not issued" while the report is still being prepared', () => {
    const tenancy = { id: 't-9', address: '1 Test Road', unit: '', tenantName: 'Rohan', depositCents: 1, currency: 'INR' as const, country: 'IN' as const, state: null, status: 'MOVE_OUT_REVIEW' as const, inspections: [] };
    render(
      <MemoryRouter>
        <YourHome tenancy={tenancy} issues={[]} />
      </MemoryRouter>,
    );
    expect(screen.getByText('Not issued')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /View the report/ })).toBeNull();
    expect(screen.getByText(/Nothing open/)).toBeInTheDocument();
    expect(screen.getByText(/No updates yet/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Report a problem/ })).toHaveAttribute('href', '/tenancies/t-9/issues/new');
  });

  it('is not shown to the landlord', async () => {
    renderAt('/tenancies/t-1', 'landlord');
    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByText('Your home')).toBeNull();
  });
});

describe('contacts: save to phone and call', () => {
  it('downloads a vCard named after the contact, and has a Call button for each', async () => {
    const user = userEvent.setup();
    const created: Blob[] = [];
    (URL as unknown as { createObjectURL: (b: Blob) => string }).createObjectURL = (b) => (created.push(b), 'blob:test');
    (URL as unknown as { revokeObjectURL: (u: string) => void }).revokeObjectURL = () => undefined;
    const names: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      names.push(this.download);
    });
    renderAt('/contacts', 'landlord');
    expect(await screen.findByRole('link', { name: 'Call Suresh Kulkarni' })).toHaveAttribute('href', 'tel:+919845001234');
    await user.click(screen.getByRole('button', { name: 'Save Suresh Kulkarni to phone' }));
    expect(names).toEqual(['suresh-kulkarni.vcf']);
    expect(created).toHaveLength(1);
    expect(created[0]?.type).toContain('text/vcard');
  });

  it('shows a contact added from an issue in an open contacts page', async () => {
    renderAt('/contacts', 'landlord');
    await screen.findByRole('heading', { level: 2, name: 'Suresh Kulkarni' });
    await api.saveContact(landlord, { name: 'Gopal Reddy', trade: 'cleaner', phone: '98860 01234' });
    expect(await screen.findByRole('heading', { level: 2, name: 'Gopal Reddy' })).toBeInTheDocument();
  });
});

describe('demo bar', () => {
  it('shows where the data is kept and resets it only after a confirm', async () => {
    const user = userEvent.setup();
    await api.deleteContact(landlord, 'c-1');
    renderAt('/contacts', 'landlord');
    await screen.findByRole('heading', { level: 2, name: 'Manjunath Gowda' });
    expect(screen.getByText('Saved on this device')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 2, name: 'Suresh Kulkarni' })).toBeNull();

    await user.click(screen.getByRole('button', { name: /Reset demo data/ }));
    await user.click(screen.getByRole('button', { name: 'Keep my data' }));
    expect((await api.listContacts(landlord)).some((c) => c.id === 'c-1')).toBe(false);

    await user.click(screen.getByRole('button', { name: /Reset demo data/ }));
    await user.click(screen.getByRole('button', { name: 'Yes, reset' }));
    expect((await api.listContacts(landlord)).some((c) => c.id === 'c-1')).toBe(true);
    // The reset sends the visitor to the dashboard rather than leave them on a page that may no longer exist.
    expect(await screen.findByRole('heading', { level: 1, name: 'Tenancies' })).toBeInTheDocument();
  });
});

describe('US session', () => {
  it('switches role within the US demo pair and lands on the US tenancy', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <RoleProvider initialRole="landlord" initialRegion="US">
          <App />
        </RoleProvider>
      </MemoryRouter>,
    );
    await screen.findByText(/viewing as Maria Alvarez/);
    await user.click(screen.getByRole('button', { name: /See what Jordan Lee sees/ }));
    expect(await screen.findByRole('heading', { level: 1, name: /Barton Springs/ })).toBeInTheDocument();
    expect(screen.getByText(/viewing as Jordan Lee/)).toBeInTheDocument();
    expect(screen.queryByText(/Rohan|Ananya/)).toBeNull();
    expect(screen.getByRole('button', { name: /See what Maria Alvarez sees/ })).toBeInTheDocument();
  });
});

describe('quote figure', () => {
  const show = async (low: number, high: number) => {
    const issue = await api.getIssue(landlord, 'is-1');
    const q = { lowMinor: low, highMinor: high, currency: 'INR' as const, basis: 'test' };
    issue.triage = { ...issue.triage, assessment: { ...issue.triage.assessment!, quote: q } };
    const tenancy = await api.getTenancy(landlord, issue.tenancyId);
    render(
      <MemoryRouter>
        <RoleProvider initialRole="landlord">
          <DetailBody issue={issue} tenancy={tenancy} contacts={[]} />
        </RoleProvider>
      </MemoryRouter>,
    );
    return (await screen.findByText('Estimate')).closest('div')!;
  };

  it('shows one figure when low equals high', async () => {
    const row = within(await show(120000, 120000));
    expect(row.getByText('₹1,200.00')).toBeInTheDocument();
    expect(row.queryByText(/ to /)).toBeNull();
    expect(row.queryByText(/–/)).toBeNull();
  });

  it('shows a range when they differ', async () => {
    const row = within(await show(80000, 160000));
    expect(row.getByText('₹800.00 to ₹1,600.00')).toBeInTheDocument();
  });
});
