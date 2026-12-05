import { Eye, EyeOff, ReceiptText, Send, Snowflake } from 'lucide-react';
import { Link } from 'react-router-dom';
import { money } from '../../utils/format';

const MASK = '••••••';

/** A money figure that can be masked. Screen readers hear "hidden" instead of the dots. */
function Amount({ value, hidden, className }) {
  if (!hidden) return <span className={className}>{money(value)}</span>;
  return (
    <span className={`${className || ''} is-masked`.trim()}>
      <span aria-hidden="true">$ {MASK}</span>
      <span className="sr-only">Hidden</span>
    </span>
  );
}

/**
 * The top of the dashboard: one main number (the total balance) with a hide/show toggle, and the
 * three most common jobs right under it. "Available" and "On hold" are the supporting figures, so
 * they sit smaller inside the same card instead of competing as separate tiles.
 */
export default function BalanceSummary({ accounts, cards, bills, hidden, onToggleHidden }) {
  const total = accounts.reduce((sum, a) => sum + a.balance, 0);
  const available = accounts.reduce((sum, a) => sum + a.available, 0);
  // Balance minus available is money already committed (pending payments, holds).
  const onHold = Math.max(0, Math.round((total - available) * 100) / 100);
  const activeCards = cards.filter((c) => !c.frozen).length;
  const accountCount = `${accounts.length} account${accounts.length === 1 ? '' : 's'}`;
  const billCount = `${bills.length} bill${bills.length === 1 ? '' : 's'} due`;

  return (
    <div className="balance-summary-row grid lg-split">
      <section className="balance-summary" aria-labelledby="balance-summary-title">
        <div className="balance-summary-head">
          <h2 id="balance-summary-title">Total balance</h2>
          {/* The label says what pressing does next, so no aria-pressed (that would read as
              "Hide balances, pressed" while they are hidden). */}
          <button type="button" className="balance-toggle" onClick={onToggleHidden}>
            {hidden ? (
              <Eye size={18} aria-hidden="true" />
            ) : (
              <EyeOff size={18} aria-hidden="true" />
            )}
            <span>{hidden ? 'Show balances' : 'Hide balances'}</span>
          </button>
        </div>
        <strong className="balance-total">
          <Amount value={total} hidden={hidden} />
        </strong>
        <p className="balance-summary-meta">Across {accountCount}</p>
        <dl className="balance-summary-split">
          <div>
            <dt>Available to spend</dt>
            <dd>
              <Amount value={available} hidden={hidden} />
            </dd>
          </div>
          {onHold > 0 && (
            <div>
              <dt>On hold</dt>
              <dd>
                <Amount value={onHold} hidden={hidden} />
              </dd>
            </div>
          )}
        </dl>
      </section>

      <nav className="quick-actions" aria-label="Quick actions">
        <Link to="/transfer" className="quick-action">
          <span className="quick-action-icon" aria-hidden="true">
            <Send size={20} />
          </span>
          <span className="quick-action-label">Send money</span>
          <span className="quick-action-hint">To a saved payee</span>
        </Link>
        <Link to="/bills" className="quick-action">
          <span className="quick-action-icon" aria-hidden="true">
            <ReceiptText size={20} />
          </span>
          <span className="quick-action-label">Pay bill</span>
          <span className="quick-action-hint">{billCount}</span>
        </Link>
        <Link to="/cards" className="quick-action">
          <span className="quick-action-icon" aria-hidden="true">
            <Snowflake size={20} />
          </span>
          <span className="quick-action-label">Freeze card</span>
          <span className="quick-action-hint">
            {activeCards} of {cards.length} active
          </span>
        </Link>
      </nav>
    </div>
  );
}
