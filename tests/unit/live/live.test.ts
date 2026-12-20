import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Actor } from '../../../src/domain/actor';
import {
  ConflictError, NotFoundError, ValidationError, api, reloadFromStorage, resetDemoData, resetMockApi, storageStatus, subscribe,
} from '../../../src/lib/api';

const KEY = 'baseline.db.v2';
const landlord: Actor = { role: 'landlord', userId: 'u-landlord-ananya' };
const vikram: Actor = { role: 'landlord', userId: 'u-landlord-vikram' };
const rohan: Actor = { role: 'tenant', userId: 'u-tenant-rohan' };
const priya: Actor = { role: 'tenant', userId: 'u-tenant-priya' };
const kavya: Actor = { role: 'tenant', userId: 'u-tenant-kavya' };

beforeEach(() => {
  vi.restoreAllMocks();
  resetMockApi();
});

const stored = () => JSON.parse(localStorage.getItem(KEY)!) as { schemaVersion: number; db: { issues: { id: string; photo: string | null; createdAt: string }[]; nextId: number } };
const PHOTO = 'data:image/jpeg;base64,' + 'A'.repeat(200);

describe('persistence', () => {
  it('writes the db under a versioned key', () => {
    expect(stored().schemaVersion).toBe(3);
  });

  it('keeps a mutation across a fresh module load', async () => {
    const issue = await api.createIssue(rohan, 't-1', { room: 'Kitchen', title: 'Fan is noisy', description: 'Rattles', photo: null });
    await api.saveContact(landlord, { name: 'New Person', trade: 'plumber', phone: '9845012345' });
    vi.resetModules();
    const fresh = await import('../../../src/lib/api');
    expect((await fresh.api.getIssue(rohan, issue.id)).title).toBe('Fan is noisy');
    expect((await fresh.api.listContacts(landlord)).map((c) => c.name)).toContain('New Person');
    // Counters persisted too: a new id does not collide.
    const next = await fresh.api.createIssue(rohan, 't-1', { room: 'Kitchen', title: 'Another', description: '', photo: null });
    expect(next.id).not.toBe(issue.id);
  });

  it('persists counters used by createInvite', async () => {
    const before = stored().db.nextId;
    await api.createInvite(landlord, 't-1');
    expect(stored().db.nextId).toBe(before + 1);
  });

  it('reseeds on corrupt JSON and on an old version', async () => {
    localStorage.setItem(KEY, '{not json');
    vi.resetModules();
    let fresh = await import('../../../src/lib/api');
    expect((await fresh.api.listIssues(landlord)).length).toBe(5);
    localStorage.setItem(KEY, JSON.stringify({ schemaVersion: 1, db: {} }));
    vi.resetModules();
    fresh = await import('../../../src/lib/api');
    expect((await fresh.api.listIssues(landlord)).length).toBe(5);
    localStorage.setItem(KEY, JSON.stringify({ schemaVersion: 2, db: { issues: 'x' } }));
    vi.resetModules();
    fresh = await import('../../../src/lib/api');
    expect((await fresh.api.listIssues(landlord)).length).toBe(5);
  });

  it('keeps working in memory when storage throws', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied');
    });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });
    await api.markIssueRead(landlord, 'is-1');
    expect(storageStatus()).toBe('memory-only');
    expect((await api.getIssue(landlord, 'is-1')).readByLandlord).toBe(true);
    vi.resetModules();
    const fresh = await import('../../../src/lib/api');
    expect(fresh.storageStatus()).toBe('memory-only');
    expect((await fresh.api.listIssues(landlord)).length).toBe(5);
  });

  it('on quota, retries without photos on all but the 5 newest photo issues', async () => {
    for (let n = 0; n < 7; n++) {
      await api.createIssue(rohan, 't-1', { room: 'Kitchen', title: `Photo ${n}`, description: '', photo: PHOTO });
      await new Promise((r) => setTimeout(r, 2));
    }
    expect(storageStatus()).toBe('saved');
    const real = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, k: string, v: string) {
      if ((v.match(/data:image/g) ?? []).length > 5) throw new DOMException('full', 'QuotaExceededError');
      return real.call(this, k, v);
    });
    await api.addIssueMessage(landlord, 'is-1', 'hello');
    expect(storageStatus()).toBe('saved');
    const withPhoto = stored().db.issues.filter((i) => i.photo !== null);
    expect(withPhoto).toHaveLength(5);
    const newest = [...stored().db.issues].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 5).map((i) => i.id);
    expect(withPhoto.map((i) => i.id).sort()).toEqual(newest.sort());
  });

  it('goes memory-only when even the stripped write fails, and keeps working', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    await api.markIssueRead(landlord, 'is-1');
    expect(storageStatus()).toBe('memory-only');
    expect((await api.getIssue(landlord, 'is-1')).readByLandlord).toBe(true);
  });

  it('resetDemoData reseeds, overwrites storage and notifies', async () => {
    await api.markIssueRead(landlord, 'is-1');
    const cb = vi.fn();
    const off = subscribe(cb);
    resetDemoData();
    off();
    expect(cb).toHaveBeenCalledTimes(1);
    expect((await api.getIssue(landlord, 'is-1')).readByLandlord).toBe(false);
    expect(stored().db.issues.find((i) => i.id === 'is-1')).toBeTruthy();
  });
});

