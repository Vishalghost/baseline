import { beforeEach, describe, expect, it } from 'vitest';
import { DEMO_ACTORS, type Actor } from '../../../src/domain/actor';
import {
  api,
  ConflictError,
  ForbiddenError,
  formatPhone,
  normalizeIndianPhone,
  NotFoundError,
  resetMockApi,
  ValidationError,
} from '../../../src/lib/api';
import { triageText } from '../../../src/lib/triage';

const landlord = DEMO_ACTORS.landlord;
const rohan = DEMO_ACTORS.tenant;
const priya: Actor = { role: 'tenant', userId: 'u-tenant-priya' };
const vikram: Actor = { role: 'landlord', userId: 'u-landlord-vikram' };
const input = { room: 'Kitchen', title: 'Tap is leaking', description: 'Dripping all night', photo: null };

beforeEach(() => resetMockApi());

describe('seed', () => {
  it('has the demo issues on t-1, triaged by the rules engine', async () => {
    const issues = await api.listIssues(rohan);
    expect(issues.map((i) => i.id).sort()).toEqual(['is-1', 'is-2', 'is-3']);
    const byId = Object.fromEntries(issues.map((i) => [i.id, i]));
    expect(byId['is-1']!.triage).toMatchObject({ category: 'electrical', urgency: 'EMERGENCY', trade: 'electrician', source: 'rules' });
    expect(byId['is-2']!.triage).toMatchObject({ category: 'plumbing', urgency: 'SOON', trade: 'plumber' });
    expect(byId['is-3']!.status).toBe('RESOLVED');
  });

  it('gives Ananya plumber, electrician, carpenter and pest control contacts with valid numbers', async () => {
    const contacts = await api.listContacts(landlord);
    expect(contacts.map((c) => c.trade).sort()).toEqual(['carpenter', 'electrician', 'pest control', 'plumber']);
    for (const c of contacts) expect(normalizeIndianPhone(c.phone)).toBe(c.phone);
  });
});

