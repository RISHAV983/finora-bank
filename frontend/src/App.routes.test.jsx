import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { AppProvider } from './context/AppContext';
import { api } from './services/api';
import { armSignedInApi, fixtures } from './test/apiMock';

vi.mock('./services/api', async (importOriginal) =>
  (await import('./test/apiMock')).withMockedApi(await importOriginal()),
);

const LISTS = ['accounts', 'transactions', 'beneficiaries', 'cards', 'notifications', 'bills'];

function armSignedOut() {
  window.localStorage.clear(); // no session hint, so the app does not call /me
  api.register.mockResolvedValue({ user: { ...fixtures.user, name: 'Demo User' }, csrfToken: 'c' });
  api.login.mockResolvedValue({ user: fixtures.user, csrfToken: 'c' });
  for (const name of LISTS) api[name].mockResolvedValue(fixtures[name]);
}

const renderAt = (path) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <AppProvider>
        <App />
      </AppProvider>
    </MemoryRouter>,
  );

afterEach(() => window.localStorage.clear());

describe('public landing page and dashboard split', () => {
  describe('signed out', () => {
    beforeEach(armSignedOut);

    it('shows the public landing page at "/" with every marketing section', async () => {
      renderAt('/');
      expect(
        await screen.findByRole('heading', { name: 'Clarity for every financial decision' }),
      ).toBeInTheDocument();
      for (const name of [
        'Banking solutions tailor-made for you',
        'Explore all Finora digital services',
        'The fight against fraud begins here',
        'Simplify financial planning with the right tools',
        'Banking beyond numbers',
        'Secure, hassle-free banking on the go',
      ]) {
        expect(screen.getByRole('heading', { name })).toBeInTheDocument();
      }
      const signInLinks = screen.getAllByRole('link', { name: /^sign in$/i });
      expect(signInLinks.length).toBeGreaterThan(0);
      signInLinks.forEach((link) => expect(link).toHaveAttribute('href', '/login'));
      // Buttons that need an account say so, and lead to the page asked for (after sign-in).
      expect(screen.getByRole('link', { name: 'Sign in to send money' })).toHaveAttribute(
        'href',
        '/transfer',
      );
      expect(
        screen.getByRole('link', { name: 'Sign in to open security settings' }),
      ).toHaveAttribute('href', '/settings');
      const solutions = screen.getByRole('region', {
        name: 'Banking solutions tailor-made for you',
      });
      expect(within(solutions).queryByRole('link', { name: /^send money$/i })).toBeNull();
      expect(screen.queryByRole('link', { name: /^security settings$/i })).toBeNull();
      // No account data and no signed-in dashboard on the public page.
      expect(screen.queryByText('Your financial snapshot')).not.toBeInTheDocument();
      expect(api.accounts).not.toHaveBeenCalled();
    });

    it('starts the demo from the landing hero and opens the dashboard', async () => {
      renderAt('/');
      fireEvent.click(await screen.findByRole('button', { name: /explore the demo/i }));
      expect(await screen.findByText('Your financial snapshot')).toBeInTheDocument();
      expect(api.register).toHaveBeenCalledTimes(1);
    });

    it('sends a protected page to sign-in, then returns there after signing in', async () => {
      renderAt('/cards');
      expect(await screen.findByRole('heading', { name: 'Sign in to Finora' })).toBeInTheDocument();
      fireEvent.change(screen.getByLabelText('Email address'), {
        target: { value: 'sam@example.test' },
      });
      fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password123' } });
      fireEvent.click(screen.getByRole('button', { name: /^sign in/i }));
      expect(await screen.findByRole('heading', { name: 'Cards', level: 1 })).toBeInTheDocument();
    });

    it('asks a visitor to sign in before chatting with the assistant', async () => {
      renderAt('/');
      fireEvent.click(await screen.findByRole('button', { name: 'How can I block my card?' }));
      expect(await screen.findByRole('heading', { name: 'Sign in to Finora' })).toBeInTheDocument();
      expect(screen.getByText(/to chat with ask finora/i)).toBeInTheDocument();
    });
  });

  describe('signed in', () => {
    beforeEach(() => armSignedInApi(api));

    it('keeps the dashboard at "/dashboard" without the marketing sections', async () => {
      renderAt('/dashboard');
      expect(await screen.findByText('$37,340.55')).toBeInTheDocument();
      expect(screen.getByText('Your financial snapshot')).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Security status' })).toBeInTheDocument();
      expect(
        screen.queryByRole('heading', { name: 'Banking solutions tailor-made for you' }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole('heading', { name: 'Banking beyond numbers' }),
      ).not.toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('href', '/dashboard');
    });

    it('offers a way back to the dashboard on the landing page', async () => {
      renderAt('/');
      expect(await screen.findByRole('link', { name: /go to dashboard/i })).toHaveAttribute(
        'href',
        '/dashboard',
      );
      expect(screen.queryByRole('link', { name: /^sign in/i })).not.toBeInTheDocument();
    });

    it('takes a signed-in user away from the sign-in page to the dashboard', async () => {
      renderAt('/login');
      expect(await screen.findByText('Your financial snapshot')).toBeInTheDocument();
    });
  });
});
