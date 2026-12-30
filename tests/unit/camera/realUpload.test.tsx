// Capture against a backend that hands out real upload URLs (headers present). fetch is stubbed; nothing is sent.
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Capture } from '../../../src/features/inspection/Capture';
import { api, resetMockApi, type UploadUrl } from '../../../src/lib/api';
import { clear, listFrames, saveRoom } from '../../../src/lib/frameStore';
import { DEMO_ACTORS } from '../../../src/domain/actor';
import { ConflictError } from '../../../src/lib/errors';
import { RoleProvider } from '../../../src/lib/role';

let n = 0;
/** The blobs the next "Use photos instead" returns. */
let picked: Blob[] = [];
vi.mock('../../../src/capture', async (orig) => {
  const real = await orig<typeof import('../../../src/capture')>();
  return {
    ...real,
    captureFromFiles: async () => ({
      frames: picked.map((blob) => ({ blob, meta: { id: `p${n}`, seq: n++, room: 'Kitchen' } })),
      rejected: [],
    }),
  };
});

vi.mock('../../../src/lib/frameStore', async (orig) => {
  const real = await orig<typeof import('../../../src/lib/frameStore')>();
  return { ...real, saveRoom: vi.fn(real.saveRoom) };
});

/** A photo of `size` bytes; the size is how the fetch stub tells photos apart. */
const photo = (size: number, type = 'image/jpeg') => new Blob([new Uint8Array(size)], { type });

interface Put { url: string; size: number; headers: Record<string, string> }
let puts: Put[] = [];
/** The HTTP status S3 answers with, by photo size. */
let answer: (size: number) => number | Promise<number>;

function realBackend() {
  const mockRequest = api.requestUploadUrls;
  const mockRenew = api.renewUploadUrls;
  let signed = 0;
  const sign = (u: UploadUrl, type: string): UploadUrl => ({
    ...u,
    url: `https://s3.test/${u.id}?sig=${signed++}`,
    headers: { 'Content-Type': type, 'If-None-Match': '*' },
  });
  const request = vi.spyOn(api, 'requestUploadUrls').mockImplementation(async (actor, id, sizes, contentType) => {
    const urls = await mockRequest(actor, id, sizes, contentType);
    return urls.map((u, i) => {
      const s = sign(u, contentType ?? 'image/jpeg');
      return { ...s, headers: { ...s.headers, 'Content-Length': String(sizes[i]) } };
    });
  });
  const renew = vi.spyOn(api, 'renewUploadUrls').mockImplementation(async (actor, id, frameIds) =>
    (await mockRenew(actor, id, frameIds)).map((u) => sign(u, 'image/jpeg')),
  );
  const seal = vi.spyOn(api, 'sealInspection');
  return { request, renew, seal, sizes: () => request.mock.calls.map((c) => c[2]) };
}

/** What a different tab or device does: its own one-photo move-out, sealed. */
async function sealElsewhere(seal = api.sealInspection) {
  const actor = DEMO_ACTORS.landlord;
  const [theirs] = await api.requestUploadUrls(actor, 'i-out5', [9]);
  await seal(actor, 'i-out5', { rooms: ['Bathroom'], frames: [{ id: theirs!.id, room: 'Bathroom' }] });
}
const localSizes = async () => (await listFrames('i-out5')).map((f) => f.blob.size);
const ELSEWHERE = 'This inspection was already sealed from another tab or device. These photos were not saved.';

beforeEach(() => {
  resetMockApi();
  n = 0;
  puts = [];
  answer = () => 200;
  URL.createObjectURL = () => 'blob:test/x';
  URL.revokeObjectURL = () => undefined;
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: { body: Blob; headers: Record<string, string> }) => {
    puts.push({ url, size: init.body.size, headers: init.headers });
    return new Response(null, { status: await answer(init.body.size) });
  }));
});
afterEach(async () => {
  vi.restoreAllMocks();
  vi.mocked(saveRoom).mockClear();
  vi.unstubAllGlobals();
  await clear('i-out5');
});

