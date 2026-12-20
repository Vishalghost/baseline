import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

describe('SceneImage', () => {
  it('draws a tagged illustrated sample when no photo is listed', async () => {
    const { SceneImage } = await import('../../../src/components/SceneImage');
    render(<SceneImage scene="wall" kind="moveOut" damaged alt="North wall, move-out frame" />);
    expect(screen.getByRole('img', { name: 'North wall, move-out frame' }).tagName.toLowerCase()).toBe('svg');
    expect(screen.getByText('Sample')).toBeInTheDocument();
  });

  it('renders the real photo, without the Sample tag, when the manifest lists it', async () => {
    vi.resetModules();
    vi.doMock('../../../src/lib/seedPhotos', async (orig) => {
      const real = await orig<typeof import('../../../src/lib/seedPhotos')>();
      return { ...real, seedPhotoFor: (scene: string, kind: string) => (scene === 'wall' && kind === 'moveIn' ? '/seed/wall-moveIn.jpg' : null) };
    });
    const { SceneImage } = await import('../../../src/components/SceneImage');
    render(
      <>
        <SceneImage scene="wall" kind="moveIn" alt="photo frame" />
        <SceneImage scene="wall" kind="moveOut" alt="drawn frame" />
      </>,
    );
    expect(screen.getByRole('img', { name: 'photo frame' })).toHaveAttribute('src', '/seed/wall-moveIn.jpg');
    expect(screen.getByRole('img', { name: 'drawn frame' }).tagName.toLowerCase()).toBe('svg');
    expect(screen.getAllByText('Sample')).toHaveLength(1);
    vi.doUnmock('../../../src/lib/seedPhotos');
  });
});
