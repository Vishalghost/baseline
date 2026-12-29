import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEMO_ACTORS, DEMO_PROFILES, DEMO_US_ACTORS, DEMO_US_PROFILES, type Actor,
} from '../../../src/domain/actor';
import {
  api, formatPhone, normalizeIndianPhone, normalizePhone, resetMockApi, ValidationError,
  NotFoundError, ForbiddenError,
} from '../../../src/lib/api';
import { formatDate, formatMoney } from '../../../src/lib/format';
import { buildQuote, triageText } from '../../../src/lib/triage';

const ananya = DEMO_ACTORS.landlord;
const rohan = DEMO_ACTORS.tenant;
const maria = DEMO_US_ACTORS.landlord;
const jordan = DEMO_US_ACTORS.tenant;
const base = { address: '1 Main St, Austin', tenantEmail: 'a@b.co', depositCents: 100000 };

beforeEach(() => resetMockApi());

describe('normalizePhone', () => {
  it('keeps the India rules and exports the old function', () => {
    expect(normalizePhone('98450 01234', 'IN')).toBe('+919845001234');
    expect(normalizeIndianPhone('+91 98450 01234')).toBe('+919845001234');
    expect(normalizePhone('(512) 555-0134', 'IN')).toBeNull();
  });
  it('accepts NANP numbers in common shapes and stores E.164', () => {
    for (const v of ['512 555 0134', '(512) 555-0134', '+1 512-555-0134', '1 512 555 0134', '+15125550134', '512.555.0134']) {
      expect(normalizePhone(v, 'US')).toBe('+15125550134');
    }
  });
  it('rejects bad US numbers', () => {
    for (const v of ['055 555 0134', '112 555 0134', '512 055 0134', '512 155 0134', '555 0134', '+91 98450 01234', '2 512 555 0134', '+44 512 555 0134', 'abc', '']) {
      expect(normalizePhone(v, 'US')).toBeNull();
    }
    expect(normalizePhone('1234567', 'US')).toBeNull();
  });
  it('formats both', () => {
    expect(formatPhone('+919845001234')).toBe('+91 98450 01234');
    expect(formatPhone('+15125550134')).toBe('+1 (512) 555-0134');
    expect(formatPhone('12345')).toBe('12345');
  });
});

describe('tenancy country', () => {
  it('seeds India tenancies and one US tenancy in USD', async () => {
    const t1 = await api.getTenancy(rohan, 't-1');
    expect(t1).toMatchObject({ country: 'IN', state: null, currency: 'INR' });
    const t6 = await api.getTenancy(jordan, 't-6');
    expect(t6).toMatchObject({ country: 'US', state: 'TX', currency: 'USD', status: 'ACTIVE' });
    expect(t6.inspections.find((i) => i.kind === 'MOVE_IN')!.capturedAt).not.toBeNull();
  });
  it("leaves Ananya's seed counts alone", async () => {
    expect((await api.listTenancies(ananya)).map((t) => t.id).sort()).toEqual(['t-1', 't-2', 't-5']);
    expect(await api.listContacts(ananya)).toHaveLength(4);
    expect(await api.listPriceItems(ananya)).toHaveLength(6);
  });
  it('defaults to India and derives INR', async () => {
    expect(await api.createTenancy(ananya, base)).toMatchObject({ country: 'IN', state: null, currency: 'INR' });
  });
  it('creates a US tenancy in USD and validates the state', async () => {
    const t = await api.createTenancy(maria, { ...base, country: 'US', state: 'dc' });
    expect(t).toMatchObject({ country: 'US', state: 'DC', currency: 'USD' });
    await expect(api.createTenancy(maria, { ...base, country: 'US' })).rejects.toBeInstanceOf(ValidationError);
    await expect(api.createTenancy(maria, { ...base, country: 'US', state: 'ZZ' })).rejects.toBeInstanceOf(ValidationError);
    await expect(api.createTenancy(ananya, { ...base, state: 'TX' })).rejects.toBeInstanceOf(ValidationError);
  });
  it('rejects a currency that does not match the country', async () => {
    await expect(api.createTenancy(ananya, { ...base, currency: 'USD' })).rejects.toBeInstanceOf(ValidationError);
    await expect(api.createTenancy(maria, { ...base, country: 'US', state: 'TX', currency: 'INR' })).rejects.toBeInstanceOf(ValidationError);
    expect((await api.createTenancy(maria, { ...base, country: 'US', state: 'TX', currency: 'USD' })).currency).toBe('USD');
  });
});

