import { Link } from 'react-router-dom';
import { Mail, Phone } from 'lucide-react';

// The full footer is only used on public pages (the landing page), which have no main
// navigation. Signed-in pages use the one-line AppFooter below.
const COLUMNS = [
  {
    title: 'About Finora',
    links: [
      ['Overview', '/'],
      ['Your profile', '/profile'],
    ],
  },
  {
    title: 'Banking',
    links: [
      ['Balances', '/accounts'],
      ['Activity', '/transactions'],
      ['Card controls', '/cards'],
    ],
  },
  {
    title: 'Payments',
    links: [
      ['Send money', '/transfer'],
      ['Pay a bill', '/bills'],
      ['Saved payees', '/beneficiaries'],
    ],
  },
  {
    title: 'Help',
    links: [
      ['Alerts', '/notifications'],
      ['Preferences', '/settings'],
    ],
  },
];

/** Dark site footer for public pages: contact options and link columns. */
export default function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="footer-inner container">
        <h2>Here’s how to reach us</h2>
        <div className="footer-contact">
          <a className="footer-pill" href="tel:+15550142048">
            <Phone size={16} aria-hidden="true" /> Call
          </a>
          <a className="footer-pill" href="mailto:help@finora.example">
            <Mail size={16} aria-hidden="true" /> Email
          </a>
        </div>
        <div className="footer-columns grid sm-cols-2 xl-cols-4">
          {COLUMNS.map((column) => (
            <div key={column.title}>
              <h3>{column.title}</h3>
              <ul>
                {column.links.map(([label, to]) => (
                  <li key={label}>
                    <Link to={to}>{label}</Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        {/* The demo banner at the top of the page is the one demo notice; this is the same
            one-line legal text as the signed-in footer. */}
        <p className="footer-legal">© 2026 Finora · Portfolio project</p>
      </div>
    </footer>
  );
}

/**
 * Signed-in footer: one line of legal text. Navigation already lives in the header and the
 * phone tab bar, so the app footer does not repeat it.
 */
export function AppFooter() {
  return (
    <footer className="app-footer">
      <div className="container">
        <p>© 2026 Finora · Portfolio project</p>
      </div>
    </footer>
  );
}
