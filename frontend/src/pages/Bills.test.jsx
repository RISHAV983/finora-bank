import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Bills from './Bills';
import { AppProvider } from '../context/AppContext';
import { api } from '../services/api';
import { armSignedInApi, fixtures } from '../test/apiMock';

vi.mock('../services/api', async (importOriginal) =>
  (await import('../test/apiMock')).withMockedApi(await importOriginal()),
);
beforeEach(() => {
  armSignedInApi(api);
  api.billPayment.mockResolvedValue({
    status: 'simulated',
    reference: 'DEMO-BILL-1',
    account: fixtures.accounts[1],
    transaction: { id: 'TX-DEMO-9', description: 'CloudStream Internet bill', amount: -59.99 },
  });
});
afterEach(() => window.localStorage.clear());

const renderBills = (path = '/bills') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <AppProvider>
        <Bills />
      </AppProvider>
    </MemoryRouter>,
  );

describe('Bills', () => {
  it('preselects the provider named in the link and pays from the chosen account', async () => {
    renderBills('/bills?provider=CloudStream%20Internet');
    const provider = await screen.findByLabelText('Provider');
    expect(provider.selectedOptions[0]).toHaveTextContent('CloudStream Internet');
    expect(screen.getByLabelText('Amount')).toHaveValue('59.99');
    fireEvent.change(screen.getByLabelText('Pay from'), { target: { value: 'SAV-002' } });
    fireEvent.click(screen.getByRole('button', { name: /review payment/i }));
    fireEvent.click(await screen.findByRole('button', { name: /confirm demo payment/i }));
    expect(await screen.findByRole('heading', { name: 'Bill payment simulated' })).toHaveFocus();
    expect(api.billPayment).toHaveBeenCalledWith(
      expect.objectContaining({ provider: 'CloudStream Internet', sourceAccount: 'SAV-002' }),
    );
    expect(screen.getByRole('link', { name: 'View transaction' })).toHaveAttribute(
      'href',
      '/transactions?search=TX-DEMO-9',
    );
  });

  it('flags an empty customer number on the field itself', async () => {
    renderBills();
    const customer = await screen.findByLabelText('Customer / account number');
    fireEvent.change(customer, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /review payment/i }));
    expect(customer).toHaveAttribute('aria-invalid', 'true');
    expect(customer).toHaveAccessibleDescription(
      expect.stringContaining('Enter the customer or account number'),
    );
    expect(api.billPayment).not.toHaveBeenCalled();
  });
});
