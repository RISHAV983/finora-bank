import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Transfer from './Transfer';
import { AppProvider, useApp } from '../context/AppContext';
import { api } from '../services/api';
import { armSignedInApi, fixtures } from '../test/apiMock';

vi.mock('../services/api', async (importOriginal) =>
  (await import('../test/apiMock')).withMockedApi(await importOriginal()),
);
beforeEach(() => armSignedInApi(api));
afterEach(() => window.localStorage.clear());

function Balance() {
  const { accounts, transactions } = useApp();
  return (
    <p data-testid="state">
      {accounts[0]?.balance}|{transactions[0]?.description}
    </p>
  );
}

const renderTransfer = (path = '/transfer') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <AppProvider>
        <Transfer />
        <Balance />
      </AppProvider>
    </MemoryRouter>,
  );

async function submitTransfer(amount) {
  await screen.findByLabelText('Amount');
  fireEvent.change(screen.getByLabelText('Amount'), { target: { value: amount } });
  fireEvent.click(screen.getByRole('button', { name: /review transfer/i }));
  fireEvent.click(await screen.findByRole('button', { name: /confirm demo transfer/i }));
}

describe('Transfer', () => {
  it('shows the new balance and transaction exactly as the server recorded them', async () => {
    api.transfer.mockResolvedValue({
      status: 'simulated',
      reference: 'DEMO-1',
      account: { ...fixtures.accounts[0], balance: 12740.55, available: 12010.55 },
      transaction: { id: 'TX-DEMO-1', description: 'Transfer to Ava Johnson', amount: -100 },
    });
    renderTransfer();
    await submitTransfer('100');
    expect(
      await screen.findByRole('heading', { name: '$100.00 sent to Ava Johnson' }),
    ).toBeInTheDocument();
    expect(api.transfer).toHaveBeenCalledWith({
      sourceAccount: 'CHK-001',
      beneficiaryId: 'ben-1',
      amount: 100,
      note: '',
    });
    expect(screen.getByTestId('state')).toHaveTextContent('12740.55|Transfer to Ava Johnson');
    expect(screen.getByText(/updated on the server/)).toBeInTheDocument();
  });

  it('changes nothing locally when the server rejects the transfer', async () => {
    api.transfer.mockRejectedValue(new Error('Amount exceeds the available demo balance.'));
    renderTransfer();
    await submitTransfer('100');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'exceeds the available demo balance',
    );
    expect(screen.getByTestId('state')).toHaveTextContent('12840.55|FreshMart Groceries');
  });

  it('waits for accounts and beneficiaries instead of rendering an empty form', async () => {
    renderTransfer();
    expect(screen.getByRole('status')).toHaveTextContent('Loading transfer details');
    expect(await screen.findByLabelText('Amount')).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /Ava Johnson/ })).toBeInTheDocument();
  });

  it('shows field-level errors linked to the amount input', async () => {
    renderTransfer();
    const amount = await screen.findByLabelText('Amount');
    fireEvent.click(screen.getByRole('button', { name: /review transfer/i }));
    expect(amount).toHaveAttribute('aria-invalid', 'true');
    expect(amount).toHaveAccessibleDescription(expect.stringContaining('Enter an amount'));
    expect(amount).toHaveFocus();
    fireEvent.change(amount, { target: { value: '12.345' } });
    fireEvent.click(screen.getByRole('button', { name: /review transfer/i }));
    expect(screen.getByRole('alert')).toHaveTextContent('Use up to two decimal places');
    fireEvent.change(amount, { target: { value: '999999' } });
    fireEvent.click(screen.getByRole('button', { name: /review transfer/i }));
    expect(screen.getByRole('alert')).toHaveTextContent('You have $12,728.55 available');
    expect(api.transfer).not.toHaveBeenCalled();
  });

  it('shows both account numbers in the same format on the review step', async () => {
    renderTransfer();
    await screen.findByLabelText('Amount');
    const from = fixtures.accounts[0];
    const to = fixtures.beneficiaries[0];
    expect(
      screen.getByRole('option', { name: `${from.name} ••${from.lastFour}` }),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '25' } });
    fireEvent.click(screen.getByRole('button', { name: /review transfer/i }));
    const review = (await screen.findByRole('heading', { name: 'Review transfer' })).closest(
      '.review-box',
    );
    const last4 = to.account.replace(/\D/g, '').slice(-4);
    expect(review).toHaveTextContent(`From${from.name} ••${from.lastFour}`);
    expect(review).toHaveTextContent(`To${to.name} ••${last4}`);
    expect(review).not.toHaveTextContent('••••');
  });

  it('moves focus to the heading of each new step', async () => {
    renderTransfer();
    fireEvent.change(await screen.findByLabelText('Amount'), { target: { value: '25' } });
    fireEvent.click(screen.getByRole('button', { name: /review transfer/i }));
    expect(screen.getByRole('heading', { name: 'Review transfer' })).toHaveFocus();
    expect(screen.getByText(/^Review$/).closest('li')).toHaveAttribute('aria-current', 'step');
    fireEvent.click(screen.getByRole('button', { name: /edit/i }));
    expect(screen.getByRole('heading', { name: 'Transfer details' })).toHaveFocus();
  });

  it('always shows the review step, even with an old stored "security: false" setting', async () => {
    // Before the switch was removed, a user could turn the review off. That stored value must
    // no longer skip it.
    window.localStorage.setItem(
      'finoraPreferences',
      JSON.stringify({ notifications: true, compact: false, security: false }),
    );
    renderTransfer();
    expect(await screen.findByText('Review')).toBeInTheDocument();
    expect(screen.queryByText(/Skipped/)).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '25' } });
    expect(screen.queryByRole('button', { name: /send .* now/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Review transfer' }));
    expect(await screen.findByRole('heading', { name: 'Review transfer' })).toBeInTheDocument();
    expect(api.transfer).not.toHaveBeenCalled();
  });

  it('preselects the beneficiary from the link on a beneficiary card', async () => {
    renderTransfer('/transfer?beneficiary=ben-2');
    const select = await screen.findByLabelText('Beneficiary');
    expect(select).toHaveValue('ben-2');
  });

  it('shows the recipient bank, arrival time and balance after on the review step', async () => {
    renderTransfer();
    fireEvent.change(await screen.findByLabelText('Amount'), { target: { value: '12.50' } });
    fireEvent.click(screen.getByRole('button', { name: /review transfer/i }));
    const review = screen.getByRole('heading', { name: 'Review transfer' }).closest('.review-box');
    const from = fixtures.accounts[0];
    const to = fixtures.beneficiaries[0];
    expect(review).toHaveTextContent(`Recipient bank${to.bank}`);
    expect(review).toHaveTextContent('Amount$12.50');
    expect(review).toHaveTextContent(
      to.bank === 'Finora Bank' ? 'ArrivesInstantly' : 'ArrivesWithin 1 business day',
    );
    const after = (Math.round((from.balance - 12.5) * 100) / 100).toLocaleString('en-US', {
      minimumFractionDigits: 2,
    });
    expect(review).toHaveTextContent(`Balance after transfer$${after}`);
  });

  it('says arrival is instant for a Finora Bank recipient', async () => {
    renderTransfer('/transfer?beneficiary=ben-2');
    fireEvent.change(await screen.findByLabelText('Amount'), { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: /review transfer/i }));
    const review = screen.getByRole('heading', { name: 'Review transfer' }).closest('.review-box');
    expect(review).toHaveTextContent('Recipient bankFinora Bank');
    expect(review).toHaveTextContent('ArrivesInstantly');
  });

  it('confirms what was sent, to whom, and the new balance from the server', async () => {
    api.transfer.mockResolvedValue({
      status: 'simulated',
      amount: 12.5,
      reference: 'DEMO-20261130-TRANSFER-E9F15C4C',
      account: { ...fixtures.accounts[0], balance: 12828.05, available: 12716.05 },
      transaction: { id: 'TX-DEMO-9', description: 'Transfer to Ava Johnson', amount: -12.5 },
    });
    renderTransfer();
    fireEvent.change(await screen.findByLabelText('Amount'), { target: { value: '12.50' } });
    fireEvent.change(screen.getByLabelText(/Note/), { target: { value: 'Lunch' } });
    fireEvent.click(screen.getByRole('button', { name: /review transfer/i }));
    fireEvent.click(await screen.findByRole('button', { name: /confirm demo transfer/i }));

    const heading = await screen.findByRole('heading', { name: '$12.50 sent to Ava Johnson' });
    expect(heading).toHaveFocus();
    const receipt = heading.closest('.transfer-success');
    expect(receipt).toHaveTextContent(`Recipient bank${fixtures.beneficiaries[0].bank}`);
    expect(receipt).toHaveTextContent('New balance$12,828.05');
    expect(receipt).toHaveTextContent('NoteLunch');
    expect(receipt).toHaveTextContent('ReferenceDEMO-20261130-TRANSFER-E9F15C4C');
    expect(receipt).toHaveTextContent('No money moved.');

    // Done is the main action; View transaction opens that transaction's details.
    const done = screen.getByRole('button', { name: 'Done' });
    expect(done).toHaveClass('btn-primary');
    expect(screen.getByRole('link', { name: 'View transaction' })).toHaveAttribute(
      'href',
      '/transactions?tx=TX-DEMO-9',
    );
    const again = screen.getByRole('button', { name: /make another transfer/i });
    expect(again).not.toHaveClass('btn-primary');
    fireEvent.click(again);
    expect(screen.getByLabelText('Amount')).toHaveValue('');
  });
});
