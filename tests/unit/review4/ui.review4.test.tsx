import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../../src/App';
import { DEMO_ACTORS } from '../../../src/domain/actor';
import { Compare } from '../../../src/features/compare/Compare';
import { RoomRecorder } from '../../../src/features/inspection/RoomRecorder';
import { api, resetMockApi } from '../../../src/lib/api';
import { clear, saveFrame } from '../../../src/lib/frameStore';
import { RoleProvider } from '../../../src/lib/role';

const kf = (id: string) => ({ blob: new Blob(['x'], { type: 'image/jpeg' }), meta: { id, seq: 0, room: 'Kitchen' } });

vi.mock('../../../src/capture', async (orig) => {
  const real = await orig<typeof import('../../../src/capture')>();
  class FakeLiveCapture {
    constructor(private opts: { onStateChange?: (s: string) => void }) {}
    async start() { this.opts.onStateChange?.('running'); }
    pause() {}
    resume() {}
    async stop() { return { frames: [], summary: {} }; }
  }
  return {
    ...real,
    LiveCapture: FakeLiveCapture,
    captureFromFiles: async () => ({ frames: [kf('p0')], rejected: [] }),
  };
});

beforeEach(() => {
  resetMockApi();
  sessionStorage.clear();
  URL.createObjectURL = () => 'blob:test/x';
  URL.revokeObjectURL = () => undefined;
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: async () => ({}) } });
});
afterEach(async () => {
  Reflect.deleteProperty(navigator, 'mediaDevices');
  await clear('i-101');
});

describe('review4: recorder', () => {
  it('BUG: photos added with "Use photos instead" are dropped when the camera was also started in the same room (harvest keeps only the live session frames)', async () => {
    const onDone = vi.fn();
    const user = userEvent.setup();
    render(<RoomRecorder room="Kitchen" existing={[]} budget={60} totalKept={0} maxFrames={60} onDone={onDone} onChangeRoom={() => undefined} />);
    await user.upload(screen.getByLabelText('Choose photos'), new File(['a'], 'a.jpg', { type: 'image/jpeg' }));
    await screen.findByText(/1 photo added/);
    await user.click(screen.getByRole('button', { name: /Start/ }));
    await user.click(await screen.findByRole('button', { name: /Pause/ }));
    await user.click(screen.getByRole('button', { name: /Next room/ }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    const kept = onDone.mock.calls[0]![0] as { meta: { id: string } }[];
    expect(kept.map((k) => k.meta.id)).toEqual(['p0']);
  });
});

describe('review4: compare', () => {
  it('BUG: frames left in IndexedDB by an earlier session show up for a brand new tenancy (inspection ids restart at i-101 after a reload)', async () => {
    const created = await api.createTenancy(DEMO_ACTORS.landlord, { address: 'New Flat, Pune', tenantEmail: 'a@b.co', depositCents: 100000 });
    expect(created.inspections[0]!.id).toBe('i-101');
    await saveFrame('i-101', 'Kitchen', 0, new Blob(['stale'], { type: 'image/jpeg' }));
    render(
      <MemoryRouter initialEntries={[`/tenancies/${created.id}/compare`]}>
        <RoleProvider initialRole="landlord">
          <Routes>
            <Route path="/tenancies/:id/compare" element={<Compare />} />
          </Routes>
        </RoleProvider>
      </MemoryRouter>,
    );
    await screen.findByRole('heading', { level: 1, name: 'Before and after' });
    await waitFor(() => expect(screen.queryByRole('status', { name: 'Loading frames' })).toBeNull());
    expect(screen.queryByRole('button', { name: 'Kitchen' })).toBeNull();
  });
});

describe('review4: demo switch', () => {
  it('BUG: switching to the tenant from the landlord-only compare page leaves the tenant on a "Not available" wall', async () => {
    render(
      <MemoryRouter initialEntries={['/tenancies/t-1/compare']}>
        <RoleProvider initialRole="landlord">
          <App />
        </RoleProvider>
      </MemoryRouter>,
    );
    await userEvent.click(await screen.findByRole('button', { name: /See what Rohan Mehta sees/ }));
    await screen.findByText(/viewing as Rohan Mehta/);
    expect(screen.queryByText(/Not available for tenants/)).toBeNull();
  });
});
