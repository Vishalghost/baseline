// Review 9: Capture must not report "sealed" when it was ANOTHER tab or device that sealed the inspection.
// The other side's seal drops this side's frames (server: rows and objects are deleted), so a false
// confirmation tells the landlord their photos are kept when they are gone.
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Capture } from '../../../src/features/inspection/Capture';
import { api, resetMockApi } from '../../../src/lib/api';
import { clear } from '../../../src/lib/frameStore';
import { RoleProvider } from '../../../src/lib/role';

vi.mock('../../../src/capture', async (orig) => ({
  ...(await orig<typeof import('../../../src/capture')>()),
  captureFromFiles: async () => ({
    frames: [{ blob: new Blob([new Uint8Array(3)], { type: 'image/jpeg' }), meta: { id: 'mine', seq: 0, room: 'Kitchen' } }],
    rejected: [],
  }),
}));

beforeEach(() => {
  resetMockApi();
  URL.createObjectURL = () => 'blob:test/x';
  URL.revokeObjectURL = () => undefined;
});
afterEach(async () => {
  vi.restoreAllMocks();
  await clear('i-out5');
});

describe('two tabs seal the same inspection', () => {
  it('the loser is not told its photos are sealed (same number of photos on both sides)', async () => {
    const realSeal = api.sealInspection;
    vi.spyOn(api, 'sealInspection').mockImplementationOnce(async (actor, id, input) => {
      // The other tab gets there first with its own single photo of another room...
      const [theirs] = await api.requestUploadUrls(actor, id, [9]);
      await realSeal(actor, id, { rooms: ['Bathroom'], frames: [{ id: theirs!.id, room: 'Bathroom' }] });
      // ...so this tab's seal is refused.
      return realSeal(actor, id, input);
    });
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
    await user.click(await screen.findByRole('button', { name: /^Kitchen/ }));
    await user.upload(screen.getByLabelText('Choose photos'), new File(['a'], 'a.jpg', { type: 'image/jpeg' }));
    await screen.findByText(/added\./);
    await user.click(screen.getByRole('button', { name: /Change room/ }));
    await user.click(await screen.findByRole('button', { name: /Review frames/ }));
    await user.click(screen.getByRole('button', { name: /Finish and seal/ }));

    expect(await screen.findByRole('alert')).toHaveTextContent('sealed');
    expect(screen.queryByRole('heading', { name: /inspection sealed/ })).not.toBeInTheDocument();
  });
});
