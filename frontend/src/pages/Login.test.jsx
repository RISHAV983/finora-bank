import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Login from './Login';
import { AppProvider } from '../context/AppContext';
import { api } from '../services/api';
import { fixtures } from '../test/apiMock';

vi.mock('../services/api', async (importOriginal) =>
  (await import('../test/apiMock')).withMockedApi(await importOriginal()),
);
beforeEach(() => {
  // Signed out: no session hint, so the app does not call /me.
  window.localStorage.clear();
  api.register.mockResolvedValue({ user: { ...fixtures.user, name: 'Demo User' }, csrfToken: 'c' });
  api.login.mockResolvedValue({ user: fixtures.user, csrfToken: 'c' });
  for (const name of [
    'accounts',
    'transactions',
    'beneficiaries',
    'cards',
    'notifications',
    'bills',
  ])
    api[name].mockResolvedValue([]);
});
afterEach(() => window.localStorage.clear());

const renderLogin = () =>
  render(
    <MemoryRouter initialEntries={['/login']}>
      <AppProvider>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/dashboard" element={<p>Dashboard home</p>} />
        </Routes>
      </AppProvider>
    </MemoryRouter>,
  );

describe('Login', () => {
  it('starts a throwaway demo account in one click and opens the dashboard', async () => {
    renderLogin();
    expect(screen.getByText(/opens a temporary account with sample data/i)).toBeInTheDocument();
    // The demo is the main action and comes before the sign-in form.
    const demo = screen.getByRole('button', { name: /explore the demo/i });
    expect(demo).toHaveClass('btn-primary');
    expect(screen.getByRole('button', { name: /^sign in/i })).toHaveClass('btn-secondary');
    expect(
      demo.compareDocumentPosition(screen.getByLabelText('Email address')) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /explore the demo/i }));
    expect(await screen.findByText('Dashboard home')).toBeInTheDocument();
    expect(api.register).toHaveBeenCalledTimes(1);
    const [{ name, email, password }] = api.register.mock.calls[0];
    expect(name).toBe('Demo User');
    expect(email).toMatch(/^demo-[\w-]+@example\.test$/);
    expect(password).toHaveLength(16);
  });

  it('shows inline field errors instead of browser tooltips and focuses the first one', async () => {
    renderLogin();
    fireEvent.click(screen.getByRole('button', { name: /^sign in/i }));
    const email = screen.getByLabelText('Email address');
    expect(email).toHaveAttribute('aria-invalid', 'true');
    expect(email).toHaveFocus();
    expect(screen.getByText('Enter your email address')).toBeInTheDocument();
    expect(screen.getByText('Enter your password')).toBeInTheDocument();
    expect(api.login).not.toHaveBeenCalled();
  });

  it('explains the password rule up front when registering', async () => {
    renderLogin();
    fireEvent.click(screen.getByRole('button', { name: 'Create an account' }));
    const password = screen.getByLabelText('Password');
    expect(password).toHaveAccessibleDescription('At least 8 characters');
    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Sam Rivera' } });
    fireEvent.change(screen.getByLabelText('Email address'), {
      target: { value: 'sam@example.test' },
    });
    fireEvent.change(password, { target: { value: 'short' } });
    fireEvent.click(screen.getByRole('button', { name: /create account/i }));
    expect(await screen.findByText('Use at least 8 characters')).toBeInTheDocument();
    await waitFor(() => expect(api.register).not.toHaveBeenCalled());
  });
});