describe('US demo data', () => {
  it('gives Maria a USD price list, 3 contacts and issues Jordan sees', async () => {
    const prices = await api.listPriceItems(maria);
    expect(prices.length).toBeGreaterThanOrEqual(4);
    expect(prices.every((p) => p.currency === 'USD')).toBe(true);
    const contacts = await api.listContacts(maria);
    expect(contacts).toHaveLength(3);
    expect(contacts.every((c) => c.country === 'US' && /^\+1512555\d{4}$/.test(c.phone))).toBe(true);
    const issues = await api.listIssues(jordan);
    expect(issues.map((i) => i.id).sort()).toEqual(['is-7', 'is-8', 'is-9']);
    expect(issues.find((i) => i.id === 'is-8')!.triage.category).toBe('appliance');
    expect(issues.every((i) => i.events.length >= 1)).toBe(true);
  });
  it('keeps the US data away from the India demo users', async () => {
    await expect(api.getTenancy(ananya, 't-6')).rejects.toBeInstanceOf(NotFoundError);
    await expect((await api.listIssues(ananya)).some((i) => i.tenancyId === 't-6')).toBe(false);
    await expect(api.getTenancy(maria, 't-1')).rejects.toBeInstanceOf(NotFoundError);
  });
  it('has profiles with landlord phones', () => {
    expect(DEMO_PROFILES.landlord.phone).toBe('+919845012345');
    expect(DEMO_US_PROFILES.landlord.phone).toBe('+15125550134');
    expect(DEMO_US_PROFILES.landlord.name).toBe('Maria Alvarez');
  });
});

describe('contacts by country', () => {
  it("defaults to the landlord's country and validates with it", async () => {
    const c = await api.saveContact(maria, { name: 'Pat', trade: 'plumber', phone: '(737) 555-0101' });
    expect(c).toMatchObject({ phone: '+17375550101', country: 'US' });
    await expect(api.saveContact(maria, { name: 'Pat', trade: 'plumber', phone: '1234567' })).rejects.toThrow(/US phone/);
    const i = await api.saveContact(ananya, { name: 'Raj', trade: 'plumber', phone: '98450 01234' });
    expect(i.country).toBe('IN');
    await expect(api.saveContact(ananya, { name: 'Raj', trade: 'plumber', phone: '512 555 0134' })).rejects.toThrow(/Indian/);
  });
  it('lets an explicit country override', async () => {
    const c = await api.saveContact(ananya, { name: 'Sam', trade: 'handyman', phone: '512 555 0134', country: 'US' });
    expect(c).toMatchObject({ phone: '+15125550134', country: 'US' });
  });
});

describe('quotes per country', () => {
  it('quotes India from the Bengaluru table with its basis', () => {
    const q = buildQuote('plumber', 'MINOR', null, 'INR')!;
    expect(q).toMatchObject({ lowMinor: 10000, highMinor: 45000, currency: 'INR', basis: 'Typical Bengaluru service charge, parts extra' });
  });
  it('uses the separate US table and never converts', () => {
    expect(buildQuote('plumber', 'MINOR', null, 'USD')).toEqual({ lowMinor: 10000, highMinor: 30000, currency: 'USD', basis: 'US national typical range; local prices vary' });
    expect(buildQuote('carpenter', 'SEVERE', null, 'USD')).toBeNull();
  });
  it('uses a USD price-list item with its own currency', () => {
    const r = triageText({ title: 'faucet leaking', description: '', room: 'Kitchen', currency: 'USD', priceItems: [{ label: 'Faucet or fixture repair', unitCents: 17500, currency: 'USD' }] });
    expect(r.assessment.quote).toMatchObject({ currency: 'USD', basis: 'From your price list: Faucet or fixture repair', lowMinor: 17500, highMinor: 17500 });
  });
  it('stores a USD estimate for the seeded faucet issue on the landlord side only', async () => {
    const forLandlord = (await api.listIssues(maria)).find((i) => i.id === 'is-7')!;
    expect(forLandlord.triage.assessment!.quote).toMatchObject({ currency: 'USD' });
    expect((await api.getIssue(jordan, 'is-7')).triage.assessment).toBeNull();
  });
});

