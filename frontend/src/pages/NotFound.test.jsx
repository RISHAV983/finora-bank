import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import NotFound from './NotFound';
import { useApp } from '../context/AppContext';

vi.mock('../context/AppContext', () => ({ useApp: vi.fn() }));

const renderAs = (user) => {
  useApp.mockReturnValue({ user });
  return render(
    <MemoryRouter>
      <NotFound />
    </MemoryRouter>,
  );
};

describe('NotFound', () => {
  it('sends a signed-out visitor home or to sign in, never to the dashboard', () => {
    renderAs(null);
    expect(screen.getByRole('link', { name: 'Return to home' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
    expect(screen.queryByRole('link', { name: /dashboard/i })).not.toBeInTheDocument();
  });

  it('sends a signed-in user back to the dashboard', () => {
    renderAs({ name: 'Demo User' });
    expect(screen.getByRole('link', { name: 'Return to dashboard' })).toHaveAttribute(
      'href',
      '/dashboard',
    );
    expect(screen.queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument();
  });
});
