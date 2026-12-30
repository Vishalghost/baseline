import { beforeEach, describe, expect, it } from 'vitest';
import { DEMO_ACTORS, type Actor } from '../../../src/domain/actor';
import { api, ConflictError, ForbiddenError, NotFoundError, resetMockApi, ValidationError } from '../../../src/lib/api';

const landlord = DEMO_ACTORS.landlord;
const tenant = DEMO_ACTORS.tenant;
const priya: Actor = { role: 'tenant', userId: 'u-tenant-priya' };
const vikram: Actor = { role: 'landlord', userId: 'u-landlord-vikram' };
const imran: Actor = { role: 'tenant', userId: 'u-tenant-imran' };

beforeEach(() => resetMockApi());

describe('api: reads are scoped to the tenancy and the actor', () => {
  it('lists only the tenancies the actor belongs to', async () => {
    expect((await api.listTenancies(landlord)).map((t) => t.id)).toEqual(['t-1', 't-2', 't-5']);
    expect((await api.listTenancies(tenant)).map((t) => t.id)).toEqual(['t-1']);
    expect((await api.listTenancies(vikram)).map((t) => t.id)).toEqual(['t-3', 't-4']);
  });

  it('treats another party\'s tenancy as not found, not forbidden (no existence leak)', async () => {
    await expect(api.getTenancy(tenant, 't-2')).rejects.toBeInstanceOf(NotFoundError);
    await expect(api.getTenancy(vikram, 't-1')).rejects.toBeInstanceOf(NotFoundError);
    await expect(api.getTenancy(landlord, 'nope')).rejects.toBeInstanceOf(NotFoundError);
    await expect(api.getReport(priya, 't-1')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('does not let a user id borrow the other role', async () => {
    await expect(api.getTenancy({ role: 'landlord', userId: tenant.userId }, 't-1')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('scopes findings per tenancy', async () => {
    expect((await api.listFindings(landlord, 't-1')).map((f) => f.id)).toEqual(['f-1', 'f-2', 'f-3']);
    expect((await api.listFindings(landlord, 't-2')).map((f) => f.id)).toEqual(['f-5', 'f-6', 'f-7']);
    expect((await api.listFindings(vikram, 't-3')).map((f) => f.id)).toEqual(['f-4']);
    await expect(api.listFindings(landlord, 't-3')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('refuses findings and the price list to a tenant', async () => {
    await expect(api.listFindings(tenant, 't-1')).rejects.toBeInstanceOf(ForbiddenError);
    await expect(api.listPriceItems(tenant)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('keeps price lists per landlord', async () => {
    expect((await api.listPriceItems(landlord)).map((p) => p.id)).toEqual(['p-1', 'p-2', 'p-3', 'p-4', 'p-5', 'p-6']);
    expect((await api.listPriceItems(vikram)).map((p) => p.id)).toEqual(['p-9']);
  });

  it('report holds confirmed items only, with dispute as a field', async () => {
    const r = await api.getReport(tenant, 't-1');
    expect(r!.items.map((i) => i.id)).toEqual(['f-1', 'f-2']);
    expect(r!.items.every((i) => i.status === 'CONFIRMED')).toBe(true);
    expect(r!.items.map((i) => i.disputed)).toEqual([false, true]);
    expect(await api.getReport(landlord, 't-2')).toBeNull();
  });

  it('reveals the AI original only on disputed items', async () => {
    const [clean, disputed] = (await api.getReport(tenant, 't-1'))!.items;
    expect(clean!.aiOriginal).toBeNull();
    expect(disputed!.aiOriginal).toMatchObject({ verdict: 'DAMAGE' });
  });
});

describe('api: review commands (spec 6.5)', () => {
  it('forbids a tenant from every landlord command', async () => {
    await expect(api.confirmFinding(tenant, 'f-1')).rejects.toBeInstanceOf(ForbiddenError);
    await expect(api.rejectFinding(tenant, 'f-1')).rejects.toBeInstanceOf(ForbiddenError);
    await expect(api.setFindingPriceItem(tenant, 'f-1', 'p-1')).rejects.toBeInstanceOf(ForbiddenError);
    await expect(api.createInvite(tenant, 't-1')).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('hides another landlord\'s finding', async () => {
    await expect(api.confirmFinding(vikram, 'f-5')).rejects.toBeInstanceOf(NotFoundError);
    await expect(api.createInvite(vikram, 't-1')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('will not confirm without a price item', async () => {
    await expect(api.confirmFinding(landlord, 'f-7')).rejects.toBeInstanceOf(ValidationError);
  });

  it('takes the amount from the price item and only from the caller\'s own list', async () => {
    const f = await api.setFindingPriceItem(landlord, 'f-7', 'p-3');
    expect(f.amountCents).toBe(450000);
    await expect(api.setFindingPriceItem(landlord, 'f-7', 'p-9')).rejects.toBeInstanceOf(ValidationError);
    expect((await api.confirmFinding(landlord, 'f-7')).status).toBe('CONFIRMED');
    await expect(api.setFindingPriceItem(landlord, 'f-7', null)).rejects.toBeInstanceOf(ValidationError);
  });

  it('persists decisions: only confirmed findings reach the report once issued', async () => {
    await api.setFindingPriceItem(landlord, 'f-5', 'p-1');
    await api.confirmFinding(landlord, 'f-5');
    await api.rejectFinding(landlord, 'f-6');
    await api.rejectFinding(landlord, 'f-7');
    expect(await api.getReport(landlord, 't-2')).toBeNull();
    await api.issueReport(landlord, 't-2');
    expect((await api.getReport(landlord, 't-2'))!.items.map((i) => i.id)).toEqual(['f-5']);
  });

  it('freezes a disputed item', async () => {
    await expect(api.rejectFinding(landlord, 'f-2')).rejects.toBeInstanceOf(ConflictError);
    await expect(api.setFindingPriceItem(landlord, 'f-2', 'p-1')).rejects.toBeInstanceOf(ConflictError);
  });
});

describe('api: issueReport and the issued lock', () => {
  it('refuses to issue while a finding is pending, then issues once all are decided', async () => {
    await expect(api.issueReport(landlord, 't-2')).rejects.toBeInstanceOf(ValidationError);
    for (const id of ['f-5', 'f-6', 'f-7']) await api.rejectFinding(landlord, id);
    const t = await api.issueReport(landlord, 't-2');
    expect(t.status).toBe('REPORT_ISSUED');
    expect((await api.getReport(priya, 't-2'))!.items).toEqual([]);
    await expect(api.issueReport(landlord, 't-2')).rejects.toBeInstanceOf(ConflictError);
  });

  it('is landlord-of-the-tenancy only', async () => {
    await expect(api.issueReport(priya, 't-2')).rejects.toBeInstanceOf(ForbiddenError);
    await expect(api.issueReport(vikram, 't-2')).rejects.toBeInstanceOf(NotFoundError);
    await expect(api.issueReport(tenant, 't-2')).rejects.toBeInstanceOf(ForbiddenError);
    await expect(api.issueReport(landlord, 'nope')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('locks every review command and new inspections after issuing', async () => {
    await expect(api.rejectFinding(landlord, 'f-1')).rejects.toBeInstanceOf(ConflictError);
    await expect(api.setFindingPriceItem(landlord, 'f-1', 'p-3')).rejects.toBeInstanceOf(ConflictError);
    await expect(api.confirmFinding(landlord, 'f-3')).rejects.toBeInstanceOf(ConflictError);
    await expect(api.createInspection(landlord, 't-1', 'MOVE_OUT')).rejects.toBeInstanceOf(ConflictError);
  });
});

describe('api: disputeFinding', () => {
  it('lets the tenant dispute a confirmed item once', async () => {
    const item = await api.disputeFinding(tenant, 'f-1', '  Already there at move-in  ');
    expect(item).toMatchObject({ disputed: true, disputeReason: 'Already there at move-in' });
    expect(item.aiOriginal).not.toBeNull();
    await expect(api.disputeFinding(tenant, 'f-1', 'again')).rejects.toBeInstanceOf(ConflictError);
  });

  it('refuses the landlord, empty reasons, other tenants and unconfirmed items', async () => {
    await expect(api.disputeFinding(landlord, 'f-1', 'x')).rejects.toBeInstanceOf(ForbiddenError);
    await expect(api.disputeFinding(tenant, 'f-1', '   ')).rejects.toBeInstanceOf(ValidationError);
    await expect(api.disputeFinding(priya, 'f-1', 'x')).rejects.toBeInstanceOf(NotFoundError);
    await expect(api.disputeFinding(tenant, 'f-3', 'x')).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('api: inspections and invites', () => {
  it('runs create, upload, seal, and enforces the 60 frame cap', async () => {
    const insp = await api.createInspection(vikram, 't-4', 'MOVE_OUT');
    expect(insp.id).toBe('i-out4');
    const urls = await api.requestUploadUrls(vikram, insp.id, Array(50).fill(1));
    expect(urls).toHaveLength(50);
    await expect(api.requestUploadUrls(vikram, insp.id, Array(11).fill(1))).rejects.toBeInstanceOf(ValidationError);
    const sealed = await api.sealInspection(vikram, insp.id, { rooms: ['Kitchen'] });
    expect(sealed).toMatchObject({ frameCount: 50, rooms: ['Kitchen'] });
    expect(sealed.capturedAt).not.toBeNull();
    await expect(api.requestUploadUrls(vikram, insp.id, [1])).rejects.toBeInstanceOf(ConflictError);
    await expect(api.sealInspection(vikram, insp.id, { rooms: ['Kitchen'] })).rejects.toBeInstanceOf(ConflictError);
  });

  it('limits uploads and sealing to the recorder, and hides inspections from outsiders', async () => {
    const insp = await api.createInspection(vikram, 't-4', 'MOVE_OUT');
    await expect(api.requestUploadUrls(imran, insp.id, [1])).rejects.toBeInstanceOf(ForbiddenError);
    await expect(api.requestUploadUrls(tenant, insp.id, [1])).rejects.toBeInstanceOf(ForbiddenError);
    await expect(api.sealInspection(vikram, insp.id, { rooms: ['Kitchen'] })).rejects.toBeInstanceOf(ValidationError);
  });

  it('validates rooms and needs at least one frame when sealing', async () => {
    const insp = await api.createInspection(vikram, 't-4', 'MOVE_OUT');
    await api.requestUploadUrls(vikram, insp.id, [1, 1, 1]);
    const bad = [[], [''], ['  '], ['Kitchen', 'Kitchen'], Array.from({ length: 21 }, (_, n) => `Room ${n}`)];
    for (const rooms of bad) {
      await expect(api.sealInspection(vikram, insp.id, { rooms })).rejects.toBeInstanceOf(ValidationError);
    }
    const ok = await api.sealInspection(vikram, insp.id, { rooms: Array.from({ length: 20 }, (_, n) => `Room ${n}`) });
    expect(ok.rooms).toHaveLength(20);
  });

  it('creates invites for the landlord only', async () => {
    const r = await api.createInvite(landlord, 't-2');
    expect(r.url).toContain('t-2');
  });
});

describe('api: createTenancy', () => {
  const input = { address: 'Mantri Espana, Bellandur, Bengaluru 560103', unit: 'Flat 7C', tenantEmail: 'kavya@example.com', depositCents: 9000000 };

  it('lets a landlord create a tenancy that only they can see, in INR by default', async () => {
    const t = await api.createTenancy(landlord, input);
    expect(t).toMatchObject({ address: input.address, unit: 'Flat 7C', depositCents: 9000000, currency: 'INR', status: 'ACTIVE', tenantName: 'kavya@example.com' });
    expect(t.inspections.map((i) => [i.kind, i.capturedAt])).toEqual([['MOVE_IN', null], ['MOVE_OUT', null]]);
    expect((await api.listTenancies(landlord)).map((x) => x.id)).toContain(t.id);
    await expect(api.getTenancy(vikram, t.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(api.getTenancy(tenant, t.id)).rejects.toBeInstanceOf(NotFoundError);
    // The landlord can then record into the new tenancy.
    const insp = await api.createInspection(landlord, t.id, 'MOVE_IN');
    expect(insp.kind).toBe('MOVE_IN');
  });

  it('refuses tenants', async () => {
    await expect(api.createTenancy(tenant, input)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('validates address, email and deposit', async () => {
    for (const bad of [
      { ...input, address: '   ' },
      { ...input, tenantEmail: 'not-an-email' },
      { ...input, depositCents: 0 },
      { ...input, depositCents: -5 },
      { ...input, depositCents: 10.5 },
    ]) {
      await expect(api.createTenancy(landlord, bad)).rejects.toBeInstanceOf(ValidationError);
    }
    expect((await api.listTenancies(landlord)).map((t) => t.id)).toEqual(['t-1', 't-2', 't-5']);
  });
});

describe('api: money is stored per tenancy in minor units', () => {
  it('carries the currency on tenancies, price items and reports', async () => {
    expect((await api.getTenancy(landlord, 't-1')).currency).toBe('INR');
    expect((await api.listPriceItems(landlord)).every((p) => p.currency === 'INR')).toBe(true);
    const r = await api.getReport(tenant, 't-1');
    expect(r).toMatchObject({ currency: 'INR', depositCents: 15000000 });
  });
});
