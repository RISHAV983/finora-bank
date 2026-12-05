import { useState } from 'react';
import { Compass, LayoutDashboard } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { HeroArt } from '../components/dashboard/HeroBanner';
import SolutionsCarousel from '../components/dashboard/SolutionsCarousel';
import { HelpSection } from '../components/dashboard/AskBar';
import FraudBand from '../components/dashboard/FraudBand';
import PlannerTools from '../components/dashboard/PlannerTools';
import AtAGlance from '../components/dashboard/AtAGlance';
import AppPromo from '../components/dashboard/AppPromo';

/** Public hero: what Finora is, with a one-click way into the demo. */
function LandingHero() {
  const { user, registerDemo } = useApp();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function exploreDemo() {
    setError('');
    setBusy(true);
    try {
      await registerDemo();
      navigate('/dashboard');
    } catch (err) {
      setError(err.message || 'Unable to start the demo. Please try again.');
      setBusy(false);
    }
  }

  return (
    <section className="hero hero-public grid xl-split" aria-labelledby="landing-title">
      <div className="hero-copy">
        <span className="hero-eyebrow">Personal banking, redesigned</span>
        <h1 id="landing-title">Clarity for every financial decision</h1>
        <p className="hero-sub">
          Transfers, bills, cards and an AI assistant in one calm, simple app.
        </p>
        <div className="hero-actions">
          {user ? (
            <Link to="/dashboard" className="btn hero-cta">
              <LayoutDashboard size={18} aria-hidden="true" /> Go to your dashboard
            </Link>
          ) : (
            <button type="button" className="btn hero-cta" onClick={exploreDemo} disabled={busy}>
              <Compass size={18} aria-hidden="true" />
              {busy ? 'Starting the demo…' : 'Explore the demo'}
            </button>
          )}
        </div>
        {error && (
          <p className="hero-error" role="alert">
            {error}
          </p>
        )}
        {!user && <p className="hero-note">No sign-up needed. One click and you’re in.</p>}
      </div>
      <HeroArt />
    </section>
  );
}

/** Public landing page at "/". The signed-in dashboard lives at "/dashboard". */
export default function Home() {
  return (
    <>
      <LandingHero />
      <SolutionsCarousel />
      <HelpSection />
      <FraudBand />
      <PlannerTools />
      <AtAGlance />
      <AppPromo />
    </>
  );
}
