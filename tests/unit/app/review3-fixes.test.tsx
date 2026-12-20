import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../../src/App';
import { DEMO_ACTORS } from '../../../src/domain/actor';
import { ReportBody } from '../../../src/features/report/Report';
import { api, ForbiddenError, resetMockApi, ValidationError, type ReportData } from '../../../src/lib/api';
import { RoleProvider } from '../../../src/lib/role';

beforeEach(() => resetMockApi());

describe('negative refund', () => {
  it('shows zero refund and the shortfall when deductions exceed the deposit', async () => {
    const real = (await api.getReport(DEMO_ACTORS.tenant, 't-1'))!;
    const report: ReportData = { ...real, depositCents: 100 };
    render(<MemoryRouter><RoleProvider initialRole="landlord"><ReportBody report={report} id="t-1" /></RoleProvider></MemoryRouter>);
    expect(screen.getAllByText(/Deductions exceed the deposit by/).length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toMatch(/[-−]\s?₹/);
  });
});

describe('issueReport and role-first checks', () => {
  it('refuses to issue without a sealed move-out', async () => {
    await expect(api.issueReport(DEMO_ACTORS.landlord, 't-2')).rejects.toBeInstanceOf(ValidationError); // pending findings
    const t = await api.createTenancy(DEMO_ACTORS.landlord, {
      address: 'A', unit: '', tenantEmail: 'a@b.co', depositCents: 100,
    });
    const err = await api.issueReport(DEMO_ACTORS.landlord, t.id).catch((e: Error) => e);
    expect((err as Error).message).toBe('Record and seal the move-out walkthrough first.');
  });

  it('gives a tenant the same Forbidden error for known and unknown finding ids', async () => {
    for (const id of ['f-5', 'f-nope']) {
      await expect(api.confirmFinding(DEMO_ACTORS.tenant, id)).rejects.toBeInstanceOf(ForbiddenError);
      await expect(api.rejectFinding(DEMO_ACTORS.tenant, id)).rejects.toBeInstanceOf(ForbiddenError);
      await expect(api.setFindingPriceItem(DEMO_ACTORS.tenant, id, null)).rejects.toBeInstanceOf(ForbiddenError);
    }
  });
});

describe('capture page', () => {
  const at = (path: string) =>
    render(<MemoryRouter initialEntries={[path]}><RoleProvider initialRole="landlord"><App /></RoleProvider></MemoryRouter>);

  it('is fully locked for the issued tenancy: no room buttons, no camera', async () => {
    at('/tenancies/t-1/capture');
    expect(await screen.findByRole('heading', { name: 'Recording is locked' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Kitchen' })).toBeNull();
    expect(screen.queryByText(/Live camera opens here/)).toBeNull();
  });

  it('is open for the demo landlord\'s recordable tenancy t-5', async () => {
    at('/tenancies/t-5/capture?kind=MOVE_OUT');
    expect(await screen.findByRole('button', { name: 'Kitchen' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Recording is locked' })).toBeNull();
  });

  it('sends the landlord to the tenant home, not t-5, from the demo bar', async () => {
    at('/tenancies/t-5');
    await screen.findByRole('heading', { level: 1, name: /Prestige Shantiniketan/ });
    await userEvent.click(screen.getByRole('button', { name: /See what Rohan Mehta sees/ }));
    expect(await screen.findByRole('heading', { level: 1, name: /move-out report/i })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 1, name: /Prestige Shantiniketan/ })).toBeNull();
  });
});
