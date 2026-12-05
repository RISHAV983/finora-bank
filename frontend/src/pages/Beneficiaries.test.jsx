import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Beneficiaries from './Beneficiaries';
import { AppProvider } from '../context/AppContext';
import { api } from '../services/api';
import { armSignedInApi } from '../test/apiMock';

vi.mock('../services/api', async (importOriginal) =>
  (await import('../test/apiMock')).withMockedApi(await importOriginal()),
);

beforeEach(() => {
  armSignedInApi(api);
  // restoreMocks (vite.config.js) clears implementations before every test, so arm them here.
  api.createBeneficiary.mockImplementation(async ({ name, bank, lastFour }) => ({
    id: 'ben-server01',
    name,
    bank,
    account: `•••• ${lastFour}`,
  }));
  api.updateBeneficiary.mockImplementation(async (id, { name, bank, lastFour }) => ({
    id,
    name,
    bank,
    account: `•••• ${lastFour}`,
  }));
});
afterEach(() => window.localStorage.clear());

function fillForm({ name = 'Taylor Reed', bank = 'Example Bank', lastFour = '2048' } = {}) {
  fireEvent.change(screen.getByLabelText('Recipient name'), { target: { value: name } });
  fireEvent.change(screen.getByLabelText('Bank name'), { target: { value: bank } });
  fireEvent.change(screen.getByLabelText('Last four digits of demo account'), {
    target: { value: lastFour },
  });
}

// Beneficiaries come from the API, so wait for the first list before interacting with the page.
async function renderLoaded() {
  render(
    <MemoryRouter>
      <AppProvider>
        <Beneficiaries />
      </AppProvider>
    </MemoryRouter>,
  );
  await screen.findByText('Ava Johnson');
}

describe('Beneficiaries', () => {
  it('adds a beneficiary using only the last four demo account digits', async () => {
    await renderLoaded();
    fireEvent.click(screen.getByRole('button', { name: 'Add beneficiary' }));
    fillForm();
    fireEvent.click(screen.getByRole('button', { name: 'Save demo details' }));
    expect(await screen.findByText('Taylor Reed')).toBeInTheDocument();
    expect(screen.getByText('••2048')).toBeInTheDocument();
    expect(api.createBeneficiary).toHaveBeenCalledWith({
      name: 'Taylor Reed',
      bank: 'Example Bank',
      lastFour: '2048',
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('rejects account suffixes that are not four digits', async () => {
    await renderLoaded();
    fireEvent.click(screen.getByRole('button', { name: 'Add beneficiary' }));
    fillForm({ lastFour: '12' });
    fireEvent.click(screen.getByRole('button', { name: 'Save demo details' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('last four digits');
    expect(api.createBeneficiary).not.toHaveBeenCalled();
  });

  it('keeps the form open and explains the problem when the server rejects the save', async () => {
    api.createBeneficiary.mockRejectedValue(new Error('You can save up to 50 demo beneficiaries.'));
    await renderLoaded();
    fireEvent.click(screen.getByRole('button', { name: 'Add beneficiary' }));
    fillForm();
    fireEvent.click(screen.getByRole('button', { name: 'Save demo details' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('up to 50');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.queryByText('Taylor Reed')).not.toBeInTheDocument();
  });

  it('edits an existing beneficiary through the API', async () => {
    await renderLoaded();
    fireEvent.click(screen.getByRole('button', { name: 'More actions for Ava Johnson' }));
    fireEvent.click(screen.getByRole('button', { name: 'Edit details' }));
    fillForm({ name: 'Ava Renamed', bank: 'Northstar Bank', lastFour: '7732' });
    fireEvent.click(screen.getByRole('button', { name: 'Save demo details' }));
    expect(await screen.findByText('Ava Renamed')).toBeInTheDocument();
    expect(api.updateBeneficiary).toHaveBeenCalledWith('ben-1', {
      name: 'Ava Renamed',
      bank: 'Northstar Bank',
      lastFour: '7732',
    });
  });

  it('keeps keyboard focus inside the dialog and returns it to the opener on close', async () => {
    await renderLoaded();
    const opener = screen.getByRole('button', { name: 'Add beneficiary' });
    opener.focus();
    fireEvent.click(opener);
    const dialog = screen.getByRole('dialog');
    const save = screen.getByRole('button', { name: 'Save demo details' });
    save.focus();
    fireEvent.keyDown(window, { key: 'Tab' });
    expect(screen.getByRole('button', { name: 'Close beneficiary form' })).toHaveFocus();
    fireEvent.keyDown(window, { key: 'Tab', shiftKey: true });
    expect(save).toHaveFocus();
    expect(dialog).toContainElement(document.activeElement);
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(opener).toHaveFocus();
  });

  it('keeps Edit details in a ⋯ menu that closes on Escape and hands focus back', async () => {
    await renderLoaded();
    expect(screen.queryByRole('button', { name: 'Edit details' })).not.toBeInTheDocument();
    const more = screen.getByRole('button', { name: 'More actions for Ava Johnson' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(more);
    expect(more).toHaveAttribute('aria-expanded', 'true');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    expect(more).toHaveFocus();

    fireEvent.click(more);
    fireEvent.click(screen.getByRole('button', { name: 'Edit details' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(more).toHaveFocus();
  });

  it('offers to send money to each beneficiary', async () => {
    await renderLoaded();
    expect(screen.getByRole('link', { name: 'Send money to Ava Johnson' })).toHaveAttribute(
      'href',
      '/transfer?beneficiary=ben-1',
    );
  });
});

describe('Beneficiaries with none saved', () => {
  it('shows an empty state whose button opens the add form', async () => {
    armSignedInApi(api, { beneficiaries: [] });
    render(
      <MemoryRouter>
        <AppProvider>
          <Beneficiaries />
        </AppProvider>
      </MemoryRouter>,
    );
    expect(await screen.findByText('No beneficiaries yet')).toBeInTheDocument();
    const addButtons = screen.getAllByRole('button', { name: /add beneficiary/i });
    expect(addButtons).toHaveLength(2); // the page action and the empty state's next step
    fireEvent.click(addButtons[1]);
    expect(await screen.findByLabelText('Recipient name')).toBeInTheDocument();
  });
});
