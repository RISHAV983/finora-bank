import { useRef, useState } from 'react';
import { SignInLink } from '../UI';
import { DESKTOP_QUERY, useMediaQuery } from '../../hooks/useMediaQuery';
import {
  Bell,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Landmark,
  Lock,
  LockKeyhole,
  ReceiptText,
  Search,
  Send,
  ShieldCheck,
  Users,
  Wallet,
} from 'lucide-react';

// Every card opens a real screen in the app. Tones map to the existing palette tokens.
const TABS = [
  {
    id: 'trending',
    label: 'Trending',
    cards: [
      {
        title: 'Instant demo transfers',
        text: 'Send money to a saved payee in three quick steps, with a review before anything moves.',
        cta: 'Send money',
        to: '/transfer',
        tone: 'sun',
        Icon: Send,
      },
      {
        title: 'Never miss a due date',
        text: 'See upcoming bills on your dashboard and pay them in a couple of taps.',
        cta: 'Pay a bill',
        to: '/bills',
        tone: 'sky',
        Icon: ReceiptText,
      },
      {
        title: 'Stay one step ahead of fraud',
        text: 'Every payment is reviewed before it is sent. Keep security alerts switched on.',
        cta: 'Review security',
        to: '/settings',
        tone: 'mist',
        Icon: ShieldCheck,
      },
    ],
  },
  {
    id: 'accounts',
    label: 'Accounts',
    cards: [
      {
        title: 'Every account in one place',
        text: 'Check balances and available funds for checking and savings side by side.',
        cta: 'View accounts',
        to: '/accounts',
        tone: 'sky',
        Icon: Wallet,
      },
      {
        title: 'Find any transaction fast',
        text: 'Search by name or reference, then filter by type, category or date.',
        cta: 'Search activity',
        to: '/transactions',
        tone: 'aqua',
        Icon: Search,
      },
      {
        title: 'Account details on demand',
        text: 'Open an account to see its type, number ending and recent activity.',
        cta: 'See details',
        to: '/accounts',
        tone: 'sun',
        Icon: Landmark,
      },
    ],
  },
  {
    id: 'payments',
    label: 'Payments',
    cards: [
      {
        title: 'Transfers with a safety check',
        text: 'Pick an account and a payee, review the details, then confirm.',
        cta: 'Send money',
        to: '/transfer',
        tone: 'sun',
        Icon: Send,
      },
      {
        title: 'Save the people you pay',
        text: 'Add a payee once with just the last four digits, then send money in seconds.',
        cta: 'Manage payees',
        to: '/beneficiaries',
        tone: 'aqua',
        Icon: Users,
      },
      {
        title: 'Utility bills, sorted',
        text: 'Electricity, internet, mobile, water and insurance from any of your accounts.',
        cta: 'Pay a bill',
        to: '/bills',
        tone: 'sky',
        Icon: ReceiptText,
      },
    ],
  },
  {
    id: 'cards',
    label: 'Cards',
    cards: [
      {
        title: 'Freeze a card in one tap',
        text: 'Lost your card? Freeze it instantly and undo just as quickly if you find it.',
        cta: 'Manage cards',
        to: '/cards',
        tone: 'sun',
        Icon: Lock,
      },
      {
        title: 'Keep an eye on your limits',
        text: 'See how much of each card limit you have used and what is still available.',
        cta: 'Check limits',
        to: '/cards',
        tone: 'sky',
        Icon: CreditCard,
      },
      {
        title: 'Card alerts as they happen',
        text: 'Card and security alerts arrive in your notifications, ready to review.',
        cta: 'View alerts',
        to: '/notifications',
        tone: 'mist',
        Icon: Bell,
      },
    ],
  },
  {
    id: 'security',
    label: 'Security',
    cards: [
      {
        title: 'Review before you pay',
        text: 'Every transfer and bill payment has a review step before anything is sent.',
        cta: 'Review security',
        to: '/settings',
        tone: 'sky',
        Icon: ShieldCheck,
      },
      {
        title: 'Alerts that matter',
        text: 'Security checks and upcoming payments, all in your notifications.',
        cta: 'View alerts',
        to: '/notifications',
        tone: 'sun',
        Icon: Bell,
      },
      {
        title: 'Your data stays fictional',
        text: 'No real accounts, cards or IDs are ever collected by this portfolio demo.',
        cta: 'See your profile',
        to: '/profile',
        tone: 'mist',
        Icon: LockKeyhole,
      },
    ],
  },
];

/** A card's place relative to the current one: 0 = centre, -1 = left, 1 = right (looping). */
function loopOffset(index, current, total) {
  const ahead = (index - current + total) % total;
  return ahead > total / 2 ? ahead - total : ahead;
}

/**
 * One card. In the carousel (`offset` given) only the current card is active; the next one peeks
 * in on the right as a cue to swipe, and the previous one is hidden (`is-before`), so no
 * half-empty card ever shows on the left. On desktop every card is shown and active.
 */
