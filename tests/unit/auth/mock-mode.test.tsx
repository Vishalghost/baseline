// VITE_BACKEND unset: the demo sign-in page is as before and the real backend is never touched.
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../../../src/App';
import { RoleProvider } from '../../../src/lib/role';

const createClient = vi.fn();
vi.mock('@aws-amplifygen3/backend-client-js', () => ({ createClient }));

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <RoleProvider>
        <App />
      </RoleProvider>
    </MemoryRouter>,
  );

describe('mock mode', () => {
  it('shows the demo accounts and the disabled launch form', async () => {
    renderAt('/sign-in');
    expect(screen.getByRole('heading', { name: 'Try a demo account' })).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toBeDisabled();
    expect(screen.getByLabelText('Password')).toBeDisabled();
    expect(screen.getByText(/accounts open at launch/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /create an account/i })).not.toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: /continue as ananya — us|continue as ananya/i }));
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
    expect(createClient).not.toHaveBeenCalled();
  });

  it('has no complete-profile page', () => {
    renderAt('/complete-profile');
    expect(screen.queryByRole('heading', { name: /complete your profile/i })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/not found/i);
  });
});

describe('mock mode shell', () => {
  it('keeps the landing demo cards and wording', () => {
    renderAt('/');
    expect(screen.getAllByRole('button', { name: /continue as/i })).toHaveLength(2);
    expect(screen.getByText(/no signup and no camera needed/i)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /create an account/i })).not.toBeInTheDocument();
  });

  it('keeps the demo bar', async () => {
    renderAt('/');
    await userEvent.setup().click(screen.getByRole('button', { name: /continue as ananya/i }));
    expect(screen.getByText('Demo sandbox')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /reset demo data/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /see what rohan mehta sees/i })).toBeInTheDocument();
  });
});
