import { beforeEach, describe, expect, it } from 'vitest';
import { DEMO_ACTORS } from '../../../src/domain/actor';
import { MAX_DEPOSIT_MINOR, api, resetMockApi } from '../../../src/lib/api';

const landlord = DEMO_ACTORS.landlord;
const tenant = DEMO_ACTORS.tenant;
const good = { address: 'Test Heights, Pune', tenantEmail: 'a@b.co', depositCents: 100000 };
beforeEach(() => resetMockApi());

describe('review3: createTenancy validation', () => {
  it('BUG: an over-cap deposit gets the misleading message "greater than zero"', async () => {
    const err = await api.createTenancy(landlord, { ...good, depositCents: MAX_DEPOSIT_MINOR + 1 }).catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).not.toMatch(/greater than zero/i);
  });

  it('BUG: an unknown currency is accepted and stored', async () => {
    const bad = { ...good, currency: 'EUR' } as unknown as Parameters<typeof api.createTenancy>[1];
    await expect(api.createTenancy(landlord, bad)).rejects.toThrow();
  });

  it('rejects zero, negative, fractional, NaN and bad email; tenant is forbidden', async () => {
    for (const depositCents of [0, -5, 1.5, Number.NaN, Infinity]) {
      await expect(api.createTenancy(landlord, { ...good, depositCents })).rejects.toThrow();
    }
    await expect(api.createTenancy(landlord, { ...good, tenantEmail: 'nope' })).rejects.toThrow();
    await expect(api.createTenancy(tenant, good)).rejects.toThrow();
  });
});
