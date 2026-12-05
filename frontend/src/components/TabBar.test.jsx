import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import TabBar from './TabBar';
import Chatbot from './Chatbot';
import { api } from '../services/api';

vi.mock('../services/api', () => ({
  api: {
    chat: vi.fn(),
    chatStream: vi.fn(),
    conversations: vi.fn(),
    createConversation: vi.fn(),
    conversationMessages: vi.fn(),
    deleteConversation: vi.fn(),
  },
}));

beforeEach(() => {
  api.conversations.mockResolvedValue([]);
});

const renderBar = (path = '/dashboard', extra = null) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <TabBar />
      <Chatbot />
      {extra}
    </MemoryRouter>,
  );

describe('TabBar', () => {
  it('links to the main screens and marks the current one', () => {
    renderBar('/transactions');
    const bar = screen.getByRole('navigation', { name: 'Quick navigation' });
    expect(bar).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/dashboard');
    expect(screen.getByRole('link', { name: 'Activity' })).toHaveClass('active');
    expect(screen.getByRole('link', { name: 'Transfer' })).toHaveAttribute('href', '/transfer');
    expect(screen.getByRole('button', { name: 'More' })).toBeInTheDocument();
  });

  it('opens More with only the sections that have no tab, and closes it on Escape', () => {
    renderBar('/dashboard');
    const more = screen.getByRole('button', { name: 'More' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(more);
    expect(more).toHaveAttribute('aria-expanded', 'true');
    const panel = screen.getByRole('heading', { name: 'More sections' }).parentElement;
    const names = [...panel.querySelectorAll('a')].map((a) => a.textContent);
    expect(names).toEqual([
      'Accounts',
      'Bill payments',
      'Beneficiaries',
      'Cards',
      'Notifications',
      'Profile',
      'Settings',
    ]);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    expect(more).toHaveFocus();
  });

  it('gives every page exactly one place in the bar, with More open', () => {
    renderBar('/dashboard');
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    const bar = screen.getByRole('navigation', { name: 'Quick navigation' });
    const hrefs = [...bar.querySelectorAll('a')].map((a) => a.getAttribute('href'));
    expect(hrefs.length).toBe(new Set(hrefs).size);
    expect(hrefs).toEqual(expect.arrayContaining(['/dashboard', '/transactions', '/transfer']));
  });

  it('highlights nothing in More on a tab page, and the current page on a More page', () => {
    renderBar('/dashboard');
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    const panel = screen.getByRole('heading', { name: 'More sections' }).parentElement;
    expect(panel.querySelectorAll('a.active')).toHaveLength(0);
    fireEvent.keyDown(document, { key: 'Escape' });

    renderBar('/cards');
    const more = screen.getAllByRole('button', { name: 'More' }).at(-1);
    fireEvent.click(more);
    const cardsPanel = screen
      .getAllByRole('heading', { name: 'More sections' })
      .at(-1).parentElement;
    expect([...cardsPanel.querySelectorAll('a.active')].map((a) => a.textContent)).toEqual([
      'Cards',
    ]);
  });

  it('marks More as current on a page that has no tab of its own', () => {
    renderBar('/beneficiaries');
    expect(screen.getByRole('button', { name: 'More' })).toHaveClass('active');
  });

  it('opens and closes the assistant from its tab, which reflects the state', async () => {
    renderBar();
    // The floating launcher and the tab share the name "Ask Finora"; the tab is the bar's.
    const bar = screen.getByRole('navigation', { name: 'Quick navigation' });
    const tab = () => within(bar).getByRole('button', { name: 'Ask Finora' });
    expect(tab()).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(tab());
    expect(await screen.findByRole('region', { name: 'Ask Finora' })).toBeInTheDocument();
    expect(tab()).toHaveAttribute('aria-expanded', 'true');
    expect(tab()).toHaveAccessibleName('Ask Finora');
    fireEvent.click(tab());
    expect(screen.queryByRole('region', { name: 'Ask Finora' })).not.toBeInTheDocument();
    expect(tab()).toHaveAttribute('aria-expanded', 'false');
  });

  it('steps aside while a page form field has focus, but not for the chat box', async () => {
    renderBar('/transfer', <input aria-label="Amount" />);
    const bar = screen.getByRole('navigation', { name: 'Quick navigation' });
    act(() => screen.getByLabelText('Amount').focus());
    expect(bar).toHaveClass('is-typing');
    act(() => screen.getByLabelText('Amount').blur());
    expect(bar).not.toHaveClass('is-typing');

    fireEvent.click(within(bar).getByRole('button', { name: 'Ask Finora' }));
    const chatInput = await screen.findByLabelText('Message assistant');
    act(() => chatInput.focus());
    expect(bar).not.toHaveClass('is-typing');
  });

  it('is removed while the navigation drawer is open', () => {
    render(
      <MemoryRouter>
        <TabBar hidden />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('navigation', { name: 'Quick navigation' })).not.toBeInTheDocument();
  });
});