describe('live sync', () => {
  it('another tab storage event reloads data and notifies subscribers', async () => {
    const cb = vi.fn();
    const off = subscribe(cb);
    // Simulate the other tab: change storage directly, then deliver the event.
    const snap = stored();
    const issue = snap.db.issues.find((i) => i.id === 'is-1') as unknown as { readByLandlord: boolean };
    issue.readByLandlord = true;
    const newValue = JSON.stringify(snap);
    localStorage.setItem(KEY, newValue);
    window.dispatchEvent(new StorageEvent('storage', { key: KEY, newValue }));
    expect(cb).toHaveBeenCalledTimes(1);
    expect((await api.getIssue(landlord, 'is-1')).readByLandlord).toBe(true);
    off();
  });

  it('ignores storage events for other keys and does not loop on its own writes', async () => {
    const cb = vi.fn();
    const off = subscribe(cb);
    window.dispatchEvent(new StorageEvent('storage', { key: 'something-else', newValue: 'x' }));
    expect(cb).not.toHaveBeenCalled();
    await api.markIssueRead(landlord, 'is-1');
    expect(cb).toHaveBeenCalledTimes(1);
    // An echo of what this tab already wrote changes nothing.
    window.dispatchEvent(new StorageEvent('storage', { key: KEY, newValue: localStorage.getItem(KEY) }));
    expect(cb).toHaveBeenCalledTimes(1);
    off();
  });

  it('reloadFromStorage picks up storage replaced underneath it', async () => {
    localStorage.removeItem(KEY);
    reloadFromStorage();
    expect((await api.getIssue(landlord, 'is-1')).readByLandlord).toBe(false);
  });
});

