import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import PlannerTools from './PlannerTools';
import SolutionsCarousel from './SolutionsCarousel';
import HeroBanner, { DashboardAsk } from './HeroBanner';
import FraudBand from './FraudBand';
import AppPromo from './AppPromo';
import { AskBar, HelpSection } from './AskBar';

afterEach(() => vi.restoreAllMocks());

describe('dashboard sections', () => {
  it('recalculates the EMI as the sliders move and resets per tab', () => {
    render(<PlannerTools />);
    expect(screen.getByText('$534')).toBeInTheDocument(); // $25,000 · 10.25% · 5 years
    fireEvent.change(screen.getByLabelText('Loan tenure'), { target: { value: '7' } });
    expect(screen.getByText('$418')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /fixed deposit/i }));
    expect(screen.getByText('Your deposit will mature at')).toBeInTheDocument();
    expect(screen.getByText('$12,134')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /personal loan/i }));
    fireEvent.click(screen.getByRole('button', { name: /reset/i }));
    expect(screen.getByText('$534')).toBeInTheDocument();
  });

  it('clamps typed values to the allowed range', () => {
    render(<PlannerTools />);
    const rate = screen.getByLabelText('Interest rate (% per year)');
    fireEvent.change(rate, { target: { value: '99' } });
    fireEvent.blur(rate);
    expect(rate).toHaveValue(24);
  });

  it('moves between solution tabs with the arrow keys', () => {
    render(
      <MemoryRouter>
        <SolutionsCarousel />
      </MemoryRouter>,
    );
    const trending = screen.getByRole('tab', { name: 'Trending' });
    trending.focus();
    fireEvent.keyDown(trending, { key: 'ArrowRight' });
    const accounts = screen.getByRole('tab', { name: 'Accounts' });
    expect(accounts).toHaveAttribute('aria-selected', 'true');
    expect(accounts).toHaveFocus();
    // Each tab opens on its first card; a visitor's button says it needs a sign-in.
    expect(screen.getByRole('article', { name: /^1 of 3:/ })).not.toHaveAttribute('aria-hidden');
    expect(screen.getByRole('link', { name: 'Sign in to view accounts' })).toHaveAttribute(
      'href',
      '/accounts',
    );
  });

  it('opens the carousel on its first card, not the middle one', () => {
    render(
      <MemoryRouter>
        <SolutionsCarousel />
      </MemoryRouter>,
    );
    const dots = screen.getAllByRole('button', { name: /^Show card/ });
    expect(dots[0]).toHaveAttribute('aria-current', 'true');
    // The cards loop: Previous from the first card goes to the last, Next comes back round.
    fireEvent.click(screen.getByRole('button', { name: 'Previous card' }));
    expect(dots[dots.length - 1]).toHaveAttribute('aria-current', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Next card' }));
    expect(dots[0]).toHaveAttribute('aria-current', 'true');
  });

  it('places the previous and next cards either side of the current one', () => {
    const { container } = render(
      <MemoryRouter>
        <SolutionsCarousel />
      </MemoryRouter>,
    );
    const panel = container.querySelector('[role="tabpanel"]:not([hidden])');
    const offsets = [...panel.querySelectorAll('.promo-card')].map((card) =>
      card.style.getPropertyValue('--offset'),
    );
    expect(offsets).toEqual(['0', '1', '-1']);
    // The next card peeks in on the right; the previous one is hidden, not a half-empty sliver.
    const cards = [...panel.querySelectorAll('.promo-card')];
    expect(cards[1]).not.toHaveClass('is-before');
    expect(cards[2]).toHaveClass('is-before');
  });

  it('shows all three cards side by side on desktop, with no carousel controls', () => {
    const original = window.matchMedia;
    window.matchMedia = (query) => ({
      matches: query === '(min-width: 1051px)',
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    });
    try {
      const { container } = render(
        <MemoryRouter>
          <SolutionsCarousel />
        </MemoryRouter>,
      );
      const panel = container.querySelector('[role="tabpanel"]:not([hidden])');
      expect(panel).toHaveClass('solutions-grid');
      expect(panel).not.toHaveAttribute('aria-roledescription');
      const cards = [...panel.querySelectorAll('.promo-card')];
      expect(cards).toHaveLength(3);
      for (const card of cards) {
        expect(card).toHaveClass('is-active');
        expect(card).not.toHaveAttribute('aria-hidden');
        expect(card).not.toHaveAttribute('inert');
      }
      expect(screen.queryByRole('button', { name: 'Next card' })).toBeNull();
      expect(screen.queryByRole('button', { name: /^Show card/ })).toBeNull();
      // Every card's button is usable, and a tab shows its own three cards.
      expect(screen.getByRole('link', { name: 'Sign in to send money' })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Sign in to pay a bill' })).toBeInTheDocument();
      fireEvent.click(screen.getByRole('tab', { name: 'Cards' }));
      const cardsPanel = container.querySelector('[role="tabpanel"]:not([hidden])');
      expect([...cardsPanel.querySelectorAll('h3')].map((h) => h.textContent)).toEqual([
        'Freeze a card in one tap',
        'Keep an eye on your limits',
        'Card alerts as they happen',
      ]);
    } finally {
      window.matchMedia = original;
    }
  });

  it('shows the app section chips in four colours', () => {
    render(
      <MemoryRouter>
        <AppPromo />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: 'Finora web app' })).toHaveClass('chip-outline');
    expect(screen.getByRole('link', { name: 'Activity' })).toHaveClass('chip-peach');
    expect(screen.getByRole('button', { name: 'Ask Finora' })).toHaveClass('chip-green');
    expect(screen.getByRole('link', { name: 'View more' })).toHaveClass('chip-solid');
    expect(screen.getByText(/sign in or explore the demo to open these/i)).toBeInTheDocument();
  });

  it('sends the typed question to the assistant', () => {
    const listener = vi.fn();
    window.addEventListener('open-chat', listener);
    render(<AskBar />);
    fireEvent.change(screen.getByLabelText('Ask Finora a question'), {
      target: { value: 'What is my current balance?' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send to Ask Finora' }));
    expect(listener.mock.calls[0][0].detail).toEqual({ message: 'What is my current balance?' });
    window.removeEventListener('open-chat', listener);
  });

  it('keeps the page header to the greeting and title: no links, no Ask bar, no illustration', () => {
    const { container } = render(
      <MemoryRouter>
        <HeroBanner greeting="Good morning, Sam" />
      </MemoryRouter>,
    );
    expect(screen.getByText('Good morning, Sam')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Your financial snapshot' }),
    ).toBeInTheDocument();
    // Sending money is a quick action and Ask Finora sits under the balance, so the header
    // repeats neither; Accounts, Cards and Activity live in the main navigation.
    expect(screen.queryAllByRole('link')).toHaveLength(0);
    expect(screen.queryByLabelText('Ask Finora a question')).not.toBeInTheDocument();
    expect(screen.queryByText('I want to')).not.toBeInTheDocument();
    expect(container.querySelector('svg.hero-art')).not.toBeInTheDocument();
  });

  it('gives the dashboard Ask Finora its own labelled section with the shared bar', () => {
    render(<DashboardAsk />);
    const section = screen.getByRole('region', { name: 'Have a question?' });
    expect(section).toContainElement(screen.getByLabelText('Ask Finora a question'));
    expect(screen.getByLabelText('Ask Finora a question').closest('form')).toHaveClass('ask-bar');
  });

  it('expands the security checklist', () => {
    render(
      <MemoryRouter>
        <FraudBand />
      </MemoryRouter>,
    );
    const toggle = screen.getByRole('button', { name: 'Security checklist' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getAllByRole('listitem')).toHaveLength(5);
  });

  it('makes the issue box the same Ask Finora control as the dashboard bar', () => {
    const listener = vi.fn();
    window.addEventListener('open-chat', listener);
    render(
      <MemoryRouter>
        <HelpSection />
      </MemoryRouter>,
    );
    const box = screen.getByLabelText('Tell us about your issue');
    expect(box.closest('form')).toHaveClass('ask-bar');
    expect(box.closest('form')).toHaveTextContent('AskFinora');
    fireEvent.change(box, { target: { value: 'My card is lost' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send to Ask Finora' }));
    expect(listener.mock.calls[0][0].detail).toEqual({ message: 'My card is lost' });
    // An empty submit opens the chat without sending anything, exactly like the bar.
    fireEvent.click(screen.getByRole('button', { name: 'Send to Ask Finora' }));
    expect(listener.mock.calls[1][0].detail).toEqual({ message: '' });
    window.removeEventListener('open-chat', listener);
  });

  it('keeps every service entry a link to a real screen, not another way into the chat', () => {
    render(
      <MemoryRouter>
        <HelpSection />
      </MemoryRouter>,
    );
    const grid = document.querySelector('.service-grid');
    expect(grid.querySelectorAll('button')).toHaveLength(0);
    expect(grid.querySelectorAll('a').length).toBe(16);
  });
});