function PromoCard({ card, index, total, active, offset }) {
  const { title, text, cta, to, tone, Icon } = card;
  const inCarousel = offset !== undefined;
  return (
    <article
      className={`promo-card tone-${tone}${active ? ' is-active' : ''}${
        inCarousel && offset < 0 ? ' is-before' : ''
      }`}
      style={inCarousel ? { '--offset': offset } : undefined}
      aria-roledescription={inCarousel ? 'slide' : undefined}
      aria-label={inCarousel ? `${index + 1} of ${total}: ${title}` : title}
      aria-hidden={active ? undefined : true}
      {...(active ? {} : { inert: 'true' })}
    >
      <div className="promo-copy">
        <h3>{title}</h3>
        <p>{text}</p>
        <SignInLink
          className="btn btn-primary promo-cta"
          to={to}
          tabIndex={active ? undefined : -1}
        >
          {cta}
        </SignInLink>
      </div>
      <div className="promo-art" aria-hidden="true">
        <span className="promo-ring" />
        <Icon size={64} strokeWidth={1.6} />
      </div>
    </article>
  );
}

/**
 * "Banking solutions tailor-made for you": tabs of three cards each. Desktop has room for all
 * three, so they sit side by side, complete and clickable, with no arrows or dots (nothing is
 * hidden). Phones and tablets get a carousel: the current card, with the next one peeking in.
 */
export default function SolutionsCarousel() {
  const showAll = useMediaQuery(DESKTOP_QUERY);
  const [tab, setTab] = useState(0);
  // Every tab opens on its first card.
  const [slide, setSlide] = useState(0);
  const tabRefs = useRef([]);

  function selectTab(next) {
    const index = (next + TABS.length) % TABS.length;
    setTab(index);
    setSlide(0);
    tabRefs.current[index]?.focus();
  }
  function onTabKey(event) {
    const moves = { ArrowRight: tab + 1, ArrowLeft: tab - 1, Home: 0, End: TABS.length - 1 };
    if (event.key in moves) {
      event.preventDefault();
      selectTab(moves[event.key]);
    }
  }

  return (
    <section className="solutions" aria-labelledby="solutions-title">
      <h2 id="solutions-title">Banking solutions tailor-made for you</h2>
      <div className="solutions-tabs" role="tablist" aria-label="Solution categories">
        {TABS.map((item, index) => (
          <button
            key={item.id}
            ref={(node) => {
              tabRefs.current[index] = node;
            }}
            type="button"
            role="tab"
            id={`solutions-tab-${item.id}`}
            aria-selected={tab === index}
            aria-controls={`solutions-panel-${item.id}`}
            tabIndex={tab === index ? 0 : -1}
            onClick={() => selectTab(index)}
            onKeyDown={onTabKey}
          >
            {item.label}
          </button>
        ))}
      </div>
      {TABS.map((item, index) =>
        showAll ? (
          <div
            key={item.id}
            role="tabpanel"
            id={`solutions-panel-${item.id}`}
            aria-labelledby={`solutions-tab-${item.id}`}
            hidden={tab !== index}
            className="solutions-grid"
          >
            {item.cards.map((card, cardIndex) => (
              <PromoCard
                key={card.title}
                card={card}
                index={cardIndex}
                total={item.cards.length}
                active={tab === index}
              />
            ))}
          </div>
        ) : (
          <div
            key={item.id}
            role="tabpanel"
            id={`solutions-panel-${item.id}`}
            aria-labelledby={`solutions-tab-${item.id}`}
            hidden={tab !== index}
            className="carousel"
            aria-roledescription="carousel"
          >
            <div className="carousel-viewport">
              {/* The current card on the left, the next one peeking in on the right. The cards
                loop, so there is always a next card to peek. */}
              <div className="carousel-track">
                {item.cards.map((card, cardIndex) => (
                  <PromoCard
                    key={card.title}
                    card={card}
                    index={cardIndex}
                    total={item.cards.length}
                    active={tab === index && slide === cardIndex}
                    offset={loopOffset(cardIndex, slide, item.cards.length)}
                  />
                ))}
              </div>
            </div>
            <div className="carousel-controls">
              <button
                type="button"
                className="carousel-arrow"
                onClick={() => setSlide((s) => (s - 1 + item.cards.length) % item.cards.length)}
                aria-label="Previous card"
              >
                <ChevronLeft size={18} aria-hidden="true" />
              </button>
              {item.cards.map((card, cardIndex) => (
                <button
                  key={card.title}
                  type="button"
                  className="carousel-dot"
                  onClick={() => setSlide(cardIndex)}
                  aria-label={`Show card ${cardIndex + 1}: ${card.title}`}
                  aria-current={slide === cardIndex ? 'true' : undefined}
                />
              ))}
              <button
                type="button"
                className="carousel-arrow"
                onClick={() => setSlide((s) => (s + 1) % item.cards.length)}
                aria-label="Next card"
              >
                <ChevronRight size={18} aria-hidden="true" />
              </button>
            </div>
          </div>
        ),
      )}
    </section>
  );
}
