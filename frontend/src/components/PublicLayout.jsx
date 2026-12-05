import { useEffect } from 'react';
import { Link, Outlet, useNavigate } from 'react-router-dom';
import { LayoutDashboard, LogIn } from 'lucide-react';
import { useApp } from '../context/AppContext';
import BrandLogo from './BrandLogo';
import Chatbot from './Chatbot';
import SiteFooter from './SiteFooter';
import { DemoBanner } from './UI';

/**
 * Shell for public (signed-out) pages such as the landing page: a slim header, the page and the
 * site footer. The assistant needs an account, so for a visitor who is not signed in any
 * "ask the assistant" action sends them to sign in and carries their question across, to be
 * asked as soon as they reach the dashboard.
 */
export default function PublicLayout() {
  const { user, authReady } = useApp();
  const navigate = useNavigate();

  useEffect(() => {
    if (!authReady || user) return undefined;
    function toSignIn(event) {
      navigate('/login', {
        state: {
          from: { pathname: '/dashboard' },
          ask: event.detail?.message ?? '',
          notice: 'Sign in or explore the demo to chat with Ask Finora.',
        },
      });
    }
    window.addEventListener('open-chat', toSignIn);
    return () => window.removeEventListener('open-chat', toSignIn);
  }, [authReady, user, navigate]);

  return (
    <div className={`public-shell${user ? ' has-chat' : ''}`}>
      <header className="public-header">
        <div className="header-inner container">
          <Link to="/" className="header-brand" aria-label="Finora Bank home">
            <BrandLogo title="Finora Bank" gradient />
          </Link>
          <nav className="public-actions" aria-label="Account">
            {user ? (
              <Link className="btn btn-primary" to="/dashboard">
                <LayoutDashboard size={17} aria-hidden="true" /> Go to dashboard
              </Link>
            ) : (
              <Link className="btn btn-secondary" to="/login">
                <LogIn size={17} aria-hidden="true" /> Sign in
              </Link>
            )}
          </nav>
        </div>
      </header>
      <main className="container">
        <DemoBanner />
        <Outlet />
      </main>
      <SiteFooter />
      {user && <Chatbot />}
    </div>
  );
}
