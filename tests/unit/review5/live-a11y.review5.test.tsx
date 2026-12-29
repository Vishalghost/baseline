/* eslint-disable @typescript-eslint/no-explicit-any -- tests poke at raw stored JSON */
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { api, reloadFromStorage, resetMockApi } from '../../../src/lib/api';
import { L, T, USL, UST, KEY, otherTab, renderAt } from './helpers';

beforeEach(() => {
  sessionStorage.clear();
  resetMockApi();
});

describe('review5: live sync', () => {
  it('BUG: the landlord\'s open report does not show a dispute made in the tenant tab', async () => {
    renderAt('/tenancies/t-1/report', 'landlord');
    await screen.findByRole('heading', { name: 'Move-out report' });
    await act(async () => otherTab((db) => { db.findings.find((f: any) => f.id === 'f-1').dispute = { reason: 'Was there before' }; }));
    expect(await screen.findByText(/Was there before/, {}, { timeout: 500 })).toBeInTheDocument();
  });

  it('BUG: the tenant\'s "No report yet" page does not update when the landlord tab issues the report', async () => {
    renderAt('/tenancies/t-6/report', 'tenant', 'US');
    await screen.findByText('No report yet');
    await act(async () => otherTab((db) => {
      Object.assign(db.tenancies.find((t: any) => t.id === 't-6'), { status: 'REPORT_ISSUED', issuedAt: '2026-12-29T00:00:00Z' });
    }));
    expect(await screen.findByRole('heading', { name: 'Move-out report' }, { timeout: 500 })).toBeInTheDocument();
  });

  it('BUG: partly corrupt stored data is accepted instead of reseeding, and every read throws', async () => {
    const raw = JSON.parse(localStorage.getItem(KEY)!);
    raw.db.tenancies = [null];
    localStorage.setItem(KEY, JSON.stringify(raw));
    reloadFromStorage();
    await expect(api.listTenancies(L)).resolves.toBeDefined();
  });
});

describe('review5: role switch', () => {
  it('BUG: switching to tenant on the agreement page lands on a "Not available" wall', async () => {
    renderAt('/tenancies/t-1/agreement', 'landlord');
    await userEvent.click(await screen.findByRole('button', { name: /See what Rohan Mehta sees/ }));
    await screen.findByText(/viewing as Rohan Mehta/);
    expect(screen.queryByText(/Not available for tenants/)).toBeNull();
  });

  it('BUG: switching to landlord on "Report a problem" lands on a "Not available" wall', async () => {
    renderAt('/tenancies/t-1/issues/new', 'tenant');
    await userEvent.click(await screen.findByRole('button', { name: /See what Ananya Rao sees/ }));
    await screen.findByText(/viewing as Ananya Rao/);
    expect(screen.queryByText(/Not available for landlords/)).toBeNull();
  });
});

describe('review5: accessibility', () => {
  it('BUG: Help form errors leave focus on the Send button and are not announced', async () => {
    renderAt('/help', 'tenant');
    await userEvent.click(screen.getByRole('button', { name: /Send message/ }));
    await screen.findByText('Write a message.');
    expect(document.activeElement).toBe(screen.getByLabelText('Subject'));
  });
});

describe('review5: privacy controls that held', () => {
  it('tenant API results carry no assessment, quote or phone, and landlord-only calls are refused', async () => {
    for (const [tenant, id] of [[T, 't-1'], [UST, 't-6']] as const) {
      const all = JSON.stringify([
        await api.listTenancies(tenant), await api.listIssues(tenant), await api.getReport(tenant, id), await api.listSupportTickets(tenant),
      ]);
      expect(all).not.toMatch(/likelyCause|recommendedFix|lowMinor|\+91|\+1\d{10}|unitCents/);
      await expect(api.listContacts(tenant)).rejects.toThrow();
      await expect(api.listPriceItems(tenant)).rejects.toThrow();
      await expect(api.listFindings(tenant, id)).rejects.toThrow();
      expect((await api.getHomeContacts(tenant, id)).landlord.phone).toBeTruthy();
    }
  });

  it('landlords cannot read each other', async () => {
    await expect(api.getTenancy(USL, 't-1')).rejects.toThrow();
    await expect(api.getIssue(L, 'is-7')).rejects.toThrow();
    await expect(api.getReport(USL, 't-1')).rejects.toThrow();
    await expect(api.deleteContact(USL, 'c-1')).rejects.toThrow();
    expect((await api.listContacts(USL)).every((c) => c.country === 'US')).toBe(true);
  });

  it('tenant Emergency page shows the landlord and national numbers, never a fixer', async () => {
    const { container } = renderAt('/emergency', 'tenant', 'US');
    await screen.findByText('Maria Alvarez');
    expect(container.textContent).toContain('911');
    expect(container.textContent).not.toMatch(/Lone Star|Cool Breeze|Dale|555-01(42|57|63)|112/);
  });
});
