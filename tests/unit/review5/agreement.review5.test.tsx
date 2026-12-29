import { fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { api, resetMockApi } from '../../../src/lib/api';
import { buildAgreement, formatAmount, initialInput, parseAmount } from '../../../src/lib/agreement';
import { INDIA_STAMP_SOURCES, MTA_TAG } from '../../../src/lib/agreementClauses';
import { L, fillForm, fullInput, renderAt } from './helpers';

beforeEach(() => {
  sessionStorage.clear();
  resetMockApi();
});

const form = () => screen.getByRole('form', { name: 'Agreement details' });
const generate = () => fireEvent.click(screen.getByRole('button', { name: 'Generate draft' }));

describe('review5: agreement builder', () => {
  it('BUG: a lease is generated for a North Carolina property by picking another state in the dropdown', async () => {
    const t = await api.createTenancy(L, { address: '5 Oak St, Raleigh, NC 27601', tenantEmail: 'a@b.co', depositCents: 100000, country: 'US', state: 'NC' });
    renderAt(`/tenancies/${t.id}/agreement`, 'landlord');
    fireEvent.change(await screen.findByLabelText('US state'), { target: { value: 'TX' } });
    fillForm(form());
    generate();
    expect(screen.queryByTestId('draft-header')).toBeNull();
  });

  it('BUG: end date before start date: "fill in the highlighted fields" but nothing is highlighted or explained', async () => {
    renderAt('/tenancies/t-1/agreement', 'landlord');
    await screen.findByLabelText('State');
    fillForm(form());
    fireEvent.change(screen.getByLabelText('End date'), { target: { value: '2026-01-01' } });
    generate();
    expect(screen.queryByTestId('draft-header')).toBeNull();
    expect(screen.getByText(/end date must be after the start date/i)).toBeInTheDocument();
  });

  it('BUG: focus does not move to the first invalid field after a failed Generate', async () => {
    renderAt('/tenancies/t-1/agreement', 'landlord');
    await screen.findByLabelText('State');
    generate();
    expect(document.activeElement).toHaveAttribute('aria-invalid', 'true');
  });

  it('BUG: the .txt states a stamp duty rate with no source link (research section 8, item 8)', async () => {
    const r = buildAgreement(await fullInput());
    if (!r.ok) throw new Error(r.message);
    expect(r.draft.text).toContain('0.5 percent');
    expect(r.draft.text).toContain(INDIA_STAMP_SOURCES.Karnataka.url);
  });

  it('BUG: the landlord\'s own entry notice (1 hour) is still labelled a Model Tenancy Act suggestion', async () => {
    const input = await fullInput();
    input.values.entry_notice_hours = '1';
    const r = buildAgreement(input);
    if (!r.ok) throw new Error(r.message);
    const a12 = r.draft.clauses.find((c) => c.id === 'A12')!;
    expect(a12.mtaTag).not.toBe(MTA_TAG);
  });

  it('BUG: a tenancy with no tenant yet puts the invite email in as the tenant\'s legal name', async () => {
    const t = await api.createTenancy(L, { address: 'New Flat, Pune', tenantEmail: 'someone@example.com', depositCents: 100000 });
    expect(initialInput(t, 'Ananya Rao').values.tenant_name ?? '').not.toContain('@');
  });

  it('BUG: "12,50" is silently read as 1250', () => {
    expect(parseAmount('12,50')).not.toBe(1250);
  });

  it('BUG: money with paise or cents prints one decimal ("25,000.5")', () => {
    expect(formatAmount(25000.5, 'US')).toBe('25,000.50');
  });

  it('BUG: 1 Jan to 1 Dec is printed as a 12 month term', async () => {
    const input = await fullInput();
    input.values.end_date = '2027-12-01';
    const r = buildAgreement(input);
    if (!r.ok) throw new Error(r.message);
    expect(r.draft.text).not.toContain('12 months, from 1 January 2027 to 1 December 2027');
  });
});

describe('review5: agreement controls that held', () => {
  it('NC is refused in logic with any casing or padding; unsupported states too', async () => {
    const input = await fullInput();
    for (const state of ['NC', ' nc ', 'IL', 'OH', '', 'Texas']) {
      expect(buildAgreement({ ...input, country: 'US', state }).ok).toBe(false);
    }
    expect(buildAgreement({ ...input, state: 'Haryana' }).ok).toBe(false);
  });

  it('Delhi shows no stamp figure; no {{ }}; licence wording has no Landlord/Tenant; .txt has every clause', async () => {
    const input = { ...(await fullInput()), state: 'Delhi', indiaKind: 'LEAVE_AND_LICENCE' as const, optional: { A16: true, A18: true } };
    Object.assign(input.values, { cost_bearer: 'both equally', lock_in_months: '3', overstay_daily_charge: '500', tenant_name: '<b>$& O\'Brien</b> ' + 'x'.repeat(300) });
    const r = buildAgreement(input);
    if (!r.ok) throw new Error(JSON.stringify(r.errors));
    expect(r.draft.text).not.toMatch(/\{\{|\}\}|percent of|maximum ₹/);
    expect(r.draft.text).toContain("<b>$& O'Brien</b>");
    for (const c of r.draft.clauses) {
      expect(r.draft.text).toContain(c.text);
      expect(c.text).not.toMatch(/\bLandlord\b|\bTenant\b/);
    }
  });

  it('a foreign landlord tenancy id is "Not found"', async () => {
    renderAt('/tenancies/t-3/agreement', 'landlord');
    expect(await screen.findByRole('heading', { name: 'Not found' })).toBeInTheDocument();
    expect(screen.queryByText(/Imran/)).toBeNull();
  });
});
