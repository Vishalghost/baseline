/* eslint-disable @typescript-eslint/no-explicit-any -- tests poke at raw stored JSON */
import { fireEvent, render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { App } from '../../../src/App';
import { DEMO_ACTORS, DEMO_US_ACTORS, type DemoRegion } from '../../../src/domain/actor';
import type { Role } from '../../../src/domain/roles';
import { api } from '../../../src/lib/api';
import { initialInput, type AgreementInput } from '../../../src/lib/agreement';
import { RoleProvider } from '../../../src/lib/role';

export const L = DEMO_ACTORS.landlord;
export const T = DEMO_ACTORS.tenant;
export const USL = DEMO_US_ACTORS.landlord;
export const UST = DEMO_US_ACTORS.tenant;
export const KEY = 'baseline.db.v2';

export function renderAt(path: string, role: Role, region: DemoRegion = 'IN') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <RoleProvider initialRole={role} initialRegion={region}>
        <App />
      </RoleProvider>
    </MemoryRouter>,
  );
}

/** Fill every empty agreement input with something valid. */
export function fillForm(form: HTMLElement) {
  form.querySelectorAll('input').forEach((i) => {
    if (i.type === 'checkbox' || i.value) return;
    const value =
      i.type === 'date' ? (i.id === 'ag-end_date' ? '2027-11-30' : i.id.startsWith('ag-inspection') ? '' : '2027-01-01')
      : i.inputMode === 'decimal' || i.inputMode === 'numeric' ? '10'
      : 'Some value';
    if (value) fireEvent.change(i, { target: { value } });
  });
}

/** A complete, valid draft input for a seeded tenancy. */
export async function fullInput(tenancyId = 't-1'): Promise<AgreementInput> {
  const input = initialInput(await api.getTenancy(L, tenancyId), 'Ananya Rao', '2026-12-29');
  Object.assign(input.values, {
    city: 'Bengaluru', landlord_address: 'A', tenant_address: 'B', start_date: '2027-01-01', end_date: '2027-11-30',
    rent_amount: '25000', escalation_percent: '5', occupant_names: 'one adult', notice_days: '30', cost_bearer: 'the Tenant',
  });
  return input;
}

/** A US (Texas) tenancy created by the India demo landlord, with one issue reported by its invited tenant. */
export async function usTenancyOfIndianLandlord(title: string) {
  const t = await api.createTenancy(L, { address: '1 Main St, Austin', tenantEmail: 'x@y.co', depositCents: 100000, country: 'US', state: 'TX' });
  const tenant = { role: 'tenant' as const, userId: `u-invited-${t.id.slice(2)}` };
  const issue = await api.createIssue(tenant, t.id, { room: 'Bedroom', title, description: '', photo: null });
  return { t, issue };
}

/** What a second tab does: write storage, then the browser fires `storage` in this tab. */
export function otherTab(mutate: (db: any) => void) {
  const raw = JSON.parse(localStorage.getItem(KEY)!);
  mutate(raw.db);
  localStorage.setItem(KEY, JSON.stringify(raw));
  window.dispatchEvent(new StorageEvent('storage', { key: KEY }));
}
