import { useEffect, useId, useRef, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  ArrowLeftRight,
  Bell,
  CreditCard,
  FileText,
  House,
  Landmark,
  LayoutGrid,
  ListChecks,
  Settings as SettingsIcon,
  Sparkles,
  UserRound,
  Users,
} from 'lucide-react';

const TABS = [
  ['Home', '/dashboard', House],
  ['Activity', '/transactions', ListChecks],
  ['Transfer', '/transfer', ArrowLeftRight],
];

// "More" lists only the pages that have no tab, in the same order and with the same names as
// the desktop menu, then Notifications and the account pages. Home, Activity and Transfer are
// tabs, so they are not repeated here: each page has one place in the bar. Because every link
// in the panel is a non-tab page, its highlight only ever marks a page you are really on.
// TabBar.test.jsx fails if a tab is ever listed here too. Keep this a plain array literal: the
// backend's test_app_guide.py reads it from this file to keep the assistant's guide in step.
const MORE_SECTIONS = [
  ['Accounts', '/accounts', Landmark],
  ['Bill payments', '/bills', FileText],
  ['Beneficiaries', '/beneficiaries', Users],
  ['Cards', '/cards', CreditCard],
  ['Notifications', '/notifications', Bell],
  ['Profile', '/profile', UserRound],
  ['Settings', '/settings', SettingsIcon],
];
// While on one of these pages, the More tab shows as current.
const MORE_ONLY = MORE_SECTIONS.map(([, to]) => to);

const TEXT_ENTRY =
  'input:not([type=checkbox]):not([type=radio]):not([type=range]), textarea, select';

/**
 * Bottom tab bar for phones and tablets (below 1180px). Home, Activity and Transfer have tabs;
 * More opens a panel listing the other sections; Ask Finora (last) opens the assistant, replacing the
 * floating chat button there. The bar has its own reserved space at the bottom of the page, so
 * it never covers content, and it steps aside while a page text field has focus (an on-screen
 * keyboard is likely open).
 */
export default function TabBar({ hidden = false }) {
  const [chatOpen, setChatOpen] = useState(false);
  const [typing, setTyping] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef(null);
  const panelRef = useRef(null);
  const panelId = useId();
  const location = useLocation();
  const onMorePage = MORE_ONLY.some((to) => location.pathname.startsWith(to));

  useEffect(() => {
    const onChatState = (event) => {
      const open = Boolean(event.detail?.open);
      setChatOpen(open);
      if (open) setMoreOpen(false);
    };
    // Page form fields only: the chat window is its own overlay above the bar, and the bar's
    // Assistant tab must stay reachable to close it.
    const onFocusIn = (event) =>
      setTyping(
        Boolean(event.target.closest?.(TEXT_ENTRY)) && !event.target.closest('.chat-window'),
      );
    const onFocusOut = () => setTyping(false);
    window.addEventListener('chat-state', onChatState);
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    return () => {
      window.removeEventListener('chat-state', onChatState);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
    };
  }, []);

  // Choosing a section (a route change) closes the panel.
  useEffect(() => setMoreOpen(false), [location.pathname]);

  // While open: Escape closes it and returns focus to More; a tap outside closes it.
  useEffect(() => {
    if (!moreOpen) return undefined;
    panelRef.current?.querySelector('a')?.focus();
    const onKey = (event) => {
      if (event.key === 'Escape') {
        setMoreOpen(false);
        moreRef.current?.focus();
      }
    };
    const onPointer = (event) => {
      if (!panelRef.current?.contains(event.target) && !moreRef.current?.contains(event.target))
        setMoreOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [moreOpen]);

  return (
    <nav
      className={`tab-bar${typing ? ' is-typing' : ''}`}
      aria-label="Quick navigation"
      hidden={hidden}
    >
      {/* Dims the page behind the open panel; a tap on it closes the panel. */}
      {moreOpen && <div className="more-backdrop" aria-hidden="true" />}
      <div id={panelId} ref={panelRef} className="more-sheet" hidden={!moreOpen}>
        <h2 className="more-sheet-title">More sections</h2>
        <ul>
          {MORE_SECTIONS.map(([label, to, Icon]) => (
            <li key={to}>
              <NavLink
                to={to}
                className={({ isActive }) => `more-link${isActive ? ' active' : ''}`}
              >
                <Icon size={19} aria-hidden="true" />
                <span>{label}</span>
              </NavLink>
            </li>
          ))}
        </ul>
      </div>
      <ul>
        {TABS.map(([label, to, Icon]) => (
          <li key={to}>
            <NavLink
              to={to}
              className={({ isActive }) => `tab${isActive && !moreOpen ? ' active' : ''}`}
            >
              <Icon size={21} aria-hidden="true" />
              <span>{label}</span>
            </NavLink>
          </li>
        ))}
        <li>
          <button
            type="button"
            ref={moreRef}
            className={`tab${moreOpen || onMorePage ? ' active' : ''}`}
            aria-expanded={moreOpen}
            aria-controls={panelId}
            onClick={() => setMoreOpen((open) => !open)}
          >
            <LayoutGrid size={21} aria-hidden="true" />
            <span>More</span>
          </button>
        </li>
        <li>
          <button
            type="button"
            className={`tab${chatOpen ? ' active' : ''}`}
            onClick={() => {
              setMoreOpen(false);
              window.dispatchEvent(new Event('toggle-chat'));
            }}
            aria-expanded={chatOpen}
          >
            <Sparkles size={21} aria-hidden="true" />
            <span>Ask Finora</span>
          </button>
        </li>
      </ul>
    </nav>
  );
}
