import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../../src/App';
import type { DemoRegion } from '../../../src/domain/actor';
import type { Role } from '../../../src/domain/roles';
import { api, resetMockApi } from '../../../src/lib/api';
import { FORBIDDEN_CLAIMS, MTA_TAG } from '../../../src/lib/agreementClauses';
import { RoleProvider } from '../../../src/lib/role';

function renderAt(path: string, role: Role, region: DemoRegion = 'IN') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <RoleProvider initialRole={role} initialRegion={region}>
        <App />
      </RoleProvider>
    </MemoryRouter>,
  );
}

const set = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => {
  sessionStorage.clear();
  resetMockApi();
});
afterEach(() => vi.restoreAllMocks());

describe('Agreement page access', () => {
  it('renders for the landlord, prefilled from the tenancy, with the draft banner and disclaimer above Generate', async () => {
    renderAt('/tenancies/t-1/agreement', 'landlord');
    expect(await screen.findByRole('heading', { level: 1, name: 'Draft rental agreement' })).toBeInTheDocument();
    expect(screen.getByText('Draft. Have a lawyer review it before signing.')).toBeInTheDocument();
    expect(screen.getByLabelText('State')).toHaveValue('Karnataka');
    expect(screen.getByLabelText("Tenant's name")).toHaveValue('Rohan Mehta');
    expect(screen.getByLabelText("Landlord's name")).toHaveValue('Ananya Rao');
    expect(screen.getByLabelText('Property address')).toHaveValue('Flat 4B, Prestige Lakeside, Whitefield, Bengaluru 560066');
    expect(screen.getByLabelText('Security deposit')).toHaveValue('150000');
    const generate = screen.getByRole('button', { name: 'Generate draft' });
    expect(screen.getByText('Draft. Not legal advice. Have a lawyer review it before signing.')).toBeInTheDocument();
    expect(generate).toBeEnabled();
    expect(screen.getByText(/Baseline is not a law firm/)).toBeInTheDocument();
  });

  it('is Forbidden for the tenant', async () => {
    renderAt('/tenancies/t-1/agreement', 'tenant');
    expect(await screen.findByText(/Not available for tenants/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Monthly rent')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Generate draft' })).toBeNull();
  });

  it('shows an Agreement button on the landlord tenancy page only', async () => {
    const { unmount } = renderAt('/tenancies/t-1', 'landlord');
    expect(await screen.findByRole('link', { name: /Agreement/ })).toHaveAttribute('href', '/tenancies/t-1/agreement');
    unmount();
    renderAt('/tenancies/t-1', 'tenant');
    await screen.findByText('Maintenance issues');
    expect(screen.queryByRole('link', { name: /^Agreement/ })).toBeNull();
  });

  it('is not found for a tenancy that is not the landlord\'s', async () => {
    renderAt('/tenancies/t-6/agreement', 'landlord');
    expect(await screen.findByText('Not found')).toBeInTheDocument();
  });
});

