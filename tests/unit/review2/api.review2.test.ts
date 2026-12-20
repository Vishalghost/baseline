import { beforeEach, describe, expect, it } from 'vitest';
import { DEMO_ACTORS } from '../../../src/domain/actor';
import { api, resetMockApi } from '../../../src/lib/api';

const landlord = DEMO_ACTORS.landlord;
const tenant = DEMO_ACTORS.tenant;
beforeEach(() => resetMockApi());

describe('issued report is immutable (spec 6.5: reviewFinding needs report DRAFT)', () => {
  it('BUG: rejectFinding on a confirmed item of an ISSUED report must fail, not silently shrink the report', async () => {
    await expect(api.rejectFinding(landlord, 'f-1')).rejects.toThrow();
    const report = await api.getReport(tenant, 't-1');
    expect(report?.items.map((i) => i.id)).toContain('f-1');
  });

  it('BUG: setFindingPriceItem on a confirmed item of an ISSUED report must fail, not change the charge', async () => {
    await expect(api.setFindingPriceItem(landlord, 'f-1', 'p-3')).rejects.toThrow();
    const report = await api.getReport(tenant, 't-1');
    expect(report?.items.find((i) => i.id === 'f-1')?.amountCents).toBe(350000);
  });

  it('BUG: confirmFinding on a pending item of an ISSUED report must fail (tenant sees a new charge after issuance)', async () => {
    await api.setFindingPriceItem(landlord, 'f-3', 'p-4').catch(() => undefined);
    await expect(api.confirmFinding(landlord, 'f-3')).rejects.toThrow();
    const report = await api.getReport(tenant, 't-1');
    expect(report?.items.map((i) => i.id)).not.toContain('f-3');
  });
});
