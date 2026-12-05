import { useEffect, useRef } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import Topbar from './Topbar';
import { DemoBanner, Toaster } from './UI';
import Chatbot from './Chatbot';
import { AppFooter } from './SiteFooter';
import TabBar from './TabBar';
import { askAssistant } from '../utils/assistant';

// Two page widths. Form-style pages use the narrow column; lists and dashboards use the full
// width. Both start at the same left edge, so page titles line up from page to page. Transfer
// and Bill payment size themselves: an 800px form, plus a live summary beside it on wide screens.
const NARROW_PAGES = ['/settings', '/profile'];

export default function Layout() {
  const location = useLocation();
  const navigate = useNavigate();
  const askedRef = useRef(false);

  // A question typed on the public landing page before signing in arrives here as router state.
  // Ask it once (the ref guards against StrictMode's double effect), then clear the state so a
  // refresh or Back does not ask it again. Chatbot is a child, so its listener is already set.
  useEffect(() => {
    const ask = location.state?.ask;
    if (ask === undefined) {
      askedRef.current = false;
      return;
    }
    if (askedRef.current) return;
    askedRef.current = true;
    askAssistant(ask);
    navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
  }, [location, navigate]);

  return (
    <div className="app-shell">
      <div className="app-main">
        <Topbar />
        <main className="container">
          <DemoBanner />
          <div className={NARROW_PAGES.includes(location.pathname) ? 'page page-narrow' : 'page'}>
            <Outlet />
          </div>
        </main>
        <AppFooter />
      </div>
      <TabBar />
      <Chatbot />
      <Toaster />
    </div>
  );
}
