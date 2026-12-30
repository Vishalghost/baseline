import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Compare } from '../../../src/features/compare/Compare';
import { RevealSlider } from '../../../src/features/compare/RevealSlider';
import { api, resetMockApi } from '../../../src/lib/api';
import { clear, saveFrame } from '../../../src/lib/frameStore';
import { DEMO_ACTORS } from '../../../src/domain/actor';
import { RoleProvider } from '../../../src/lib/role';

function renderCompare(id: string) {
  return render(
    <MemoryRouter initialEntries={[`/tenancies/${id}/compare`]}>
      <RoleProvider initialRole="landlord">
        <Routes>
          <Route path="/tenancies/:id/compare" element={<Compare />} />
        </Routes>
      </RoleProvider>
    </MemoryRouter>,
  );
}

/** Frames are only shown for sealed inspections, so seal t-5's open move-out first. */
async function sealT5MoveOut() {
  await api.requestUploadUrls(DEMO_ACTORS.landlord, 'i-out5', [1]);
  await api.sealInspection(DEMO_ACTORS.landlord, 'i-out5', { rooms: ['Garage'] });
}

const created: string[] = [];
const revoked: string[] = [];
beforeEach(() => {
  resetMockApi();
  created.length = 0;
  revoked.length = 0;
  URL.createObjectURL = () => {
    const u = `blob:test/${created.length}`;
    created.push(u);
    return u;
  };
  URL.revokeObjectURL = (u: string) => void revoked.push(u);
});
afterEach(async () => {
  await clear('i-in5');
  await clear('i-out5');
});

describe('Compare', () => {
  it('shows sample pairs, the slider and the AI finding with its quote for t-1', async () => {
    renderCompare('t-1');
    expect(await screen.findByRole('slider', { name: 'Reveal before / after' })).toBeInTheDocument();
    expect(screen.getAllByText('Sample').length).toBeGreaterThan(0);
    expect(screen.getByText(/15 cm scuff with paint missing/)).toBeInTheDocument();
    expect(screen.getByText(/3,500\.00/)).toBeInTheDocument();
    expect(screen.getAllByText('Suggested quote').length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: /Review and charge/ })).toHaveAttribute('href', '/tenancies/t-1/review');
  });

  it('jumps to a finding room and toggles side by side', async () => {
    const user = userEvent.setup();
    renderCompare('t-1');
    await user.click(await screen.findByRole('button', { name: /Show Bedroom: Carpet by window/ }));
    expect(screen.getByRole('heading', { level: 2, name: 'Bedroom' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Side by side/ }));
    expect(screen.queryByRole('slider')).toBeNull();
    expect(screen.getByText('Move-in')).toBeInTheDocument();
  });

  it('says nothing can be charged where a room has no baseline', async () => {
    await saveFrame('i-out5', 'Garage', 0, new Blob(['x'], { type: 'image/jpeg' }));
    await sealT5MoveOut();
    renderCompare('t-5');
    await userEvent.click(await screen.findByRole('button', { name: 'Garage' }));
    expect(await screen.findByText('No baseline: nothing can be charged here')).toBeInTheDocument();
    expect(screen.queryByRole('slider')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Kitchen' }));
    await userEvent.click(screen.getByRole('button', { name: 'Garage' }));
    await waitFor(() => expect(screen.getByText(/Analysis runs after the backend is connected/)).toBeInTheDocument());
  });
});

describe('Compare, real vs sample', () => {
  it('shows the real move-out frame without a sample baseline and says nothing can be charged', async () => {
    // t-5's move-in is seeded (sample illustrations) and lists Kitchen; add a real move-out frame there.
    await saveFrame('i-out5', 'Kitchen', 0, new Blob(['x'], { type: 'image/jpeg' }));
    await sealT5MoveOut();
    renderCompare('t-5');
    await userEvent.click(await screen.findByRole('button', { name: 'Kitchen' }));
    expect(await screen.findByText(/No real move-in photos for this room: nothing can be charged from this pair/)).toBeInTheDocument();
    expect(screen.queryByText('Sample')).toBeNull();
    expect(screen.queryByRole('slider')).toBeNull();
    expect(screen.getByRole('img', { name: /Kitchen, move-out frame 1/ })).toBeInTheDocument();
  });
});

describe('object URLs', () => {
  it('revokes every object URL when the page unmounts', async () => {
    await saveFrame('i-out5', 'Garage', 0, new Blob(['x'], { type: 'image/jpeg' }));
    await sealT5MoveOut();
    const { unmount } = renderCompare('t-5');
    await userEvent.click(await screen.findByRole('button', { name: 'Garage' }));
    await waitFor(() => expect(created.length).toBeGreaterThan(0));
    unmount();
    expect(revoked).toEqual(expect.arrayContaining(created));
  });
});

describe('RevealSlider keyboard', () => {
  const setup = () => render(<RevealSlider before={<i>b</i>} after={<i>a</i>} />);

  it('moves with arrows, Page keys, Home and End, clamped to 0..100', async () => {
    const user = userEvent.setup();
    setup();
    const s = screen.getByRole('slider', { name: 'Reveal before / after' });
    expect(s).toHaveValue('50');
    s.focus();
    await user.keyboard('{ArrowRight}');
    expect(s).toHaveValue('55');
    await user.keyboard('{ArrowLeft}{ArrowLeft}');
    expect(s).toHaveValue('45');
    await user.keyboard('{PageUp}');
    expect(s).toHaveValue('65');
    await user.keyboard('{Home}');
    expect(s).toHaveValue('0');
    await user.keyboard('{ArrowLeft}');
    expect(s).toHaveValue('0');
    await user.keyboard('{End}{ArrowRight}');
    expect(s).toHaveValue('100');
    expect(s).toHaveAttribute('aria-valuetext', '100% before, 0% after');
  });
});
