import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Transactions, { PAGE_SIZE } from './Transactions';
import { AppProvider } from '../context/AppContext';
import { api } from '../services/api';
import { armSignedInApi } from '../test/apiMock';

vi.mock('../services/api', async (importOriginal) =>
  (await import('../test/apiMock')).withMockedApi(await importOriginal()),
);
beforeEach(() => armSignedInApi(api));
afterEach(() => window.localStorage.clear());

const renderTransactions = (path = '/transactions') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <AppProvider>
        <Transactions />
      </AppProvider>
    </MemoryRouter>,
  );

describe('Transactions', () => {
  it('opens a transaction to show its details, and Escape closes it', async () => {
    renderTransactions();
    const table = await screen.findByRole('table');
    const link = within(table).getByRole('link', { name: 'FreshMart Groceries' });
    link.focus();
    fireEvent.click(link);
    const dialog = await screen.findByRole('dialog', { name: 'FreshMart Groceries' });
    expect(within(dialog).getByText('-$86.42')).toBeInTheDocument();
    expect(within(dialog).getByText('Money out')).toBeInTheDocument();
    expect(within(dialog).getByText('Everyday Checking ••4821')).toBeInTheDocument();
    expect(within(dialog).getByText('TX-1')).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: /view account/i })).toHaveAttribute(
      'href',
      '/accounts/CHK-001',
    );
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('opens the details straight from a link with ?tx=', async () => {
    renderTransactions('/transactions?tx=TX-1');
    expect(await screen.findByRole('dialog', { name: 'FreshMart Groceries' })).toBeInTheDocument();
  });

  it('counts results, reads the search from the URL and clears every filter at once', async () => {
    renderTransactions('/transactions?search=FreshMart');
    const search = await screen.findByLabelText('Search transactions');
    expect(search).toHaveValue('FreshMart');
    expect(screen.getByText('1 transaction')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Filter by type'), { target: { value: 'debit' } });
    fireEvent.click(screen.getByRole('button', { name: /clear filters/i }));
    expect(search).toHaveValue('');
    expect(screen.getByLabelText('Filter by type')).toHaveValue('All');
    expect(screen.getByText('2 transactions')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /clear filters/i })).not.toBeInTheDocument();
  });

  it('shows the transaction type in plain words', async () => {
    renderTransactions();
    const table = await screen.findByRole('table');
    expect(within(table).getByText('Debit')).toBeInTheDocument();
    expect(within(table).getByText('Credit')).toBeInTheDocument();
  });

  it('puts the date, account and running balance in each row, with no per-day header rows', async () => {
    renderTransactions();
    const table = await screen.findByRole('table');
    const headers = within(table)
      .getAllByRole('columnheader')
      .map((h) => h.textContent);
    expect(headers).toEqual(['Date', 'Description', 'Account', 'Amount', 'Balance']);
    // Header row + one row per transaction: no extra date rows.
    expect(within(table).getAllByRole('row')).toHaveLength(3);
    const [, newest, older] = within(table).getAllByRole('row');
    expect(within(newest).getByText('Nov 5, 2026')).toBeInTheDocument();
    expect(within(newest).getByText('Everyday Checking')).toBeInTheDocument();
    // Newest row shows the current balance; the one before it, that minus the newest amount.
    expect(within(newest).getByText('$12,840.55')).toBeInTheDocument();
    expect(within(older).getByText('$12,926.97')).toBeInTheDocument();
  });

  it('pages long lists and goes back to page 1 when a filter changes', async () => {
    const many = Array.from({ length: PAGE_SIZE + 3 }, (_, i) => ({
      id: `TX-${100 - i}`,
      date: `2026-11-${String(20 - i).padStart(2, '0')}`,
      description: `Shop ${i + 1}`,
      category: i % 2 ? 'Dining' : 'Groceries',
      amount: -10,
      type: 'debit',
      status: 'Completed',
      accountId: 'CHK-001',
    }));
    armSignedInApi(api, { transactions: many });
    renderTransactions();
    expect(
      await screen.findByText(`Showing 1–${PAGE_SIZE} of ${many.length} transactions`),
    ).toBeInTheDocument();
    const next = screen.getByRole('button', { name: 'Next' });
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
    fireEvent.click(next);
    expect(screen.getByText('Page 2 of 2')).toBeInTheDocument();
    expect(
      screen.getByText(`Showing ${PAGE_SIZE + 1}–${many.length} of ${many.length} transactions`),
    ).toBeInTheDocument();
    expect(next).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Filter by category'), {
      target: { value: 'Groceries' },
    });
    expect(screen.queryByRole('navigation', { name: 'Transaction pages' })).not.toBeInTheDocument();
    expect(screen.getByText('6 transactions')).toBeInTheDocument();
  });
});
