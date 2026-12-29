import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../../src/App';
import { DEMO_US_ACTORS } from '../../../src/domain/actor';
import type { DemoRegion } from '../../../src/domain/actor';
import type { Role } from '../../../src/domain/roles';
import { api, resetMockApi } from '../../../src/lib/api';
import { EMERGENCY_ADVICE, EMERGENCY_NUMBERS } from '../../../src/lib/region';
import { RoleProvider } from '../../../src/lib/role';
import { FORBIDDEN_CLAIMS } from '../../../src/lib/agreementClauses';
import { dialHref } from '../../../src/features/emergency/dial';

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
afterEach(() => vi.restoreAllMocks());

describe('the emergency number list (research section 3)', () => {
  it('has exactly the confirmed numbers and no unverified ones', () => {
    expect(EMERGENCY_NUMBERS.IN.map((e) => e.number)).toEqual(['112', '100', '101', '108', '1091', '181', '1906']);
    expect(EMERGENCY_NUMBERS.US.map((e) => e.number)).toEqual(['911', '988', '1-800-222-1222']);
    for (const unverified of ['102', '1098', '1930', '1070', '1078']) {
      expect(EMERGENCY_NUMBERS.IN.some((e) => e.number === unverified)).toBe(false);
    }
  });
  it('keeps the gas-leak advice as text, not a number', () => {
    expect(EMERGENCY_ADVICE.US.join(' ')).toMatch(/leave the building, call 911, then call your gas utility/i);
    expect(EMERGENCY_NUMBERS.US.some((e) => /gas/i.test(e.label))).toBe(false);
  });
  it('flows through getHomeContacts', async () => {
    const h = await api.getHomeContacts({ role: 'tenant', userId: 'u-tenant-rohan' }, 't-1');
    expect(h.emergency.map((e) => e.number)).toEqual(EMERGENCY_NUMBERS.IN.map((e) => e.number));
  });
  it('builds dial links without a plus sign', () => {
    expect(dialHref('112')).toBe('tel:112');
    expect(dialHref('1-800-222-1222')).toBe('tel:18002221222');
  });
});