describe('Agreement builder, India', () => {
  const fillIndia = () => {
    set("Landlord's address", '12 Lake Road, Bengaluru');
    set("Tenant's address", '4 Park Street, Pune');
    set('Monthly rent', '50000');
    set('Rent increase on renewal (percent)', '5');
    set('Who will live there', 'Rohan and one family member');
    set('Notice to end (days)', '30');
    set('Who pays stamp duty and registration', 'the Tenant');
    set('Start date', '2027-01-01');
    set('End date', '2027-11-30');
  };

  it('shows the Model Tenancy Act tag on the deposit and entry fields, and never blocks a bigger deposit', async () => {
    renderAt('/tenancies/t-1/agreement', 'landlord');
    await screen.findByLabelText('Security deposit');
    expect(screen.getByLabelText('Entry notice (hours)')).toHaveValue('24');
    // The tenancy's deposit is the landlord's own figure, so only entry notice is tagged.
    expect(screen.getAllByText(MTA_TAG)).toHaveLength(1);
    fillIndia();
    expect(screen.getByText(/more than 2 months' rent/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: "Use 2 months' rent" }));
    expect(screen.getByLabelText('Security deposit')).toHaveValue('100000');
    expect(screen.getAllByText(MTA_TAG)).toHaveLength(2);
    set('Security deposit', '900000');
    expect(screen.getAllByText(MTA_TAG)).toHaveLength(1);
    await userEvent.click(screen.getByRole('button', { name: 'Generate draft' }));
    expect(await screen.findByRole('heading', { level: 2, name: /Rent Agreement \(Draft\)/ })).toBeInTheDocument();
  });

  it('refuses to generate until required fields are filled and says which', async () => {
    renderAt('/tenancies/t-1/agreement', 'landlord');
    await screen.findByLabelText('Monthly rent');
    await userEvent.click(screen.getByRole('button', { name: 'Generate draft' }));
    expect(await screen.findByText(/Monthly rent: fill this in/)).toBeInTheDocument();
    expect(screen.getByText(/Notice to end \(days\): fill this in/)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /\(Draft\)/ })).toBeNull();
  });

  it('generates a draft with clauses, annexure, checklist, header and disclaimer; optional clauses are off', async () => {
    const user = userEvent.setup();
    renderAt('/tenancies/t-1/agreement', 'landlord');
    await screen.findByLabelText('Monthly rent');
    fillIndia();
    expect(screen.getByLabelText(/Lock-in/)).not.toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Generate draft' }));
    const doc = (await screen.findByRole('heading', { level: 2, name: /Rent Agreement \(Draft\)/ })).closest('article')!;
    expect(within(doc).getByTestId('draft-header')).toHaveTextContent('Draft. Not legal advice. Have a lawyer review it before signing.');
    expect(within(doc).getByText(/₹50,000 a month/)).toBeInTheDocument();
    expect(within(doc).getAllByText(MTA_TAG)).toHaveLength(1);
    expect(within(doc).queryByText(/Lock-in/)).toBeNull();
    expect(within(doc).getByTestId('move-in-annex')).toHaveTextContent(/Annexure B/);
    expect(within(doc).getByTestId('move-in-annex')).toHaveTextContent(/Baseline move-in inspection/);
    expect(screen.getByRole('heading', { name: /After signing: checklist/ })).toBeInTheDocument();
    expect(screen.getByText(/Print the agreement on stamp paper/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Print/ })).toBeInTheDocument();
    for (const re of FORBIDDEN_CLAIMS) expect(doc.textContent).not.toMatch(re);
    expect(doc.textContent).not.toMatch(/\{\{/);
  });

  it('Delhi shows "Check with your Sub-Registrar" and no figure', async () => {
    const user = userEvent.setup();
    renderAt('/tenancies/t-1/agreement', 'landlord');
    await screen.findByLabelText('Monthly rent');
    await user.selectOptions(screen.getByLabelText('State'), 'Delhi');
    fillIndia();
    await user.click(screen.getByRole('button', { name: 'Generate draft' }));
    const note = await screen.findByTestId('fees-note');
    expect(note).toHaveTextContent('Check with your Sub-Registrar');
    expect(note.textContent).not.toMatch(/\d/);
    expect(screen.getByText(/stamp duty and registration fees for Delhi: Check with your Sub-Registrar/i)).toBeInTheDocument();
  });

  it('Maharashtra defaults to leave and licence wording', async () => {
    const user = userEvent.setup();
    renderAt('/tenancies/t-1/agreement', 'landlord');
    await screen.findByLabelText('Monthly rent');
    await user.selectOptions(screen.getByLabelText('State'), 'Maharashtra');
    expect(screen.getByLabelText('Type of agreement')).toHaveValue('LEAVE_AND_LICENCE');
    fillIndia();
    await user.click(screen.getByRole('button', { name: 'Generate draft' }));
    expect(await screen.findByRole('heading', { level: 2, name: /Leave and Licence Agreement/ })).toBeInTheDocument();
    expect(screen.getAllByText(/Licensor/).length).toBeGreaterThan(0);
    expect(screen.getByText(/IN-4/)).toBeInTheDocument();
  });

  it('turning an optional clause on reveals its field and adds it to the draft', async () => {
    const user = userEvent.setup();
    renderAt('/tenancies/t-1/agreement', 'landlord');
    await screen.findByLabelText('Monthly rent');
    fillIndia();
    expect(screen.queryByLabelText('Lock-in (months)')).toBeNull();
    await user.click(screen.getByLabelText(/Lock-in/));
    expect(screen.getByText(/Ask your lawyer how a lock-in works/)).toBeInTheDocument();
    set('Lock-in (months)', '6');
    await user.click(screen.getByRole('button', { name: 'Generate draft' }));
    expect(await screen.findByText(/first 6 months/)).toBeInTheDocument();
  });

  it('prints with window.print and downloads a .txt with the disclaimer in it', async () => {
    const user = userEvent.setup();
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    const blobs: Blob[] = [];
    (URL as unknown as { createObjectURL: (b: Blob) => string }).createObjectURL = (b) => (blobs.push(b), 'blob:x');
    (URL as unknown as { revokeObjectURL: () => void }).revokeObjectURL = () => {};
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    renderAt('/tenancies/t-1/agreement', 'landlord');
    await screen.findByLabelText('Monthly rent');
    fillIndia();
    await user.click(screen.getByRole('button', { name: 'Generate draft' }));
    await user.click(await screen.findByRole('button', { name: /^Print/ }));
    expect(print).toHaveBeenCalledOnce();
    await user.click(screen.getByRole('button', { name: /Download \.txt/ }));
    expect(click).toHaveBeenCalled();
    const text = await blobs[0]!.text();
    expect(text.startsWith('Draft. Not legal advice. Have a lawyer review it before signing.')).toBe(true);
    expect(text).toContain('Baseline is not a law firm');
    expect(text).not.toMatch(/\{\{/);
  });
});

describe('Agreement builder, USA', () => {
  const fillUs = () => {
    set("Landlord's address", '9 Elm St, Austin, TX');
    set('Monthly rent', '1800');
    set('Who will live there', 'no other occupants');
    set('Start date', '2027-02-01');
    set('End date', '2028-01-31');
    set('Notice to end (days)', '30');
    set('Utilities the Tenant pays', 'electricity and internet');
    set('Utilities the Landlord pays', 'water');
    set('Pets', 'no pets');
    set('Smoking', 'no smoking indoors');
    set('Entry notice (hours)', '24');
  };

  it('prefills from the Texas tenancy, builds a lease, and shows the Texas notes', async () => {
    const user = userEvent.setup();
    renderAt('/tenancies/t-6/agreement', 'landlord', 'US');
    await screen.findByLabelText('Monthly rent');
    expect(screen.getByLabelText('US state')).toHaveValue('TX');
    expect(screen.getByLabelText('Security deposit')).toHaveValue('1800');
    expect(screen.queryByText(MTA_TAG)).toBeNull();
    expect(screen.getByLabelText('Entry notice (hours)')).toHaveValue('');
    fillUs();
    await user.click(screen.getByRole('button', { name: 'Generate draft' }));
    expect(await screen.findByRole('heading', { level: 2, name: /Residential Lease, Texas/ })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /State notes: Texas/ })).toBeInTheDocument();
    expect(screen.getByTestId('move-in-annex')).toHaveTextContent('Exhibit A: Move-in condition report');
    expect(screen.getByText(/Give the tenant a complete copy, with every exhibit/)).toBeInTheDocument();
    expect(screen.queryByText(MTA_TAG)).toBeNull();
  });

  const usTenancy = (state: string) =>
    api.createTenancy({ role: 'landlord', userId: 'u-landlord-maria' }, { address: '5 Oak Ave', tenantEmail: 'a@b.co', depositCents: 100000, country: 'US', state });

  it('locks the state to the property\'s state', async () => {
    renderAt('/tenancies/t-6/agreement', 'landlord', 'US');
    expect(await screen.findByLabelText('US state')).toBeDisabled();
  });

  it('shows Not supported yet for another state and cannot generate', async () => {
    const t = await usTenancy('PA');
    renderAt(`/tenancies/${t.id}/agreement`, 'landlord', 'US');
    await screen.findByLabelText('US state');
    expect(screen.getByRole('alert')).toHaveTextContent('Not supported yet');
    expect(screen.getByRole('button', { name: 'Generate draft' })).toBeDisabled();
    expect(screen.queryByLabelText('Monthly rent')).toBeNull();
  });

  it('never generates for North Carolina, shows its notes as information', async () => {
    const t = await usTenancy('NC');
    renderAt(`/tenancies/${t.id}/agreement`, 'landlord', 'US');
    await screen.findByLabelText('US state');
    expect(screen.getByLabelText('US state')).toHaveValue('NC');
    expect(screen.getByRole('alert')).toHaveTextContent(/does not generate a lease for North Carolina/);
    expect(screen.getByRole('button', { name: 'Generate draft' })).toBeDisabled();
    expect(screen.getByRole('heading', { name: /State notes: North Carolina/ })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Residential Lease/ })).toBeNull();
  });

});

