import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Cards from './Cards';
import { AppProvider } from '../context/AppContext';
import { Toaster } from '../components/UI';
import { api } from '../services/api';
import { armSignedInApi, fixtures } from '../test/apiMock';

vi.mock('../services/api', async (importOriginal) =>
  (await import('../test/apiMock')).withMockedApi(await importOriginal()),
);
beforeEach(() => armSignedInApi(api));
afterEach(() => window.localStorage.clear());

const renderCards = () =>
  render(
    <AppProvider>
      <Cards />
    </AppProvider>,
  );

describe('Cards', () => {
  it('freezes the card through the API and shows the status the server returned', async () => {
    api.updateCard.mockResolvedValue({ ...fixtures.cards[0], frozen: true, status: 'Frozen' });
    renderCards();
    screen.getByRole('status');
    screen.getByText(/Loading cards/);
    (await screen.findByRole('button', { name: /freeze demo card/i })).click();
    expect(await screen.findByRole('button', { name: /unfreeze demo card/i })).toBeInTheDocument();
    expect(api.updateCard).toHaveBeenCalledWith('card-1', true);
    expect(screen.getByText('Frozen')).toBeInTheDocument();
  });

  it('keeps the card as it was and explains the problem when the server refuses', async () => {
    api.updateCard.mockRejectedValue(new Error('Card not found.'));
    renderCards();
    (await screen.findByRole('button', { name: /freeze demo card/i })).click();
    expect(await screen.findByRole('alert')).toHaveTextContent('Card not found.');
    expect(screen.getByRole('button', { name: /^freeze demo card/i })).toBeEnabled();
  });

  it('reads the frozen state from the server on load, so a reload cannot undo it', async () => {
    armSignedInApi(api, { cards: [{ ...fixtures.cards[0], frozen: true, status: 'Frozen' }] });
    renderCards();
    expect(await screen.findByRole('button', { name: /unfreeze demo card/i })).toBeInTheDocument();
    await waitFor(() => expect(api.cards).toHaveBeenCalledTimes(1));
  });

  it('confirms a freeze with a message that can undo it', async () => {
    api.updateCard.mockImplementation(async (id, frozen) => ({
      ...fixtures.cards[0],
      frozen,
      status: frozen ? 'Frozen' : 'Active',
    }));
    render(
      <AppProvider>
        <Cards />
        <Toaster />
      </AppProvider>,
    );
    fireEvent.click(await screen.findByRole('button', { name: /freeze demo card/i }));
    const toast = await screen.findByRole('status');
    expect(toast).toHaveTextContent('Finora Platinum frozen. New payments are blocked.');
    expect(screen.getByText('Card frozen: new payments are blocked')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(await screen.findByRole('button', { name: /^freeze demo card/i })).toBeInTheDocument();
    expect(api.updateCard).toHaveBeenLastCalledWith('card-1', false);
    expect(await screen.findByRole('status')).toHaveTextContent('Finora Platinum unfrozen.');
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
  });

  it('fills the limit bar with the available amount, matching the big number', async () => {
    renderCards();
    const card = fixtures.cards[0];
    const available = card.limit - card.spent;
    const meter = (await screen.findAllByRole('meter'))[0];
    expect(meter).toHaveAccessibleName('Available limit');
    expect(meter).toHaveAttribute('aria-valuenow', String(available));
    expect(meter).toHaveAttribute('aria-valuemax', String(card.limit));
    const share = (available / card.limit) * 100;
    expect(meter.querySelector('i').style.width).toBe(`${share}%`);
    const caption = meter.nextElementSibling;
    expect(caption).toHaveTextContent(`${Math.round(share)}% of $8,000.00 available`);
    expect(caption).toHaveTextContent('$1,840.25 used');
  });
});