async function review(...blobs: Blob[]) {
  const user = userEvent.setup();
  render(
    <MemoryRouter initialEntries={['/tenancies/t-5/capture?kind=MOVE_OUT']}>
      <RoleProvider initialRole="landlord">
        <Routes>
          <Route path="/tenancies/:id/capture" element={<Capture />} />
        </Routes>
      </RoleProvider>
    </MemoryRouter>,
  );
  await addPhotos(user, ...blobs);
  return user;
}
async function addPhotos(user: ReturnType<typeof userEvent.setup>, ...blobs: Blob[]) {
  picked = blobs;
  await user.click(await screen.findByRole('button', { name: /^Kitchen/ }));
  await user.upload(screen.getByLabelText('Choose photos'), new File(['a'], 'a.jpg', { type: 'image/jpeg' }));
  await screen.findByText(/added\./);
  await user.click(screen.getByRole('button', { name: /Change room/ }));
  await user.click(await screen.findByRole('button', { name: /Review frames/ }));
}
const finish = () => screen.getByRole('button', { name: /Finish and seal/ });
const sealedHeading = () => screen.findByRole('heading', { name: /inspection sealed/ });

describe('Capture with real uploads', () => {
  it('asks for exact sizes, PUTs with the signed headers, and seals exactly those frames', async () => {
    const b = realBackend();
    const user = await review(photo(3), photo(5));
    await user.click(finish());
    await sealedHeading();
    expect(b.sizes()).toEqual([[3, 5]]);
    expect(puts.map((p) => p.size).sort()).toEqual([3, 5]);
    expect(puts.find((p) => p.size === 5)!.headers).toMatchObject({ 'Content-Length': '5', 'If-None-Match': '*' });
    const urls = await b.request.mock.results[0]!.value;
    expect(b.seal.mock.calls[0]![2]).toEqual({
      rooms: ['Kitchen'],
      frames: urls.map((u: { id: string }) => ({ id: u.id, room: 'Kitchen' })),
    });
    expect(screen.getByText(/2 frames across 1 room are saved/)).toBeInTheDocument();
    expect(screen.queryByText(/this device/)).not.toBeInTheDocument();
  });

  it('does not seal when a photo fails, and trying again sends only that one', async () => {
    const b = realBackend();
    answer = (size) => (size === 5 ? 400 : 200);
    const user = await review(photo(3), photo(5), photo(7));
    await user.click(finish());
    expect(await screen.findByRole('alert')).toHaveTextContent('1 photo did not upload. Trying again sends only that one.');
    expect(b.seal).not.toHaveBeenCalled();
    puts = [];
    answer = () => 200;
    await user.click(finish());
    await sealedHeading();
    expect(puts.map((p) => p.size)).toEqual([5]);
    expect(b.sizes()).toEqual([[3, 5, 7]]);
    expect(b.seal.mock.calls[0]![2].frames).toHaveLength(3);
    expect(b.seal.mock.calls[0]![2]).not.toHaveProperty('allowPartial');
  });

  it('says how many photos failed', async () => {
    realBackend();
    answer = () => 400;
    const user = await review(photo(3), photo(5));
    await user.click(finish());
    expect(await screen.findByRole('alert')).toHaveTextContent('2 photos did not upload. Trying again sends only those.');
  });

  it('gets a new URL once the old one is nearly expired', async () => {
    const b = realBackend();
    answer = (size) => (size === 5 ? 400 : 200);
    const user = await review(photo(3), photo(5));
    await user.click(finish());
    await screen.findByRole('alert');
    const later = Date.now() + 290_000;
    vi.spyOn(Date, 'now').mockReturnValue(later);
    answer = () => 200;
    await user.click(finish());
    await sealedHeading();
    const urls = await b.request.mock.results[0]!.value;
    expect(b.sizes()).toEqual([[3, 5]]);
    expect(b.renew.mock.calls.map((c) => c[2])).toEqual([[urls[1].id]]);
  });

  it('after a 403 signs the same frame again instead of asking for a new one', async () => {
    const b = realBackend();
    answer = () => 403;
    const user = await review(photo(3));
    await user.click(finish());
    await screen.findByRole('alert');
    answer = () => 200;
    await user.click(finish());
    await sealedHeading();
    const [first] = await b.request.mock.results[0]!.value;
    expect(b.sizes()).toEqual([[3]]);
    expect(b.renew.mock.calls.map((c) => c[2])).toEqual([[first.id]]);
    expect(puts[0]!.url).not.toBe(puts[1]!.url);
    expect(b.seal.mock.calls[0]![2].frames).toEqual([{ id: first.id, room: 'Kitchen' }]);
  });

  it('does not loop when the server refuses to sign a frame again, and starts it afresh on the next try', async () => {
    const b = realBackend();
    answer = () => 403;
    const user = await review(photo(3));
    await user.click(finish());
    await screen.findByRole('alert');
    answer = () => 200;
    b.renew.mockRejectedValueOnce(new ConflictError('That photo can no longer be uploaded.'));
    await user.click(finish());
    expect(await screen.findByText('That photo can no longer be uploaded.')).toBeInTheDocument();
    expect(b.renew).toHaveBeenCalledTimes(1);
    expect(puts).toHaveLength(1);
    await user.click(finish());
    await sealedHeading();
    expect(b.sizes()).toEqual([[3], [3]]);
  });

  it('treats 412 as already uploaded', async () => {
    const b = realBackend();
    answer = () => 412;
    const user = await review(photo(3));
    await user.click(finish());
    await sealedHeading();
    expect(b.seal).toHaveBeenCalledTimes(1);
  });

  it('leaves a removed, already uploaded frame out of the seal', async () => {
    const b = realBackend();
    answer = (size) => (size === 5 ? 400 : 200);
    const user = await review(photo(3), photo(5), photo(7));
    await user.click(finish());
    await screen.findByRole('alert');
    await user.click(screen.getByRole('button', { name: 'Remove Kitchen frame 1' }));
    answer = () => 200;
    await user.click(finish());
    await sealedHeading();
    const urls = await b.request.mock.results[0]!.value;
    expect(b.seal.mock.calls[0]![2].frames!.map((f) => f.id)).toEqual([urls[1].id, urls[2].id]);
    expect(screen.getByText(/2 frames across/)).toBeInTheDocument();
  });

  it('shows progress politely and does not let a frame be removed while uploading', async () => {
    realBackend();
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    answer = async (size) => {
      if (size === 5) await held;
      return 200;
    };
    const user = await review(photo(3), photo(5));
    await user.click(finish());
    const progress = await screen.findByText('Uploading 1 of 2 photos…');
    expect(progress).toHaveAttribute('role', 'status');
    expect(screen.queryByRole('button', { name: /Remove Kitchen/ })).not.toBeInTheDocument();
    release();
    await sealedHeading();
  });

  it('ignores a second click that arrives before the button is disabled', async () => {
    const b = realBackend();
    await review(photo(3));
    const button = finish();
    act(() => {
      button.click();
      button.click();
    });
    await sealedHeading();
    expect(b.sizes()).toEqual([[3]]);
    expect(puts).toHaveLength(1);
    expect(b.seal).toHaveBeenCalledTimes(1);
  });

  it('shows the inspection as sealed when the seal happened but its response was lost', async () => {
    const mockSeal = api.sealInspection;
    const b = realBackend();
    b.seal.mockImplementationOnce(async (actor, id, input) => {
      await mockSeal(actor, id, input);
      throw new Error('network down');
    });
    const user = await review(photo(3));
    await user.click(finish());
    await sealedHeading();
    expect(screen.queryByText(/this device/)).not.toBeInTheDocument();
  });

  it('finds out on the next try when it could not check straight away', async () => {
    const mockSeal = api.sealInspection;
    const b = realBackend();
    const user = await review(photo(3));
    b.seal.mockImplementationOnce(async (actor, id, input) => {
      await mockSeal(actor, id, input);
      vi.spyOn(api, 'getTenancy').mockRejectedValueOnce(new Error('offline'));
      throw new Error('network down');
    });
    await user.click(finish());
    expect(await screen.findByRole('alert')).toHaveTextContent('network down');
    await user.click(finish());
    await sealedHeading();
  });

  it('asks separately for each image type and treats an unknown type as JPEG', async () => {
    const b = realBackend();
    const user = await review(photo(3, ''), photo(5, 'image/png'), photo(7));
    await user.click(finish());
    await sealedHeading();
    expect(b.request.mock.calls.map((c) => [c[2], c[3]])).toEqual([[[3, 7], 'image/jpeg'], [[5], 'image/png']]);
    expect(puts.find((p) => p.size === 3)!.headers['Content-Type']).toBe('image/jpeg');
    expect(puts.find((p) => p.size === 5)!.headers['Content-Type']).toBe('image/png');
  });

  it('names the room of a photo that is too large, before asking for any URL', async () => {
    const b = realBackend();
    const user = await review(photo(5 * 1024 * 1024 + 1));
    await user.click(finish());
    expect(await screen.findByRole('alert')).toHaveTextContent('A photo in Kitchen is too large to upload. Remove it to continue.');
    expect(b.request).not.toHaveBeenCalled();
  });
});

