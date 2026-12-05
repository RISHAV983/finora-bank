import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Settings from './Settings';
import { AppProvider } from '../context/AppContext';
import { api } from '../services/api';
import { armSignedInApi } from '../test/apiMock';

vi.mock('../services/api', async (importOriginal) =>
  (await import('../test/apiMock')).withMockedApi(await importOriginal()),
);
beforeEach(() => armSignedInApi(api));
afterEach(() => window.localStorage.clear());

const renderSettings = () =>
  render(
    <MemoryRouter>
      <AppProvider>
        <Settings />
      </AppProvider>
    </MemoryRouter>,
  );

describe('Settings', () => {
  it('has no switch that turns off the payment review', () => {
    renderSettings();
    expect(screen.queryByText('Security confirmations')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /security confirmations/i })).toBeNull();
    // The only switches are Notifications and Compact transaction view.
    const switches = screen.getAllByRole('button', { name: /^(Enable|Disable) / });
    expect(switches.map((b) => b.getAttribute('aria-label'))).toEqual([
      'Disable notifications',
      'Enable compact transaction view',
    ]);
  });

  it('shows payment review as an always-on protection', () => {
    renderSettings();
    expect(
      screen.getByRole('heading', { name: 'Review before every payment' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Always on')).toBeInTheDocument();
    expect(screen.getByText(/can’t be turned off/)).toBeInTheDocument();
  });
});