describe('createIssue', () => {
  it('stores a triaged, unread, NEW issue for the tenant', async () => {
    const issue = await api.createIssue(rohan, 't-1', input);
    expect(issue).toMatchObject({ tenancyId: 't-1', status: 'NEW', reporterId: rohan.userId, readByLandlord: false, photo: null });
    expect(issue.triage).toMatchObject({ category: 'plumbing', urgency: 'SOON', source: 'rules' });
    expect(await api.unreadIssueCount(landlord)).toBe(3);
  });

  it('is for the tenant of the tenancy only', async () => {
    await expect(api.createIssue(landlord, 't-1', input)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(api.createIssue(priya, 't-1', input)).rejects.toBeInstanceOf(NotFoundError);
    await expect(api.createIssue(rohan, 't-nope', input)).rejects.toBeInstanceOf(NotFoundError);
  });

  it('checks the role before the id, so a landlord learns nothing about ids', async () => {
    const a = await api.createIssue(landlord, 't-1', input).catch((e: unknown) => e);
    const b = await api.createIssue(landlord, 't-nope', input).catch((e: unknown) => e);
    expect(a).toBeInstanceOf(ForbiddenError);
    expect(b).toBeInstanceOf(ForbiddenError);
  });

  it('validates the title, description, room and photo', async () => {
    const bad = (patch: object) => api.createIssue(rohan, 't-1', { ...input, ...patch });
    await expect(bad({ title: '   ' })).rejects.toBeInstanceOf(ValidationError);
    await expect(bad({ title: 'x'.repeat(121) })).rejects.toBeInstanceOf(ValidationError);
    await expect(bad({ title: 'x'.repeat(120) })).resolves.toBeDefined();
    await expect(bad({ description: 'y'.repeat(2001) })).rejects.toBeInstanceOf(ValidationError);
    await expect(bad({ description: 'y'.repeat(2000) })).resolves.toBeDefined();
    await expect(bad({ room: '' })).rejects.toBeInstanceOf(ValidationError);
    await expect(bad({ photo: 'http://evil.example/x.jpg' })).rejects.toBeInstanceOf(ValidationError);
    await expect(bad({ photo: 'data:text/html;base64,AAAA' })).rejects.toBeInstanceOf(ValidationError);
    await expect(bad({ photo: 'data:image/jpeg;base64,AAAA' })).resolves.toMatchObject({ photo: 'data:image/jpeg;base64,AAAA' });
  });

  it('rejects nothing on the store when validation fails', async () => {
    await api.createIssue(rohan, 't-1', { ...input, title: '' }).catch(() => undefined);
    expect(await api.listIssues(rohan)).toHaveLength(3);
  });
});

describe('who can see which issue', () => {
  it('lists every issue on the landlord\'s tenancies and none of another landlord\'s', async () => {
    const ids = (await api.listIssues(landlord)).map((i) => i.id).sort();
    expect(ids).toEqual(['is-1', 'is-2', 'is-3', 'is-4', 'is-6']);
    expect((await api.listIssues(vikram)).map((i) => i.id)).toEqual(['is-5']);
  });

  it('lists a tenant only their own issues', async () => {
    expect((await api.listIssues(priya)).map((i) => i.id)).toEqual(['is-4']);
    expect((await api.listIssues(rohan)).every((i) => i.reporterId === rohan.userId)).toBe(true);
  });

  it('answers NotFound alike for another tenant\'s issue and an id that does not exist', async () => {
    const real = await api.getIssue(priya, 'is-1').catch((e: unknown) => e);
    const fake = await api.getIssue(priya, 'is-999').catch((e: unknown) => e);
    expect(real).toBeInstanceOf(NotFoundError);
    expect(fake).toBeInstanceOf(NotFoundError);
    expect((real as Error).message).toBe((fake as Error).message);
    await expect(api.getIssue(vikram, 'is-1')).rejects.toBeInstanceOf(NotFoundError);
    await expect(api.getIssue(landlord, 'is-5')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('lets the landlord and the reporter read it', async () => {
    expect((await api.getIssue(landlord, 'is-1')).id).toBe('is-1');
    expect((await api.getIssue(rohan, 'is-1')).id).toBe('is-1');
  });

  it('narrows by tenancy, and refuses a tenancy that is not yours', async () => {
    expect((await api.listIssues(landlord, 't-2')).map((i) => i.id)).toEqual(['is-4']);
    await expect(api.listIssues(rohan, 't-2')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('keeps the landlord\'s assessment (cause, fix, estimate) away from tenants', async () => {
    const forLandlord = await api.getIssue(landlord, 'is-2');
    expect(forLandlord.triage.assessment?.quote?.lowMinor).toBeGreaterThan(0);
    const forTenant = await api.getIssue(rohan, 'is-2');
    expect(forTenant.triage.assessment).toBeNull();
    expect(JSON.stringify(await api.listIssues(rohan))).not.toMatch(/quote|likelyCause|Bengaluru/);
    const created = await api.createIssue(rohan, 't-1', input);
    expect(created.triage.assessment).toBeNull();
    expect((await api.getIssue(landlord, created.id)).triage.assessment).not.toBeNull();
  });

  it('bases the estimate on the landlord\'s price list when an item fits', async () => {
    const i = await api.getIssue(landlord, 'is-1');
    expect(i.triage.assessment?.quote?.basis).toBe('From your price list: Switchboard repair');
    const plumbing = await api.getIssue(landlord, 'is-2');
    expect(plumbing.triage.assessment?.quote?.basis).toBe('Typical Bengaluru service charge, parts extra');
    // The stored seed is exactly what the engine says for the same text and price list.
    const again = triageText({ title: i.title, description: i.description, room: i.room, priceItems: [{ label: 'Switchboard repair', unitCents: 80000 }] });
    expect(i.triage.assessment).toEqual(again.assessment);
  });
});

describe('updateIssueStatus', () => {
  it('moves forward one step at a time or by skipping ahead', async () => {
    expect((await api.updateIssueStatus(landlord, 'is-1', 'ACKNOWLEDGED')).status).toBe('ACKNOWLEDGED');
    expect((await api.updateIssueStatus(landlord, 'is-1', 'FIXER_CALLED')).status).toBe('FIXER_CALLED');
    expect((await api.updateIssueStatus(landlord, 'is-1', 'RESOLVED')).status).toBe('RESOLVED');
    expect((await api.updateIssueStatus(landlord, 'is-2', 'RESOLVED')).status).toBe('RESOLVED');
  });

  it('refuses to go back or to repeat a status', async () => {
    await api.updateIssueStatus(landlord, 'is-1', 'FIXER_CALLED');
    await expect(api.updateIssueStatus(landlord, 'is-1', 'ACKNOWLEDGED')).rejects.toBeInstanceOf(ConflictError);
    await expect(api.updateIssueStatus(landlord, 'is-1', 'FIXER_CALLED')).rejects.toBeInstanceOf(ConflictError);
    await expect(api.updateIssueStatus(landlord, 'is-1', 'NEW')).rejects.toBeInstanceOf(ConflictError);
    await expect(api.updateIssueStatus(landlord, 'is-3', 'NEW')).rejects.toBeInstanceOf(ConflictError);
    await expect(api.updateIssueStatus(landlord, 'is-3', 'RESOLVED')).rejects.toBeInstanceOf(ConflictError);
    expect((await api.getIssue(landlord, 'is-1')).status).toBe('FIXER_CALLED');
  });

  it('is Forbidden for a tenant with the same error for real and fake ids', async () => {
    const real = await api.updateIssueStatus(rohan, 'is-1', 'RESOLVED').catch((e: unknown) => e);
    const fake = await api.updateIssueStatus(rohan, 'is-999', 'RESOLVED').catch((e: unknown) => e);
    expect(real).toBeInstanceOf(ForbiddenError);
    expect(fake).toBeInstanceOf(ForbiddenError);
    expect((real as Error).message).toBe((fake as Error).message);
    expect((await api.getIssue(landlord, 'is-1')).status).toBe('NEW');
  });

  it('answers NotFound for another landlord\'s issue and for an unknown id', async () => {
    await expect(api.updateIssueStatus(vikram, 'is-1', 'ACKNOWLEDGED')).rejects.toBeInstanceOf(NotFoundError);
    await expect(api.updateIssueStatus(landlord, 'is-999', 'ACKNOWLEDGED')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('rejects an unknown status', async () => {
    await expect(api.updateIssueStatus(landlord, 'is-1', 'DONE' as never)).rejects.toBeInstanceOf(ValidationError);
  });
});

describe('unread', () => {
  it('counts unread issues for the landlord and clears them when read', async () => {
    expect(await api.unreadIssueCount(landlord)).toBe(2);
    expect((await api.markIssueRead(landlord, 'is-1')).readByLandlord).toBe(true);
    await api.markIssueRead(landlord, 'is-1');
    expect(await api.unreadIssueCount(landlord)).toBe(1);
    expect(await api.unreadIssueCount(vikram)).toBe(1);
  });

  it('does not leak other people\'s ids', async () => {
    // Both roles may mark read now, but only for issues they can see.
    await expect(api.markIssueRead(vikram, 'is-1')).rejects.toBeInstanceOf(NotFoundError);
    await expect(api.markIssueRead(rohan, 'is-4')).rejects.toBeInstanceOf(NotFoundError);
    await expect(api.markIssueRead(rohan, 'is-999')).rejects.toBeInstanceOf(NotFoundError);
    expect(await api.unreadIssueCount(rohan)).toBe(0);
  });

  it('counts acting on an issue as seeing it', async () => {
    await api.updateIssueStatus(landlord, 'is-2', 'ACKNOWLEDGED');
    expect((await api.getIssue(landlord, 'is-2')).readByLandlord).toBe(true);
  });
});

describe('contacts', () => {
  const contact = { name: 'Gopal Reddy', trade: 'plumber' as const, phone: '98860 01234' };

  it('are landlord only', async () => {
    await expect(api.listContacts(rohan)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(api.saveContact(rohan, contact)).rejects.toBeInstanceOf(ForbiddenError);
    const real = await api.deleteContact(rohan, 'c-1').catch((e: unknown) => e);
    const fake = await api.deleteContact(rohan, 'c-999').catch((e: unknown) => e);
    expect(real).toBeInstanceOf(ForbiddenError);
    expect(fake).toBeInstanceOf(ForbiddenError);
    expect(await api.listContacts(landlord)).toHaveLength(4);
  });

  it('adds, edits and deletes, storing the number in one form', async () => {
    const added = await api.saveContact(landlord, contact);
    expect(added.phone).toBe('+919886001234');
    const edited = await api.saveContact(landlord, { ...contact, id: added.id, name: 'Gopal R', phone: '+91 98860 05678' });
    expect(edited).toMatchObject({ id: added.id, name: 'Gopal R', phone: '+919886005678' });
    expect((await api.listContacts(landlord)).filter((c) => c.id === added.id)).toHaveLength(1);
    await api.deleteContact(landlord, added.id);
    expect((await api.listContacts(landlord)).some((c) => c.id === added.id)).toBe(false);
  });

  it('never touches another landlord\'s contacts', async () => {
    await expect(api.deleteContact(landlord, 'c-5')).rejects.toBeInstanceOf(NotFoundError);
    await expect(api.saveContact(landlord, { ...contact, id: 'c-5' })).rejects.toBeInstanceOf(NotFoundError);
    expect((await api.listContacts(vikram)).map((c) => c.id)).toEqual(['c-5']);
    await expect(api.deleteContact(landlord, 'c-999')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('validates name, trade and phone', async () => {
    await expect(api.saveContact(landlord, { ...contact, name: ' ' })).rejects.toBeInstanceOf(ValidationError);
    await expect(api.saveContact(landlord, { ...contact, trade: 'wizard' as never })).rejects.toBeInstanceOf(ValidationError);
    await expect(api.saveContact(landlord, { ...contact, phone: '12345' })).rejects.toBeInstanceOf(ValidationError);
  });
});

describe('Indian phone numbers', () => {
  it.each([
    ['98450 01234', '+919845001234'],
    ['9845001234', '+919845001234'],
    ['+91 98450 01234', '+919845001234'],
    ['+91-98450-01234', '+919845001234'],
    ['919845001234', '+919845001234'],
    ['09845001234', '+919845001234'],
    ['6000000000', '+916000000000'],
    ['7012345678', '+917012345678'],
    ['080 2345 6789', '+918023456789'],
    ['011-2345-6789', '+911123456789'],
    ['022 2345 6789', '+912223456789'],
    ['(044) 23456789', '+914423456789'],
    ['0484 2345678', '+914842345678'],
    ['+91 11 2345 6789', '+911123456789'],
  ])('accepts %s', (input, stored) => expect(normalizeIndianPhone(input)).toBe(stored));

  it.each([
    '', 'abc', '12345', '5845001234', '2345 6789', '98450 0123', '98450 012345', '+1 415 555 0100',
    '+44 7911 123456', '0000000000', '1234567890', '98450-01234-5', '98450 01234 ext 5', '+91',
  ])('rejects %j', (input) => expect(normalizeIndianPhone(input)).toBeNull());

  it('formats a stored number for display', () => {
    expect(formatPhone('+919845001234')).toBe('+91 98450 01234');
    expect(formatPhone('odd')).toBe('odd');
  });
});
