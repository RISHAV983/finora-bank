import { AskBar } from './AskBar';
import { useAssistantStatus } from '../../services/assistantStatus';

/** Decorative illustration: two overlapping demo cards and coins. Original artwork. */
export function HeroArt() {
  return (
    <svg className="hero-art" viewBox="0 0 360 300" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="hero-card-front" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#003a6e" />
          <stop offset="1" stopColor="#0a6cc2" />
        </linearGradient>
        <linearGradient id="hero-coin" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffe38a" />
          <stop offset="1" stopColor="#f2a900" />
        </linearGradient>
      </defs>
      <circle cx="190" cy="150" r="128" fill="#fff" opacity="0.28" />
      <circle cx="190" cy="150" r="92" fill="#fff" opacity="0.22" />
      <g transform="rotate(-12 180 140)">
        <rect x="70" y="70" width="220" height="136" rx="16" fill="#fff" />
        <rect x="70" y="100" width="220" height="24" fill="#e8f1fa" />
        <rect x="92" y="150" width="70" height="10" rx="5" fill="#c3d3e8" />
      </g>
      <g transform="rotate(6 200 170)">
        <rect x="96" y="108" width="224" height="140" rx="16" fill="url(#hero-card-front)" />
        <text
          x="118"
          y="140"
          fill="#fff"
          fontFamily="Inter, sans-serif"
          fontSize="15"
          fontWeight="900"
          letterSpacing="2"
        >
          FINORA
        </text>
        <rect x="118" y="160" width="34" height="26" rx="5" fill="#fcc434" />
        <rect x="118" y="206" width="120" height="8" rx="4" fill="#fff" opacity="0.7" />
        <rect x="118" y="222" width="70" height="8" rx="4" fill="#fff" opacity="0.45" />
        <circle cx="282" cy="218" r="13" fill="#fff" opacity="0.35" />
        <circle cx="296" cy="218" r="13" fill="#fff" opacity="0.55" />
      </g>
      <g>
        <ellipse cx="300" cy="262" rx="34" ry="10" fill="#c98a00" />
        <rect x="266" y="236" width="68" height="26" fill="#e5a400" />
        <ellipse cx="300" cy="236" rx="34" ry="10" fill="url(#hero-coin)" />
        <ellipse cx="300" cy="218" rx="34" ry="10" fill="#c98a00" />
        <rect x="266" y="206" width="68" height="12" fill="#e5a400" />
        <ellipse cx="300" cy="206" rx="34" ry="10" fill="url(#hero-coin)" />
        <text
          x="300"
          y="211"
          textAnchor="middle"
          fill="#7a5200"
          fontFamily="Inter, sans-serif"
          fontSize="13"
          fontWeight="900"
        >
          $
        </text>
      </g>
      <g fill="#fff">
        <path d="M58 64l5 13 13 5-13 5-5 13-5-13-13-5 13-5z" opacity="0.9" />
        <path d="M318 70l3 8 8 3-8 3-3 8-3-8-8-3 8-3z" opacity="0.8" />
        <path d="M44 214l3 8 8 3-8 3-3 8-3-8-8-3 8-3z" opacity="0.7" />
      </g>
    </svg>
  );
}

/**
 * Dashboard page header: greeting and page title only, with no card around it, so the balance
 * card right below is the first block on the screen. The Ask Finora bar sits under the balance
 * and quick actions (DashboardAsk), because "how much do I have?" comes before questions.
 * (HeroArt above is still used by the public landing page.)
 */
export default function HeroBanner({ greeting }) {
  return (
    <header className="hero-strip">
      <span className="hero-eyebrow">{greeting}</span>
      <h1>Your financial snapshot</h1>
    </header>
  );
}

/**
 * The dashboard's Ask Finora entry, placed below the balance and quick actions. One short line
 * says what it is for; the bar itself is the shared AskBar, so it behaves exactly as before.
 */
export function DashboardAsk() {
  // While the assistant is offline the copy says so, instead of inviting a question.
  const offline = useAssistantStatus() === 'offline';
  return (
    <section className="dash-ask" aria-labelledby="dash-ask-title">
      <div className="dash-ask-copy">
        <h2 id="dash-ask-title">{offline ? 'Ask Finora is offline' : 'Have a question?'}</h2>
        <p>
          {offline
            ? 'Everything else still works: balances, transfers, bills and cards.'
            : 'Ask about your balance, spending or bills.'}
        </p>
      </div>
      <AskBar className="dash-ask-bar" />
    </section>
  );
}
