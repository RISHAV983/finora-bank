import { useState } from 'react';
import { LogIn, SendHorizontal, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { askAssistant } from '../../utils/assistant';
import { useApp } from '../../context/AppContext';
import { useAssistantStatus } from '../../services/assistantStatus';

/**
 * "Ask Finora": the one way to start a chat from a page. The dashboard bar and the landing
 * page's "Tell us about your issue" box are both this component, so they look, read and behave
 * alike: typed text is sent to the assistant as the first question, and an empty submit simply
 * opens the chat. The floating button (or the phone tab) is the third and last way in.
 */
export function AskBar({
  id = 'ask-input',
  label = 'Ask Finora a question',
  placeholder = 'Ask about your money',
  className = '',
}) {
  const [question, setQuestion] = useState('');
  // Known at start-up: when the assistant cannot answer, say so here instead of letting someone
  // type a question that would only fail.
  const offline = useAssistantStatus() === 'offline';
  function submit(event) {
    event.preventDefault();
    if (offline) return;
    askAssistant(question);
    setQuestion('');
  }
  // The bar looks the same whether or not the chat is open: a question typed here while the
  // panel is open is simply sent to it.
  return (
    <form
      className={`ask-bar${offline ? ' is-offline' : ''} ${className}`.trim()}
      onSubmit={submit}
    >
      <span className="ask-badge" aria-hidden="true">
        <Sparkles size={18} />
        <span>
          <small>Ask</small>
          <strong>Finora</strong>
        </span>
      </span>
      <label className="sr-only" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        value={question}
        onChange={(event) => setQuestion(event.target.value)}
        placeholder={offline ? 'Offline' : placeholder}
        maxLength={500}
        autoComplete="off"
        disabled={offline}
      />
      <button type="submit" aria-label="Send to Ask Finora" disabled={offline}>
        <SendHorizontal size={22} aria-hidden="true" />
      </button>
    </form>
  );
}

const SUGGESTIONS = [
  'How can I block my card?',
  'Show my recent transactions',
  'How do I add a payee?',
];

// Every entry opens a real screen. Names avoid the exact labels of the
// main navigation so each nav link stays unique on the page.
const SERVICE_GROUPS = [
  {
    title: 'Top online services',
    items: [
      ['Send money to a payee', '/transfer'],
      ['Pay a utility bill', '/bills'],
      ['Freeze a lost card', '/cards'],
      ['Search past payments', '/transactions'],
    ],
  },
  {
    title: 'Account services',
    items: [
      ['Balances and available funds', '/accounts'],
      ['Account numbers and types', '/accounts'],
      ['Full activity history', '/transactions'],
      ['Profile information', '/profile'],
    ],
  },
  {
    title: 'Payment services',
    items: [
      ['Add a payee', '/beneficiaries'],
      ['Edit payee details', '/beneficiaries'],
      ['Upcoming utility bills', '/bills'],
      ['Review step for payments', '/settings'],
    ],
  },
  {
    title: 'Card services',
    items: [
      ['Card limits', '/cards'],
      ['Unfreeze a card', '/cards'],
      ['Card alerts', '/notifications'],
      ['Card numbers and expiry', '/cards'],
    ],
  },
];

/**
 * A sample Ask Finora exchange: shows what the box beside it does, instead of a generic icon.
 * Decorative (the real chat opens from the box), so it is hidden from screen readers.
 */
function AskPreview() {
  return (
    <div className="ask-preview" aria-hidden="true">
      <p className="ask-preview-q">How can I block my card?</p>
      <div className="ask-preview-a">
        <span className="ask-preview-badge">
          <Sparkles size={14} /> Ask Finora
        </span>
        <p>
          Open <b>Cards</b> and press <b>Freeze demo card</b> on the card you want to block. You can
          unfreeze it whenever you like.
        </p>
      </div>
    </div>
  );
}

/** "Explore all digital services": the ask box and a sample answer, then the service cards. */
export function HelpSection() {
  const { user } = useApp() ?? {}; // no provider (isolated tests) = a visitor
  return (
    <section className="help-band" aria-labelledby="help-title">
      <div className="help-top grid xl-split">
        <div className="help-ask">
          <h2 id="help-title">Explore all Finora digital services</h2>
          <AskBar
            id="issue-input"
            label="Tell us about your issue"
            placeholder="Tell us about your issue"
            className="in-band"
          />
          <div className="help-chips" aria-label="Common questions">
            {SUGGESTIONS.map((text) => (
              <button key={text} type="button" onClick={() => askAssistant(text)}>
                {text}
              </button>
            ))}
          </div>
          {!user && (
            <p className="help-visitor-note">
              <LogIn size={15} aria-hidden="true" /> Answers and the services below open after you
              sign in or explore the demo.
            </p>
          )}
        </div>
        <AskPreview />
      </div>
      <div className="service-grid grid md-cols-2 xl-cols-4">
        {SERVICE_GROUPS.map((group) => (
          <div key={group.title} className="service-card">
            <h3>{group.title}</h3>
            <ul>
              {group.items.map(([label, to]) => (
                <li key={label}>
                  <Link to={to}>{label}</Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}