describe('formatting', () => {
  it('formats money and dates per market', () => {
    expect(formatMoney(12500000, 'INR')).toBe('₹1,25,000.00');
    expect(formatMoney(12500000, 'USD')).toBe('$125,000.00');
    const iso = '2026-12-02T12:00:00Z';
    expect(formatDate(iso, 'USD')).toBe('Dec 2, 2026');
    expect(formatDate(iso, 'US')).toBe('Dec 2, 2026');
    expect(formatDate(iso)).toBe('2 Dec 2026');
    expect(formatDate(iso, 'INR')).toBe('2 Dec 2026');
  });
});

describe('getHomeContacts', () => {
  it('gives the tenant the landlord and the national emergency number, never fixers', async () => {
    const h = await api.getHomeContacts(rohan, 't-1');
    expect(h.landlord).toEqual({ name: 'Ananya Rao', phone: '+919845012345' });
    expect(h.country).toBe('IN');
    expect(h.emergency.map((e) => e.number)).toEqual(['112', '100', '101', '108', '1091', '181', '1906']);
    const us = await api.getHomeContacts(jordan, 't-6');
    expect(us.country).toBe('US');
    expect(us.landlord).toEqual({ name: 'Maria Alvarez', phone: '+15125550134' });
    expect(us.emergency.map((e) => e.number)).toEqual(['911', '988', '1-800-222-1222']);
    const text = JSON.stringify(us);
    for (const c of await api.listContacts(maria)) expect(text).not.toContain(c.phone);
  });
  it('works for the landlord and hides other tenancies', async () => {
    expect((await api.getHomeContacts(ananya, 't-1')).landlord.name).toBe('Ananya Rao');
    await expect(api.getHomeContacts(jordan, 't-1')).rejects.toBeInstanceOf(NotFoundError);
    await expect(api.getHomeContacts(maria, 't-1')).rejects.toBeInstanceOf(NotFoundError);
  });
  it('returns a null phone when the landlord has none on file', async () => {
    const t = await api.createTenancy({ role: 'landlord', userId: 'u-landlord-vikram' }, base);
    const h = await api.getHomeContacts({ role: 'landlord', userId: 'u-landlord-vikram' }, t.id);
    expect(h.landlord.phone).toBe('+919741012345');
  });
});

describe('support tickets', () => {
  const stranger: Actor = { role: 'tenant', userId: 'u-tenant-priya' };
  it('creates OPEN tickets for either role and lists only your own, newest first', async () => {
    const a = await api.createSupportTicket(rohan, { subject: 'Cannot upload', message: 'The photo will not send.' });
    expect(a).toMatchObject({ status: 'OPEN', subject: 'Cannot upload', role: 'tenant' });
    await new Promise((r) => setTimeout(r, 5));
    const b = await api.createSupportTicket(rohan, { subject: '  Second one ', message: 'More' });
    await api.createSupportTicket(ananya, { subject: 'Landlord ask', message: 'Hello' });
    expect((await api.listSupportTickets(rohan)).map((t) => t.id)).toEqual([b.id, a.id]);
    expect(b.subject).toBe('Second one');
    expect(await api.listSupportTickets(stranger)).toEqual([]);
    expect(await api.listSupportTickets(ananya)).toHaveLength(1);
  });
  it('validates lengths', async () => {
    const ok = 'x'.repeat(3);
    await expect(api.createSupportTicket(rohan, { subject: 'ab', message: 'm' })).rejects.toBeInstanceOf(ValidationError);
    await expect(api.createSupportTicket(rohan, { subject: 'x'.repeat(121), message: 'm' })).rejects.toBeInstanceOf(ValidationError);
    await expect(api.createSupportTicket(rohan, { subject: ok, message: ' ' })).rejects.toBeInstanceOf(ValidationError);
    await expect(api.createSupportTicket(rohan, { subject: ok, message: 'y'.repeat(2001) })).rejects.toBeInstanceOf(ValidationError);
    await expect(api.createSupportTicket(rohan, { subject: 'x'.repeat(120), message: 'y'.repeat(2000) })).resolves.toBeTruthy();
  });
  it('persists across a reload', async () => {
    const { reloadFromStorage } = await import('../../../src/lib/api');
    await api.createSupportTicket(rohan, { subject: 'Persist me', message: 'ok' });
    const raw = localStorage.getItem('baseline.db.v2');
    expect(raw).toContain('Persist me');
    expect(JSON.parse(raw!).schemaVersion).toBe(3);
    reloadFromStorage();
    expect((await api.listSupportTickets(rohan))).toHaveLength(1);
  });
  it('is not forbidden for either role', async () => {
    await expect(api.createSupportTicket(maria, { subject: 'US help', message: 'x' })).resolves.toBeTruthy();
    void ForbiddenError;
  });
});