describe('who sealed it', () => {
  it('says another tab or device sealed it, when that happened before this tab tried', async () => {
    realBackend();
    const user = await review(photo(3));
    await sealElsewhere();
    await user.click(finish());
    expect(await screen.findByRole('alert')).toHaveTextContent(ELSEWHERE);
  });

  it('says so too when the other seal won the race, even with the same number of photos', async () => {
    const mockSeal = api.sealInspection;
    const b = realBackend();
    b.seal.mockImplementationOnce(async (actor, id, input) => {
      await sealElsewhere(mockSeal);
      return mockSeal(actor, id, input);
    });
    const user = await review(photo(3));
    await user.click(finish());
    expect(await screen.findByRole('alert')).toHaveTextContent(ELSEWHERE);
    expect(screen.queryByRole('heading', { name: /inspection sealed/ })).not.toBeInTheDocument();
    expect(saveRoom).not.toHaveBeenCalled();
  });

  it('confirms its own seal by sending the identical seal again', async () => {
    const mockSeal = api.sealInspection;
    const b = realBackend();
    b.seal.mockImplementationOnce(async (actor, id, input) => {
      await mockSeal(actor, id, input);
      throw new Error('network down');
    });
    const user = await review(photo(3));
    await user.click(finish());
    await sealedHeading();
    expect(b.seal).toHaveBeenCalledTimes(2);
    expect(b.seal.mock.calls[1]![2]).toEqual(b.seal.mock.calls[0]![2]);
    expect(screen.queryByText(/changes you made/i)).not.toBeInTheDocument();
  });

  it('never sends the seal again while the inspection is still open', async () => {
    const b = realBackend();
    b.seal.mockRejectedValueOnce(new Error('network down'));
    const user = await review(photo(3));
    await user.click(finish());
    expect(await screen.findByRole('alert')).toHaveTextContent('network down');
    expect(b.seal).toHaveBeenCalledTimes(1);
  });

  it('says what was really sealed when photos were changed after a seal that went through', async () => {
    const mockSeal = api.sealInspection;
    const b = realBackend();
    const user = await review(photo(3), photo(5));
    b.seal.mockImplementationOnce(async (actor, id, input) => {
      await mockSeal(actor, id, input);
      vi.spyOn(api, 'getTenancy').mockRejectedValueOnce(new Error('offline'));
      throw new Error('network down');
    });
    await user.click(finish());
    await screen.findByRole('alert');
    await user.click(screen.getByRole('button', { name: 'Remove Kitchen frame 1' }));
    await user.click(finish());
    await sealedHeading();
    expect(screen.getByText(/2 frames across 1 room/)).toBeInTheDocument();
    expect(screen.getByText('Your first try had already sealed the inspection. Changes you made after it are not included.')).toBeInTheDocument();
    expect(await localSizes()).toEqual([3, 5]);
  });
});

