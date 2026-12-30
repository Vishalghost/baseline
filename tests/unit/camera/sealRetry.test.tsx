import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Capture } from '../../../src/features/inspection/Capture';
import { api, resetMockApi } from '../../../src/lib/api';
import { clear } from '../../../src/lib/frameStore';
import { RoleProvider } from '../../../src/lib/role';

let n = 0;
vi.mock('../../../src/capture', async (orig) => {
  const real = await orig<typeof import('../../../src/capture')>();
  return {
    ...real,
    captureFromFiles: async () => ({
      frames: [{ blob: new Blob(['x'], { type: 'image/jpeg' }), meta: { id: `p${n++}`, seq: n, room: 'Kitchen' } }],
      rejected: [],
    }),
  };
});

beforeEach(() => {
  resetMockApi();
  n = 0;
  URL.createObjectURL = () => 'blob:test/x';
  URL.revokeObjectURL = () => undefined;
});
afterEach(async () => {
  vi.restoreAllMocks();
  await clear('i-out5');
});

describe('Capture seal retry', () => {
  it('after a failed seal and a frame change, requests only the missing upload URLs', async () => {
    const user = userEvent.setup();
    const request = vi.spyOn(api, 'requestUploadUrls');
    vi.spyOn(api, 'sealInspection').mockRejectedValueOnce(new Error('network down'));
    render(
      <MemoryRouter initialEntries={['/tenancies/t-5/capture?kind=MOVE_OUT']}>
        <RoleProvider initialRole="landlord">
          <Routes>
            <Route path="/tenancies/:id/capture" element={<Capture />} />
          </Routes>
        </RoleProvider>
      </MemoryRouter>,
    );
    const addPhotoAndReview = async () => {
      await user.click(await screen.findByRole('button', { name: /^Kitchen/ }));
      await user.upload(screen.getByLabelText('Choose photos'), new File(['a'], 'a.jpg', { type: 'image/jpeg' }));
      await screen.findByText(/1 photo added/);
      await user.click(screen.getByRole('button', { name: /Change room/ }));
      await user.click(await screen.findByRole('button', { name: /Review frames/ }));
    };
    await addPhotoAndReview();
    await user.click(screen.getByRole('button', { name: /Finish and seal/ }));
    expect(await screen.findByText('network down')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Back to recording/ }));
    await addPhotoAndReview();
    await user.click(screen.getByRole('button', { name: /Finish and seal/ }));
    expect(await screen.findByText(/inspection sealed/)).toBeInTheDocument();
    expect(request.mock.calls.map((c) => c[2].length)).toEqual([1, 1]);
  });
});