describe('Emergency page', () => {
  it('shows the India tenant their landlord and the national numbers as call links', async () => {
    renderAt('/emergency', 'tenant');
    expect(await screen.findByRole('heading', { level: 1, name: 'Emergency contacts' })).toBeInTheDocument();
    expect(await screen.findByText('Ananya Rao')).toBeInTheDocument();
    expect(screen.getByText('+91 98450 12345')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Call Ananya/ })).toHaveAttribute('href', 'tel:+919845012345');
    expect(screen.getByRole('link', { name: /Call All emergencies \(police, fire, ambulance\): 112/ })).toHaveAttribute('href', 'tel:112');
    for (const n of ['100', '101', '108', '1091', '181', '1906']) {
      expect(document.querySelector(`a.sos[href="tel:${n}"]`)).not.toBeNull();
    }
    expect(screen.getByText(/switch off the regulator/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /save to phone/i })).toBeInTheDocument();
  });

  it('shows the US demo tenant Jordan the landlord, 911, 988, poison help and the gas advice', async () => {
    renderAt('/emergency', 'tenant', 'US');
    expect(await screen.findByText('Maria Alvarez')).toBeInTheDocument();
    expect(screen.getByText('+1 (512) 555-0134')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Call Maria/ })).toHaveAttribute('href', 'tel:+15125550134');
    expect(document.querySelector('a.sos[href="tel:911"]')).not.toBeNull();
    expect(document.querySelector('a.sos[href="tel:988"]')).not.toBeNull();
    expect(document.querySelector('a.sos[href="tel:18002221222"]')).not.toBeNull();
    expect(screen.getByText(/leave the building, call 911, then call your gas utility/i)).toBeInTheDocument();
    expect(document.querySelector('a.sos[href="tel:112"]')).toBeNull();
  });

  it('saves the landlord to the phone as a vCard', async () => {
    const user = userEvent.setup();
    const created: Blob[] = [];
    (URL as unknown as { createObjectURL: (b: Blob) => string }).createObjectURL = (b) => (created.push(b), 'blob:x');
    (URL as unknown as { revokeObjectURL: () => void }).revokeObjectURL = () => {};
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    renderAt('/emergency', 'tenant');
    await user.click(await screen.findByRole('button', { name: /save to phone/i }));
    expect(click).toHaveBeenCalled();
    const text = await created[0]!.text();
    expect(text).toContain('BEGIN:VCARD');
    expect(text).toContain('TEL;TYPE=CELL:+919845012345');
    expect(text).toContain('FN:Ananya Rao');
  });

  it('never shows a fixer phone, name or WhatsApp link', async () => {
    renderAt('/emergency', 'tenant');
    await screen.findByText('Ananya Rao');
    const contacts = await api.listContacts({ role: 'landlord', userId: 'u-landlord-ananya' });
    expect(contacts.length).toBeGreaterThan(0);
    const html = document.body.innerHTML;
    for (const c of contacts) {
      expect(html).not.toContain(c.phone);
      expect(html).not.toContain(c.phone.replace(/\D/g, ''));
      expect(html).not.toContain(c.name);
    }
    expect(html).not.toContain('wa.me');
    const tels = [...document.querySelectorAll('a[href^="tel:"]')].map((a) => a.getAttribute('href'));
    expect(tels).toContain('tel:+919845012345');
    // Only the landlord and the national numbers.
    expect(tels.filter((h) => h?.startsWith('tel:+'))).toEqual(['tel:+919845012345']);
  });

  it('gives the US tenant no fixer phone either', async () => {
    renderAt('/emergency', 'tenant', 'US');
    await screen.findByText('Maria Alvarez');
    for (const c of await api.listContacts(DEMO_US_ACTORS.landlord)) {
      expect(document.body.innerHTML).not.toContain(c.phone.replace(/\D/g, ''));
    }
  });

  it.each([['IN', 'Ananya Rao'], ['US', 'Maria Alvarez']] as const)('page text for %s has no forbidden claims', async (region, name) => {
    renderAt('/emergency', 'tenant', region);
    await screen.findByText(name);
    const text = document.body.textContent ?? '';
    for (const re of FORBIDDEN_CLAIMS) expect(text).not.toMatch(re);
    expect(text).not.toMatch(/squatter/i);
    const data = JSON.stringify([EMERGENCY_NUMBERS, EMERGENCY_ADVICE]);
    for (const re of FORBIDDEN_CLAIMS) expect(data).not.toMatch(re);
  });

  it('is forbidden for the landlord', async () => {
    renderAt('/emergency', 'landlord');
    expect(await screen.findByText(/Not available for landlords/)).toBeInTheDocument();
    expect(screen.queryByText('Call Ananya')).toBeNull();
    expect(document.querySelector('a.sos')).toBeNull();
  });

  it('puts the nav link and the Your home link on the tenant side only', async () => {
    renderAt('/tenancies/t-1', 'tenant');
    const nav = await screen.findByRole('navigation', { name: 'Primary' });
    expect(within(nav).getByRole('link', { name: 'Emergency' })).toHaveAttribute('href', '/emergency');
    const home = await screen.findByRole('region', { name: /At a glance/ });
    expect(within(home).getByRole('link', { name: /Emergency contacts/ })).toHaveAttribute('href', '/emergency');
  });

  it('hides the nav link from the landlord', async () => {
    renderAt('/dashboard', 'landlord');
    const nav = await screen.findByRole('navigation', { name: 'Primary' });
    expect(within(nav).queryByRole('link', { name: 'Emergency' })).toBeNull();
    expect(within(nav).getByRole('link', { name: 'Help' })).toBeInTheDocument();
  });
});