describe('Agreement builder, manager decisions', () => {
  it('with no deposit on the tenancy, follows two months\' rent with the tag until the landlord edits it', async () => {
    const original = api.getTenancy;
    vi.spyOn(api, 'getTenancy').mockImplementation(async (actor, id) => ({ ...(await original(actor, id)), depositCents: 0 }));
    renderAt('/tenancies/t-1/agreement', 'landlord');
    expect(await screen.findByLabelText('Security deposit')).toHaveValue('');
    expect(screen.getAllByText(MTA_TAG)).toHaveLength(1);
    set('Monthly rent', '25000');
    expect(screen.getByLabelText('Security deposit')).toHaveValue('50000');
    expect(screen.getAllByText(MTA_TAG)).toHaveLength(2);
    set('Security deposit', '61000');
    set('Monthly rent', '30000');
    expect(screen.getByLabelText('Security deposit')).toHaveValue('61000');
    expect(screen.getAllByText(MTA_TAG)).toHaveLength(1);
  });

  it('prints the checklist, state notes and signing note', async () => {
    renderAt('/tenancies/t-6/agreement', 'landlord', 'US');
    await screen.findByLabelText('Monthly rent');
    set("Landlord's address", '9 Elm St');
    set('Monthly rent', '1800');
    set('Who will live there', 'no other occupants');
    set('Start date', '2027-02-01');
    set('End date', '2028-01-31');
    set('Notice to end (days)', '30');
    set('Utilities the Tenant pays', 'electricity');
    set('Utilities the Landlord pays', 'water');
    set('Pets', 'no pets');
    set('Smoking', 'no smoking');
    set('Entry notice (hours)', '24');
    fireEvent.click(screen.getByRole('button', { name: 'Generate draft' }));
    for (const el of [
      screen.getByRole('heading', { name: /After signing: checklist/ }),
      screen.getByRole('heading', { name: /State notes: Texas/ }),
      screen.getByText(/Facts last checked/),
      screen.getAllByText(/Baseline does not do e-signature/).at(-1)!,
    ]) expect(el.closest('.no-print')).toBeNull();
  });
});