describe('timeline and messages', () => {
  it('createIssue adds a REPORTED event, read by tenant, unread by landlord', async () => {
    const i = await api.createIssue(rohan, 't-1', { room: 'Kitchen', title: 'Tap drips', description: '', photo: null });
    expect(i.readByTenant).toBe(true);
    expect(i.readByLandlord).toBe(false);
    expect(i.events).toHaveLength(1);
    expect(i.events[0]).toMatchObject({ kind: 'REPORTED', by: 'tenant', byName: 'Rohan Mehta' });
  });

  it('records status events with note and fixer name and trade, never the phone', async () => {
    const i = await api.updateIssueStatus(landlord, 'is-2', 'FIXER_CALLED', { contactId: 'c-1', note: '  Coming at 5 pm  ' });
    const e = i.events.at(-1)!;
    expect(e).toMatchObject({ kind: 'STATUS', status: 'FIXER_CALLED', note: 'Coming at 5 pm', by: 'landlord', byName: 'Ananya Rao', fixer: { name: 'Suresh Kulkarni', trade: 'plumber' } });
    expect(i.readByLandlord).toBe(true);
    expect(i.readByTenant).toBe(false);
    const mine = await api.getIssue(rohan, 'is-2');
    const json = JSON.stringify(mine);
    expect(json).not.toContain('+91');
    expect(json).not.toContain('9845001234');
    expect(json.toLowerCase()).not.toContain('quote');
    expect(mine.triage.assessment).toBeNull();
    expect(JSON.stringify(stored().db.issues.find((x) => x.id === 'is-2')).includes('+91')).toBe(false);
  });

  it('validates contactId and note', async () => {
    await expect(api.updateIssueStatus(landlord, 'is-2', 'FIXER_CALLED', { contactId: 'c-5' })).rejects.toBeInstanceOf(NotFoundError);
    await expect(api.updateIssueStatus(landlord, 'is-2', 'FIXER_CALLED', { contactId: 'nope' })).rejects.toBeInstanceOf(NotFoundError);
    await expect(api.updateIssueStatus(landlord, 'is-2', 'ACKNOWLEDGED', { contactId: 'c-1' })).rejects.toBeInstanceOf(ValidationError);
    await expect(api.updateIssueStatus(landlord, 'is-2', 'ACKNOWLEDGED', { note: 'x'.repeat(501) })).rejects.toBeInstanceOf(ValidationError);
    expect((await api.getIssue(landlord, 'is-2')).status).toBe('NEW');
    const ok = await api.updateIssueStatus(landlord, 'is-2', 'ACKNOWLEDGED', { note: '   ' });
    expect(ok.events.at(-1)).toMatchObject({ note: null, fixer: null });
  });

  it('still only moves forward', async () => {
    await api.updateIssueStatus(landlord, 'is-2', 'FIXER_CALLED');
    await expect(api.updateIssueStatus(landlord, 'is-2', 'ACKNOWLEDGED')).rejects.toBeInstanceOf(ConflictError);
    await expect(api.updateIssueStatus(landlord, 'is-2', 'FIXER_CALLED')).rejects.toBeInstanceOf(ConflictError);
    expect((await api.getIssue(landlord, 'is-2')).events.filter((e) => e.kind === 'STATUS').length).toBe(1);
  });

  it('messages: both sides can send, unread flips, text is validated', async () => {
    await api.markIssueRead(landlord, 'is-2');
    const afterLandlord = await api.addIssueMessage(landlord, 'is-2', ' On my way ');
    expect(afterLandlord.events.at(-1)).toMatchObject({ kind: 'MESSAGE', text: 'On my way', by: 'landlord' });
    expect(afterLandlord.readByLandlord).toBe(true);
    expect(afterLandlord.readByTenant).toBe(false);
    expect(await api.unreadIssueCount(rohan)).toBe(1);
    await api.markIssueRead(rohan, 'is-2');
    expect(await api.unreadIssueCount(rohan)).toBe(0);
    const afterTenant = await api.addIssueMessage(rohan, 'is-2', 'Thanks');
    expect(afterTenant.readByTenant).toBe(true);
    expect(afterTenant.readByLandlord).toBe(false);
    expect(afterTenant.events.at(-1)).toMatchObject({ by: 'tenant', byName: 'Rohan Mehta' });
    await expect(api.addIssueMessage(rohan, 'is-2', '   ')).rejects.toBeInstanceOf(ValidationError);
    await expect(api.addIssueMessage(rohan, 'is-2', 'x'.repeat(1001))).rejects.toBeInstanceOf(ValidationError);
  });

  it('message auth: other tenant or other landlord get NotFound', async () => {
    await expect(api.addIssueMessage(priya, 'is-2', 'hi')).rejects.toBeInstanceOf(NotFoundError);
    await expect(api.addIssueMessage(vikram, 'is-2', 'hi')).rejects.toBeInstanceOf(NotFoundError);
    await expect(api.addIssueMessage(rohan, 'is-4', 'hi')).rejects.toBeInstanceOf(NotFoundError);
    await expect(api.markIssueRead(priya, 'is-2')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('seed: Kavya has one unread update, Ananya unread count is unchanged, timelines match status', async () => {
    expect(await api.unreadIssueCount(kavya)).toBe(1);
    expect(await api.unreadIssueCount(landlord)).toBe(2);
    for (const i of await api.listIssues(landlord)) {
      expect(i.events[0]?.kind).toBe('REPORTED');
      const last = i.events.filter((e) => e.kind === 'STATUS').at(-1);
      expect(last?.kind === 'STATUS' ? last.status : 'NEW').toBe(i.status);
      expect(i.events.map((e) => e.at)).toEqual([...i.events.map((e) => e.at)].sort());
    }
    const resolved = await api.getIssue(landlord, 'is-3');
    expect(resolved.events.some((e) => e.kind === 'STATUS' && e.fixer?.name === 'Ibrahim Khan')).toBe(true);
    expect((await api.getIssue(rohan, 'is-2')).events.filter((e) => e.kind === 'MESSAGE').length).toBeGreaterThanOrEqual(2);
  });
});
