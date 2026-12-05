import { useEffect, useId, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Bell,
  ChevronDown,
  LogOut,
  Search,
  Settings as SettingsIcon,
  UserRound,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import BrandLogo from './BrandLogo';
import { initials, shortEmail } from '../utils/format';

/*
 * One place for every destination.
 *
 *   Desktop (1180px and up)   Phones and tablets
 *   ---------------------     ------------------
 *   Main nav: Dashboard,      Bottom tab bar: Home, Activity, Transfer, More, Ask Finora
 *     Accounts, Activity,     More: the sections without a tab (TabBar.jsx MORE_SECTIONS)
 *     Transfer, Bill payments,
 *     Beneficiaries, Cards
 *   Bell: Notifications       Bell: Notifications
 *   Account menu: Profile,    Account menu: Profile, Settings, Log out
 *     Settings, Log out
 *
 * "Activity" is the one name for the transactions screen in every label.
 */
const MAIN_LINKS = [
  ['Dashboard', '/dashboard'],
  ['Accounts', '/accounts'],
  ['Activity', '/transactions'],
  ['Transfer', '/transfer'],
  ['Bill payments', '/bills'],
  ['Beneficiaries', '/beneficiaries'],
  ['Cards', '/cards'],
];

function AccountMenu() {
  const { user, logout } = useApp();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);
  const buttonRef = useRef(null);
  const location = useLocation();
  const panelId = useId();

  // Close when the route changes (a link inside the menu was followed).
  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  // Close on a click outside, and on Escape (focus returns to the button).
  useEffect(() => {
    if (!open) return undefined;
    function onPointerDown(event) {
      if (!wrapRef.current?.contains(event.target)) setOpen(false);
    }
    function onKeyDown(event) {
      if (event.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    }
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const name = user?.name || 'Demo user';
  const itemClass = ({ isActive }) => `menu-item${isActive ? ' active' : ''}`;

  return (
    <div className="account-menu" ref={wrapRef}>
      <button
        type="button"
        ref={buttonRef}
        className="account-button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="avatar" aria-hidden="true">
          {initials(user?.name)}
        </span>
        {/* Named "Account menu <name>"; the name is visually hidden below 1600px. */}
        <span className="sr-only">Account menu</span>
        <span className="account-name">{name}</span>
        <ChevronDown size={16} aria-hidden="true" className="account-chevron" />
      </button>
      <div id={panelId} className="account-panel" hidden={!open}>
        <div className="account-panel-head">
          <strong>{name}</strong>
          {user?.email && <span title={user.email}>{shortEmail(user.email)}</span>}
        </div>
        <ul className="menu-group" aria-label="Account">
          <li>
            <NavLink to="/profile" className={itemClass}>
              <UserRound size={17} aria-hidden="true" /> Profile
            </NavLink>
          </li>
          <li>
            <NavLink to="/settings" className={itemClass}>
              <SettingsIcon size={17} aria-hidden="true" /> Settings
            </NavLink>
          </li>
          <li>
            <button type="button" className="menu-item" onClick={logout}>
              <LogOut size={17} aria-hidden="true" /> Log out
            </button>
          </li>
        </ul>
      </div>
    </div>
  );
}

/**
 * Single-row site header: brand, primary navigation and search (desktop only), the
 * notifications bell and the account menu. Below 1180px the bottom tab bar is the navigation.
 */
export default function Topbar() {
  const { notifications, preferences } = useApp();
  const [query, setQuery] = useState('');
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const unread = preferences.notifications
    ? notifications.filter((notification) => !notification.read).length
    : 0;
  const onActivity = location.pathname === '/transactions';
  const urlSearch = onActivity ? searchParams.get('search') || '' : '';
  // Mirror the Activity page search so both boxes always show the same term.
  useEffect(() => {
    setQuery(urlSearch);
  }, [urlSearch]);

  function submitSearch(event) {
    event.preventDefault();
    const value = query.trim();
    navigate(value ? `/transactions?search=${encodeURIComponent(value)}` : '/transactions');
  }

  return (
    <header className="site-header">
      <div className="header-inner container">
        <Link to="/dashboard" className="header-brand" aria-label="Finora Bank dashboard">
          <BrandLogo title="Finora Bank" gradient />
        </Link>
        <nav id="main-navigation" className="main-nav" aria-label="Main">
          <ul>
            {MAIN_LINKS.map(([label, to]) => (
              <li key={to}>
                <NavLink
                  to={to}
                  className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
                >
                  {label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        {/* The Activity page has its own search box, so the header one steps aside there. It
            keeps its space (visibility only) so the header does not shift between pages. */}
        <form
          className={`top-search${onActivity ? ' top-search-hidden' : ''}`}
          role="search"
          onSubmit={submitSearch}
          aria-hidden={onActivity || undefined}
        >
          {/* The icon is a label, so where the box is collapsed (1180-1439px) clicking it opens
              the field. */}
          <label htmlFor="header-search" className="top-search-icon">
            <Search size={17} aria-hidden="true" />
          </label>
          <input
            id="header-search"
            aria-label="Search transactions"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search transactions…"
          />
          <button type="submit" className="sr-only">
            Search
          </button>
        </form>
        <div className="header-actions">
          <NavLink
            className={({ isActive }) => `header-icon${isActive ? ' active' : ''}`}
            to="/notifications"
            aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}
          >
            <Bell size={18} aria-hidden="true" />
            {unread > 0 && (
              <span className="header-count" aria-hidden="true">
                {unread > 9 ? '9+' : unread}
              </span>
            )}
          </NavLink>
          <AccountMenu />
        </div>
      </div>
    </header>
  );
}
