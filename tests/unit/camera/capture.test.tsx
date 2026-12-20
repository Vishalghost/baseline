import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Capture } from '../../../src/features/inspection/Capture';
import { resetMockApi } from '../../../src/lib/api';
import { RoleProvider } from '../../../src/lib/role';

class FakeOffscreen {
  constructor(public width: number, public height: number) {}
  getContext() { return { drawImage() {}, getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) }; }
  async convertToBlob() { return new Blob(['x']); }
}

function renderCapture(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <RoleProvider initialRole="landlord">
        <Routes>
          <Route path="/tenancies/:id/capture" element={<Capture />} />
        </Routes>
      </RoleProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  resetMockApi();
  vi.stubGlobal('OffscreenCanvas', FakeOffscreen);
});
afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'mediaDevices');
});

describe('Capture', () => {
  it('shows a clear permission-denied state with a photo fallback', async () => {
    const getUserMedia = vi.fn().mockRejectedValue(Object.assign(new Error('denied'), { name: 'NotAllowedError' }));
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
    const user = userEvent.setup();
    renderCapture('/tenancies/t-5/capture?kind=MOVE_OUT');
    await user.click(await screen.findByRole('button', { name: 'Kitchen' }));
    await user.click(screen.getByRole('button', { name: /Start/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Camera access is blocked');
    expect(getUserMedia).toHaveBeenCalledWith(expect.objectContaining({ video: expect.objectContaining({ facingMode: { ideal: 'environment' } }) }));
    expect(screen.getByRole('button', { name: /Use photos instead/ })).toBeEnabled();
  });

  it('says so when the browser has no camera API', async () => {
    const user = userEvent.setup();
    renderCapture('/tenancies/t-5/capture?kind=MOVE_OUT');
    await user.click(await screen.findByRole('button', { name: 'Kitchen' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/cannot open the camera|secure page|Chrome or Safari/);
    expect(screen.getByRole('button', { name: /Use photos instead/ })).toBeEnabled();
  });

  it('keeps the locked state for a sealed inspection', async () => {
    renderCapture('/tenancies/t-5/capture?kind=MOVE_IN');
    expect(await screen.findByRole('heading', { name: 'Recording is locked' })).toBeInTheDocument();
  });
});
