import { beforeEach, describe, expect, it } from 'vitest';
import type { Actor } from '../../../src/domain/actor';
import { DEMO_ACTORS } from '../../../src/domain/actor';
import { api, ForbiddenError, NotFoundError, resetMockApi } from '../../../src/lib/api';
import { triageText } from '../../../src/lib/triage';

const tenant = DEMO_ACTORS.tenant;
const landlord = DEMO_ACTORS.landlord;
const vikram: Actor = { role: 'landlord', userId: 'u-landlord-vikram' };

beforeEach(() => resetMockApi());

const errorOf = async (p: Promise<unknown>) => p.then(() => null, (e: unknown) => e);

describe('review4: role is checked before ids are looked up (same error for real and fake ids)', () => {
  const landlordOnly: [string, (a: Actor, id: string) => Promise<unknown>, string][] = [
    ['listFindings', (a, id) => api.listFindings(a, id), 't-1'],
    ['createInvite', (a, id) => api.createInvite(a, id), 't-1'],
    ['issueReport', (a, id) => api.issueReport(a, id), 't-1'],
    ['createInspection', (a, id) => api.createInspection(a, id, 'MOVE_OUT'), 't-1'],
    ['requestUploadUrls', (a, id) => api.requestUploadUrls(a, id, [1]), 'i-out5'],
    ['sealInspection', (a, id) => api.sealInspection(a, id, { rooms: ['Kitchen'] }), 'i-out5'],
  ];
  it.each(landlordOnly)('BUG: tenant calling %s gets ForbiddenError for a real id and for a fake id', async (_n, call, realId) => {
    const real = await errorOf(call(tenant, realId));
    const fake = await errorOf(call(tenant, 'nope-123'));
    expect(real).toBeInstanceOf(ForbiddenError);
    expect(fake).toBeInstanceOf(ForbiddenError);
  });
});

describe('review4: quote', () => {
  it('a cheap price-list item quotes exactly its own price (no Rs 0 collapse, no invented spread)', () => {
    const r = triageText({ title: 'tap leaking', description: '', room: 'Kitchen', priceItems: [{ label: 'Tap washer', unitCents: 2000 }] });
    expect(r.assessment.quote!.basis).toBe('From your price list: Tap washer');
    expect(r.assessment.quote!.lowMinor).toBe(2000);
    expect(r.assessment.quote!.highMinor).toBe(2000);
  });

  it('BUG: a price-list item of the same category but unrelated to the problem is used as the quote basis', () => {
    // "Switchboard repair" shares no word with a flickering tube light; only the category matches.
    const r = triageText({
      title: 'tube light flickering', description: '', room: 'Hall',
      priceItems: [{ label: 'Switchboard repair', unitCents: 80000 }],
    });
    expect(r.assessment.quote!.basis).toBe('Typical Bengaluru service charge, parts extra');
  });
});

describe('review4: isolation checks that held', () => {
  it('Ananya never sees Vikram issues, count or contacts; foreign ids are NotFound', async () => {
    const mine = await api.listIssues(landlord);
    expect(mine.map((i) => i.id)).not.toContain('is-5');
    expect(await api.unreadIssueCount(landlord)).toBe(mine.filter((i) => !i.readByLandlord).length);
    expect(await errorOf(api.getIssue(landlord, 'is-5'))).toBeInstanceOf(NotFoundError);
    expect(await errorOf(api.markIssueRead(landlord, 'is-5'))).toBeInstanceOf(NotFoundError);
    expect(await errorOf(api.updateIssueStatus(landlord, 'is-5', 'ACKNOWLEDGED'))).toBeInstanceOf(NotFoundError);
    expect(await errorOf(api.listIssues(landlord, 't-3'))).toBeInstanceOf(NotFoundError);
    const v = await api.listContacts(vikram);
    expect(v.map((c) => c.id)).toEqual(['c-5']);
    expect(await errorOf(api.deleteContact(landlord, 'c-5'))).toBeInstanceOf(NotFoundError);
  });

  it('tenant payloads carry no assessment and no quote', async () => {
    const list = await api.listIssues(tenant);
    expect(list.length).toBeGreaterThan(0);
    for (const i of list) expect(i.triage.assessment).toBeNull();
    expect(JSON.stringify(list)).not.toMatch(/lowMinor|recommendedFix/);
  });
});
