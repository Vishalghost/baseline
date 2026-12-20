import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { App } from '../../../src/App';
import { DEMO_ACTORS } from '../../../src/domain/actor';
import { api } from '../../../src/lib/api';
import { RoleProvider } from '../../../src/lib/role';

function renderAt(path: string, role: 'landlord' | 'tenant') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <RoleProvider initialRole={role}>
        <App />
      </RoleProvider>
    </MemoryRouter>,
  );
}

describe('app review', () => {
  it('BUG: api.getReport exposes a PENDING (unconfirmed) finding to the tenant (spec: confirmed items only)', async () => {
    const r = await api.getReport(DEMO_ACTORS.tenant, 't-1');
    expect(r!.items.every((i) => i.status === 'CONFIRMED')).toBe(true);
  });

  it('BUG: tenant report total includes the unconfirmed carpet charge', async () => {
    renderAt('/tenancies/t-1/report', 'tenant');
    const total = (await screen.findByText('Total deductions')).closest('tr')!;
    // Product decision 2026-12-20: disputed confirmed charges stay in the total (still withheld).
    // Seed: f-1 ₹3,500 confirmed + f-2 ₹1,800 confirmed & disputed; f-3 PENDING must not count.
    expect(within(total).getByText('₹5,300.00')).toBeInTheDocument();
  });

  it('BUG: tenant can open the landlord-only review screen and see PENDING AI findings', async () => {
    renderAt('/tenancies/t-1/review', 'tenant');
    await screen.findByRole('heading', { name: /review findings/i });
    expect(screen.queryByRole('button', { name: 'Confirm' })).toBeNull();
  });

  it('BUG: finding already flagged disputed:true still renders an enabled "Dispute" button', async () => {
    renderAt('/tenancies/t-1/report', 'tenant');
    await screen.findAllByText(/Bedroom: Carpet by window/);
    const btns = screen.getAllByRole('button', { name: /Dispute Bedroom Carpet/ });
    expect(btns[0]).toBeDisabled();
  });

  it('BUG: tenant sees tenancy t-2 (not theirs) via direct URL', async () => {
    renderAt('/tenancies/t-2', 'tenant');
    expect(await screen.findByRole('heading', { level: 1, name: /Sobha Dream Acres/ }).then(() => 'visible', () => 'hidden')).toBe('hidden');
  });

  it('BUG: capture room chips announce as toggle buttons that are never pressed', async () => {
    renderAt('/tenancies/t-5/capture?kind=MOVE_OUT', 'landlord');
    const chip = await screen.findByRole('button', { name: 'Kitchen' });
    expect(chip).not.toHaveAttribute('aria-pressed');
  });
});
