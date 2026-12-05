import { LogIn } from 'lucide-react';
import { Link } from 'react-router-dom';
import BrandLogo from '../BrandLogo';
import { useApp } from '../../context/AppContext';
import { askAssistant } from '../../utils/assistant';

/** CSS-built phone showing a miniature Finora screen. Decorative. */
function PhoneMockup() {
  return (
    <div className="phone" aria-hidden="true">
      <div className="phone-notch" />
      <div className="phone-screen">
        <div className="phone-bar">
          <span>9:41</span>
          <span>5G ▮</span>
        </div>
        <div className="phone-brand">
          <BrandLogo gradient />
        </div>
        <div className="phone-balance">
          <small>Total balance</small>
          <b>$ ••••••</b>
        </div>
        <div className="phone-tiles grid cols-3">
          <span />
          <span />
          <span />
        </div>
        <div className="phone-row" />
        <div className="phone-row short" />
        <div className="phone-row" />
        <p className="phone-caption">Designed for every screen.</p>
      </div>
    </div>
  );
}

/** "Secure, hassle-free banking on the go". */
export default function AppPromo() {
  const { user } = useApp() ?? {}; // no provider (isolated tests) = a visitor
  return (
    <section className="app-promo grid md-split" aria-labelledby="app-promo-title">
      <PhoneMockup />
      <div className="app-promo-copy">
        <h2 id="app-promo-title">Secure, hassle-free banking on the go</h2>
        <p className="app-promo-lead">Clear, modern banking in your browser</p>
        {/* Colour-coded chips: outlined web app, peach Activity, green Ask Finora, solid
            View more. Each is a real link or button with a focus ring. */}
        <div className="app-chips cluster">
          <Link className="app-chip chip-outline" to="/dashboard">
            Finora web app
          </Link>
          <Link className="app-chip chip-peach" to="/transactions">
            Activity
          </Link>
          <button className="app-chip chip-green" type="button" onClick={() => askAssistant('')}>
            Ask Finora
          </button>
          <Link className="app-chip chip-solid" to="/accounts">
            View more
          </Link>
        </div>
        {!user && (
          <p className="app-chips-note">
            <LogIn size={15} aria-hidden="true" /> Sign in or explore the demo to open these.
          </p>
        )}
        <p>
          Finora works in any modern browser on your phone, tablet or desktop. There is nothing to
          download.
        </p>
      </div>
    </section>
  );
}
