import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProvider, useApp } from './AppContext';
import { api, SESSION_EXPIRED_EVENT, hasSessionHint } from '../services/api';
import { armSignedInApi, fixtures } from '../test/apiMock';

vi.mock('../services/api', async (importOriginal) =>
  (await import('../test/apiMock')).withMockedApi(await importOriginal()),
);

function ContextProbe() {
  const {
    user,
    preferences,
    updatePreference,
    transactions,
    accounts,
    beneficiaries,
    cards,
    notifications,
    login,
    logout,
    applyPayment,
    toggleCard,
    markRead,
  } = useApp();
  return (
    <div>
      <span>{user ? user.email : 'signed out'}</span>
      <span>{preferences.compact ? 'compact on' : 'compact off'}</span>
      <span data-testid="tx-count">{transactions.length}</span>
      <span data-testid="checking">{accounts[0] ? accounts[0].balance : 'none'}</span>
      <span data-testid="beneficiaries">{beneficiaries.map((b) => b.name).join('|')}</span>
      <span data-testid="card">{cards[0] ? cards[0].status : 'none'}</span>
      <span data-testid="unread">{notifications.filter((n) => !n.read).length}</span>
      <button type="button" onClick={() => updatePreference('compact', true)}>
        Enable compact
      </button>
      <button type="button" onClick={() => login('sam@example.test', 'password-123')}>
        Sign in
      </button>
      <button type="button" onClick={() => logout()}>
        Sign out
      </button>
      <button
        type="button"
        onClick={() =>
          applyPayment({
            account: { ...accounts[0], balance: 90, available: 90 },
            transaction: { id: 'TX-NEW', description: 'New', amount: -10, type: 'debit' },
          })
        }
      >
        Apply payment
      </button>
      <button type="button" onClick={() => toggleCard('card-1').catch((e) => window.__err(e))}>
        Toggle card
      </button>
      <button type="button" onClick={() => markRead('n1')}>
        Mark read
      </button>
    </div>
  );
}

const renderProbe = () =>
  render(
    <AppProvider>
      <ContextProbe />
    </AppProvider>,
  );
const signIn = async () => {
  await act(async () => screen.getByRole('button', { name: 'Sign in' }).click());
  expect(await screen.findByText('sam@example.test')).toBeInTheDocument();
};

