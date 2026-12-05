import { useState } from 'react';
import { SignInLink } from '../UI';

const TIPS = [
  'Finora never asks for your password, PIN or one-time code by phone, email or chat.',
  'Check the address bar before you sign in, and never sign in from a link in a message.',
  'Read the review step carefully before you confirm any transfer or bill payment.',
  'Freeze a card the moment you misplace it. You can undo it in one tap.',
  'Report anything unusual straight away through Ask Finora.',
];

/**
 * The "Finora Safe" mark: the same flat navy shield and white tick as the illustration beside it
 * (and the brand's other artwork), with the name as real text.
 */
function SafeBadge() {
  return (
    <span className="fraud-badge">
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">
        <path d="M12 2l8 3v6c0 5.2-3.4 8.9-8 10.6C7.4 19.9 4 16.2 4 11V5z" fill="#004c8f" />
        <path
          d="M8.5 11.8l2.4 2.4 4.6-5"
          stroke="#fcc434"
          strokeWidth="2"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      Finora Safe
    </span>
  );
}

/** Original illustration: phone with a shield and a magnifying glass. Decorative. */
function FraudArt() {
  return (
    <svg className="fraud-art" viewBox="0 0 320 300" aria-hidden="true" focusable="false">
      <circle cx="170" cy="150" r="130" fill="#fff" opacity="0.35" />
      <rect x="110" y="40" width="120" height="220" rx="22" fill="#172033" />
      <rect x="120" y="58" width="100" height="184" rx="12" fill="#e8f1fa" />
      <rect x="132" y="74" width="76" height="10" rx="5" fill="#c3d3e8" />
      <rect x="132" y="92" width="50" height="10" rx="5" fill="#c3d3e8" />
      <path d="M170 120l34 12v24c0 22-15 36-34 43-19-7-34-21-34-43v-24z" fill="#004c8f" />
      <path
        d="M156 160l10 10 20-22"
        stroke="#fcc434"
        strokeWidth="7"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="248" cy="214" r="34" fill="#fff" stroke="#172033" strokeWidth="9" />
      <path d="M272 238l26 26" stroke="#172033" strokeWidth="12" strokeLinecap="round" />
      <path
        d="M236 206c4-8 12-12 20-10"
        stroke="#6eb4ff"
        strokeWidth="5"
        fill="none"
        strokeLinecap="round"
      />
      <path d="M70 90l5 13 13 5-13 5-5 13-5-13-13-5 13-5z" fill="#fff" />
    </svg>
  );
}

/** "The fight against fraud begins here" awareness band. */
export default function FraudBand() {
  const [open, setOpen] = useState(false);
  return (
    <section className="fraud-band grid xl-split" aria-labelledby="fraud-title">
      <div className="fraud-copy">
        <SafeBadge />
        <h2 id="fraud-title">The fight against fraud begins here</h2>
        <p className="fraud-tagline">Stay alert. Stay safe.</p>
        <div className="fraud-actions">
          {/* One primary action: the checklist opens right here for any visitor. Settings needs
              a sign-in, so it is the secondary action and says where it goes. */}
          <button
            type="button"
            className="btn btn-primary"
            aria-expanded={open}
            aria-controls="fraud-checklist"
            onClick={() => setOpen((value) => !value)}
          >
            Security checklist
          </button>
          <SignInLink className="btn btn-secondary" to="/settings">
            Open security settings
          </SignInLink>
        </div>
        {open && (
          <ol id="fraud-checklist" className="fraud-checklist">
            {TIPS.map((tip) => (
              <li key={tip}>{tip}</li>
            ))}
          </ol>
        )}
      </div>
      <FraudArt />
    </section>
  );
}