describe('the copy in this browser', () => {
  it('with real uploads is written only after the seal is won', async () => {
    const mockSeal = api.sealInspection;
    const b = realBackend();
    b.seal.mockImplementationOnce(async (actor, id, input) => {
      expect(saveRoom).not.toHaveBeenCalled();
      return mockSeal(actor, id, input);
    });
    const user = await review(photo(3));
    await user.click(finish());
    await sealedHeading();
    expect(await localSizes()).toEqual([3]);
  });

  it('failing to save it after a won seal is not a failed seal', async () => {
    realBackend();
    vi.mocked(saveRoom).mockRejectedValueOnce(new Error('quota'));
    const user = await review(photo(3));
    await user.click(finish());
    await sealedHeading();
  });

  it('in demo mode never overwrites the photos of an inspection another tab sealed', async () => {
    const user = await review(photo(3));
    const mockRequest = api.requestUploadUrls;
    vi.spyOn(api, 'requestUploadUrls').mockImplementationOnce(async (actor, id, sizes, type) => {
      const mine = await mockRequest(actor, id, sizes, type);
      await saveRoom(id, 'Bathroom', [photo(9)]);
      await sealElsewhere();
      return mine;
    });
    await user.click(finish());
    expect(await screen.findByRole('alert')).toHaveTextContent(ELSEWHERE);
    expect(await localSizes()).toEqual([9]);
  });
});

describe('Capture in demo mode', () => {
  it('never makes a network request and keeps the "on this device" wording', async () => {
    const user = await review(photo(3), photo(5));
    await user.click(finish());
    await sealedHeading();
    expect(screen.getByText(/saved on\s+this device/)).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });
});