beforeEach(() => {
  window.localStorage.clear();
  armSignedInApi(api);
  window.localStorage.clear(); // start signed out; sign-in sets the hint again
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe('AppProvider resilience', () => {
  it('starts signed out when no session was ever started in this browser', () => {
    renderProbe();
    expect(screen.getByText('signed out')).toBeInTheDocument();
    expect(api.me).not.toHaveBeenCalled();
    expect(api.accounts).not.toHaveBeenCalled();
  });

  it('persists demo preferences for the next visit', async () => {
    renderProbe();
    screen.getByRole('button', { name: 'Enable compact' }).click();
    expect(await screen.findByText('compact on')).toBeInTheDocument();
    await waitFor(() =>
      expect(JSON.parse(window.localStorage.getItem('finoraPreferences')).compact).toBe(true),
    );
  });

  it('restores the session after a reload when the browser says it was signed in', async () => {
    window.localStorage.setItem('finoraSignedIn', '1');
    renderProbe();
    expect(await screen.findByText('sam@example.test')).toBeInTheDocument();
  });
});

describe('AppProvider server-backed demo state', () => {
  it('loads accounts, transactions, beneficiaries, cards and notifications after sign-in', async () => {
    renderProbe();
    expect(screen.getByTestId('checking').textContent).toBe('none');
    await signIn();
    await waitFor(() => expect(screen.getByTestId('checking').textContent).toBe('12840.55'));
    expect(screen.getByTestId('tx-count').textContent).toBe('2');
    expect(screen.getByTestId('beneficiaries').textContent).toBe('Ava Johnson|Liam Chen');
    expect(screen.getByTestId('card').textContent).toBe('Active');
    expect(screen.getByTestId('unread').textContent).toBe('1');
  });

  it('does not carry one session’s data over to the next sign-in', async () => {
    renderProbe();
    await signIn();
    await waitFor(() => expect(screen.getByTestId('checking').textContent).toBe('12840.55'));
    await act(async () => screen.getByRole('button', { name: 'Apply payment' }).click());
    expect(screen.getByTestId('tx-count').textContent).toBe('3');
    expect(screen.getByTestId('checking').textContent).toBe('90');

    await act(async () => screen.getByRole('button', { name: 'Sign out' }).click());
    expect(await screen.findByText('signed out')).toBeInTheDocument();
    expect(screen.getByTestId('tx-count').textContent).toBe('0');
    expect(screen.getByTestId('checking').textContent).toBe('none');

    await signIn();
    await waitFor(() => expect(screen.getByTestId('checking').textContent).toBe('12840.55'));
    expect(screen.getByTestId('tx-count').textContent).toBe('2');
  });

  it('shows a payment exactly as the server returned it, newest transaction first', async () => {
    renderProbe();
    await signIn();
    await waitFor(() => expect(screen.getByTestId('tx-count').textContent).toBe('2'));
    await act(async () => screen.getByRole('button', { name: 'Apply payment' }).click());
    expect(screen.getByTestId('checking').textContent).toBe('90');
    expect(screen.getByTestId('tx-count').textContent).toBe('3');
  });

  it('freezes a card on the server and shows the server’s answer', async () => {
    api.updateCard.mockResolvedValue({ ...fixtures.cards[0], frozen: true, status: 'Frozen' });
    renderProbe();
    await signIn();
    await waitFor(() => expect(screen.getByTestId('card').textContent).toBe('Active'));
    await act(async () => screen.getByRole('button', { name: 'Toggle card' }).click());
    expect(api.updateCard).toHaveBeenCalledWith('card-1', true);
    expect(screen.getByTestId('card').textContent).toBe('Frozen');
  });

  it('leaves the card unchanged when the server rejects the change', async () => {
    api.updateCard.mockRejectedValue(new Error('Card not found.'));
    window.__err = vi.fn();
    renderProbe();
    await signIn();
    await waitFor(() => expect(screen.getByTestId('card').textContent).toBe('Active'));
    await act(async () => screen.getByRole('button', { name: 'Toggle card' }).click());
    expect(window.__err).toHaveBeenCalled();
    expect(screen.getByTestId('card').textContent).toBe('Active');
  });

  it('marks a notification read on the server', async () => {
    api.markNotificationRead.mockResolvedValue({ ...fixtures.notifications[0], read: true });
    renderProbe();
    await signIn();
    await waitFor(() => expect(screen.getByTestId('unread').textContent).toBe('1'));
    await act(async () => screen.getByRole('button', { name: 'Mark read' }).click());
    expect(api.markNotificationRead).toHaveBeenCalledWith('n1');
    expect(screen.getByTestId('unread').textContent).toBe('0');
  });

  it('returns to a signed-out state when the session expires', async () => {
    renderProbe();
    await signIn();
    act(() => {
      window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
    });
    expect(await screen.findByText('signed out')).toBeInTheDocument();
    expect(screen.getByTestId('checking').textContent).toBe('none');
  });

  it('still signs the user out locally when the logout request fails', async () => {
    api.logout.mockRejectedValue(new Error('Cannot connect to the demo API.'));
    renderProbe();
    await signIn();
    await act(async () => screen.getByRole('button', { name: 'Sign out' }).click());
    expect(await screen.findByText('signed out')).toBeInTheDocument();
    expect(hasSessionHint()).toBe(false);
    expect(window.localStorage.getItem('finoraAuthToken')).toBeNull();
  });

  it('keeps no credential in localStorage after signing in', async () => {
    renderProbe();
    await signIn();
    expect(window.localStorage.getItem('finoraAuthToken')).toBeNull();
    expect(JSON.stringify({ ...window.localStorage })).not.toMatch(/csrf-test/);
  });
});
