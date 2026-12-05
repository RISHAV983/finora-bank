import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Dashboard from './Dashboard';
import { AppProvider } from '../context/AppContext';
import { api } from '../services/api';
import { armSignedInApi } from '../test/apiMock';
import { daysAgoISO, shortDate } from '../utils/format';

vi.mock('../services/api', async (importOriginal) =>
  (await import('../test/apiMock')).withMockedApi(await importOriginal()),
);

beforeEach(() => armSignedInApi(api));
afterEach(() => window.localStorage.clear());

const renderDashboard = () =>
  render(
    <MemoryRouter>
      <AppProvider>
        <Dashboard />
      </AppProvider>
    </MemoryRouter>,
  );

describe('Dashboard', () => {
  // Regression: a typo in the spending-by-category reduce threw a ReferenceError on every render.
  it('renders the snapshot and spending breakdown without crashing', async () => {
    renderDashboard();
    expect(screen.getByText('Your financial snapshot')).toBeInTheDocument();
    expect((await screen.findAllByText(/Groceries/)).length).toBeGreaterThan(0);
    // No hardcoded persona: the greeting names only the signed-in user.
    expect(screen.queryByText(/Alex/)).not.toBeInTheDocument();
    expect(screen.getByText(/Sam/)).toBeInTheDocument();
  });

  it('shows a loading state, then the totals the API returned', async () => {
    renderDashboard();
    expect(await screen.findByRole('status')).toHaveTextContent('Loading your dashboard');
    expect(await screen.findByText('$37,340.55')).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('lists upcoming payments from the API rather than from built-in data', async () => {
    renderDashboard();
    expect(await screen.findByText('Metro Energy')).toBeInTheDocument();
    // "Nov 10" this year; "Nov 10, 2026" once the fixture date is in a past year.
    const due = screen.getByText(`due ${shortDate('2026-11-10')}`);
    expect(due.parentElement).toHaveTextContent(`Electricity · due ${shortDate('2026-11-10')}`);
  });

  it('explains a failed load and recovers when the user retries', async () => {
    api.accounts.mockRejectedValueOnce(new Error('Cannot connect to the demo API.'));
    renderDashboard();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('couldn’t load your dashboard');
    expect(alert).toHaveTextContent('Cannot connect to the demo API.');
    screen.getByRole('button', { name: 'Try again' }).click();
    expect(await screen.findByText('$37,340.55')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('counts only payments from the last 30 days as spending and says when one is pending', async () => {
    const tx = (id, days, amount, type, status = 'Completed', category = 'Groceries') => ({
      id,
      date: daysAgoISO(days),
      description: id,
      category,
      amount,
      type,
      status,
      accountId: 'CHK-001',
    });
    armSignedInApi(api, {
      transactions: [
        tx('Salary', 1, 1000, 'credit', 'Completed', 'Income'), // money in: not spending
        tx('Shop', 2, -50, 'debit'),
        tx('Insurer', 3, -20, 'debit', 'Pending', 'Insurance'),
        tx('Old shop', 40, -999, 'debit'), // outside the 30-day window
      ],
    });
    renderDashboard();
    expect(await screen.findByText('$70.00')).toBeInTheDocument();
    expect(screen.getByText('2 payments · last 30 days')).toBeInTheDocument();
    expect(screen.getByText(/By category · includes 1 pending payment/)).toBeInTheDocument();
  });

  it('leads with one total balance, with available and on-hold amounts beneath it', async () => {
    renderDashboard();
    const hero = await screen.findByRole('region', { name: 'Total balance' });
    expect(hero).toHaveTextContent('$37,340.55');
    expect(hero).toHaveTextContent('Across 2 accounts');
    expect(hero).toHaveTextContent('Available to spend$37,228.55');
    expect(hero).toHaveTextContent('On hold$112.00');
    // The old four equal tiles are gone, including the "Cards: 2" tile.
    expect(screen.queryByText('Available balance')).not.toBeInTheDocument();
    expect(document.querySelector('.metric-grid')).not.toBeInTheDocument();
  });

  it('hides and shows balances, and remembers the choice', async () => {
    const { unmount } = renderDashboard();
    const hero = await screen.findByRole('region', { name: 'Total balance' });
    fireEvent.click(screen.getByRole('button', { name: 'Hide balances' }));
    expect(hero).not.toHaveTextContent('$37,340.55');
    expect(hero).not.toHaveTextContent('$37,228.55');
    expect(hero).toHaveTextContent('Hidden');
    expect(screen.getByRole('button', { name: 'Show balances' })).toBeInTheDocument();
    unmount();

    renderDashboard();
    const again = await screen.findByRole('region', { name: 'Total balance' });
    expect(again).not.toHaveTextContent('$37,340.55');
    fireEvent.click(screen.getByRole('button', { name: 'Show balances' }));
    expect(again).toHaveTextContent('$37,340.55');
  });

  it('offers Send money, Pay bill and Freeze card as quick actions', async () => {
    renderDashboard();
    const actions = await screen.findByRole('navigation', { name: 'Quick actions' });
    const links = Array.from(actions.querySelectorAll('a'));
    expect(
      links.map((a) => [
        a.querySelector('.quick-action-label').textContent,
        a.getAttribute('href'),
      ]),
    ).toEqual([
      ['Send money', '/transfer'],
      ['Pay bill', '/bills'],
      ['Freeze card', '/cards'],
    ]);
    expect(actions).toHaveTextContent(/\d+ of \d+ active/);
  });

  it('puts the balance before the Ask Finora bar', async () => {
    renderDashboard();
    const balance = await screen.findByRole('region', { name: 'Total balance' });
    const actions = screen.getByRole('navigation', { name: 'Quick actions' });
    const ask = screen.getByLabelText('Ask Finora a question');
    const follows = (a, b) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(balance, ask)).toBe(true);
    expect(follows(actions, ask)).toBe(true);
    expect(follows(ask, screen.getByRole('heading', { name: 'Recent activity' }))).toBe(true);
  });
});
