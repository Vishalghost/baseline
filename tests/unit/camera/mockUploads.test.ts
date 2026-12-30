// The demo mock's upload and seal calls: nothing is sent anywhere.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, resetMockApi } from '../../../src/lib/api';
import { DEMO_ACTORS } from '../../../src/domain/actor';
import { ConflictError, ForbiddenError, ValidationError } from '../../../src/lib/errors';

const actor = DEMO_ACTORS.landlord;
beforeEach(() => resetMockApi());
afterEach(() => vi.unstubAllGlobals());

describe('mock uploads', () => {
  it('returns one placeholder per size, with an id and no headers, and makes no request', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const insp = await api.createInspection(actor, 't-5', 'MOVE_OUT');
    const urls = await api.requestUploadUrls(actor, insp.id, [10, 20]);
    expect(urls).toHaveLength(2);
    expect(new Set(urls.map((u) => u.id)).size).toBe(2);
    expect(urls.every((u) => u.headers === undefined)).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('refuses sizes the server would refuse', async () => {
    const insp = await api.createInspection(actor, 't-5', 'MOVE_OUT');
    for (const sizes of [[], [0], [1.5], [5 * 1024 * 1024 + 1]]) {
      await expect(api.requestUploadUrls(actor, insp.id, sizes)).rejects.toBeInstanceOf(ValidationError);
    }
  });

  it('seals the number of frames listed, not the number of URLs requested', async () => {
    const insp = await api.createInspection(actor, 't-5', 'MOVE_OUT');
    const urls = await api.requestUploadUrls(actor, insp.id, [1, 1, 1]);
    const frames = urls.slice(0, 2).map((u) => ({ id: u.id, room: 'Kitchen' }));
    const sealed = await api.sealInspection(actor, insp.id, { rooms: ['Kitchen'], frames });
    expect(sealed.frameCount).toBe(2);
  });

  it('signs issued frames again under the same id, and refuses ids it never issued', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const insp = await api.createInspection(actor, 't-5', 'MOVE_OUT');
    const urls = await api.requestUploadUrls(actor, insp.id, [1, 1]);
    const again = await api.renewUploadUrls(actor, insp.id, [urls[1]!.id, urls[0]!.id]);
    expect(again.map((u) => [u.id, u.key, u.headers])).toEqual([urls[1], urls[0]].map((u) => [u!.id, u!.key, undefined]));
    await expect(api.renewUploadUrls(actor, insp.id, ['other'])).rejects.toBeInstanceOf(ConflictError);
    await expect(api.renewUploadUrls(DEMO_ACTORS.tenant, insp.id, [urls[0]!.id])).rejects.toBeInstanceOf(ForbiddenError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('accepts the identical seal again and refuses any other', async () => {
    const insp = await api.createInspection(actor, 't-5', 'MOVE_OUT');
    const urls = await api.requestUploadUrls(actor, insp.id, [1, 1]);
    const [a, b] = urls.map((u) => ({ id: u.id, room: 'Kitchen' }));
    const input = { rooms: ['Kitchen'], frames: [a!, b!] };
    const sealed = await api.sealInspection(actor, insp.id, input);
    await expect(api.sealInspection(actor, insp.id, { rooms: ['Kitchen'], frames: [b!, a!] })).resolves.toEqual(sealed);
    for (const other of [
      { rooms: ['Kitchen'], frames: [a!] },
      { rooms: ['Kitchen', 'Hall'], frames: [a!, { id: b!.id, room: 'Hall' }] },
      { rooms: ['Kitchen'] },
    ]) {
      await expect(api.sealInspection(actor, insp.id, other)).rejects.toBeInstanceOf(ConflictError);
    }
    await expect(api.renewUploadUrls(actor, insp.id, [a!.id])).rejects.toBeInstanceOf(ConflictError);
  });

  it('acts on what another tab stored, even before the browser has announced it', async () => {
    const insp = await api.createInspection(actor, 't-5', 'MOVE_OUT');
    const [u] = await api.requestUploadUrls(actor, insp.id, [1]);
    const stored = JSON.parse(localStorage.getItem('baseline.db.v2')!);
    const theirs = stored.db.tenancies.flatMap((t: { inspections: { id: string }[] }) => t.inspections).find((i: { id: string }) => i.id === insp.id);
    Object.assign(theirs, { capturedAt: '2026-12-30T00:00:00Z', frameCount: 7, rooms: ['Bathroom'] });
    localStorage.setItem('baseline.db.v2', JSON.stringify(stored));
    // Stored without the sealed frame ids, as older data is: it still loads, and cannot be sealed over.
    await expect(api.sealInspection(actor, insp.id, { rooms: ['Kitchen'], frames: [{ id: u!.id, room: 'Kitchen' }] })).rejects.toBeInstanceOf(ConflictError);
    const t = await api.getTenancy(actor, 't-5');
    expect(t.inspections.find((i) => i.id === insp.id)).toMatchObject({ frameCount: 7, rooms: ['Bathroom'] });
  });

  it('refuses an empty, repeated or oversized frame list', async () => {
    const insp = await api.createInspection(actor, 't-5', 'MOVE_OUT');
    const [u] = await api.requestUploadUrls(actor, insp.id, [1]);
    const one = { id: u!.id, room: 'Kitchen' };
    for (const frames of [[], [one, one], [one, { id: 'other', room: 'Kitchen' }]]) {
      await expect(api.sealInspection(actor, insp.id, { rooms: ['Kitchen'], frames })).rejects.toBeInstanceOf(ValidationError);
    }
  });
});
