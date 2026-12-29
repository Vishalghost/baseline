/* eslint-disable @typescript-eslint/no-explicit-any -- the test edits raw stored JSON */
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../../src/App';
import { DEMO_ACTORS } from '../../../src/domain/actor';
import { ValidationError, api, reloadFromStorage, resetMockApi } from '../../../src/lib/api';
import { RoleProvider } from '../../../src/lib/role';

const L = DEMO_ACTORS.landlord;
const KEY = 'baseline.db.v2';

/** One of the Indian landlord's prices in dollars, as a landlord with properties in both markets would have. */
beforeEach(() => {
  sessionStorage.clear();
  resetMockApi();
  const raw = JSON.parse(localStorage.getItem(KEY)!);
  Object.assign(raw.db.prices.find((p: any) => p.id === 'p-1'), { label: 'Dollar repaint', currency: 'USD' });
  localStorage.setItem(KEY, JSON.stringify(raw));
  reloadFromStorage();
});

describe('a price item in another currency', () => {
  it('cannot be put on a finding', async () => {
    await expect(api.setFindingPriceItem(L, 'f-6', 'p-1')).rejects.toThrow(ValidationError);
    expect((await api.listFindings(L, 't-2')).find((f) => f.id === 'f-6')!.amountCents).toBe(0);
  });

  it('is not listed on the review page', async () => {
    render(
      <MemoryRouter initialEntries={['/tenancies/t-2/review']}>
        <RoleProvider initialRole="landlord"><App /></RoleProvider>
      </MemoryRouter>,
    );
    const [select] = await screen.findAllByLabelText('Price-list item');
    expect(within(select!).queryByRole('option', { name: /Dollar repaint/ })).toBeNull();
    expect(within(select!).getByRole('option', { name: /Carpet/ })).toBeInTheDocument();
  });
});
