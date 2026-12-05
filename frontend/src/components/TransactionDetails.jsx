import { ArrowDownLeft, ArrowUpRight, Landmark, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import Dialog from './Dialog';
import { StatusBadge } from './UI';
import { date, maskedNumber, money } from '../utils/format';
import { accountIdOf } from '../utils/ledger';
import { askAssistant } from '../utils/assistant';

/**
 * Details of one transaction, opened from Activity or Recent activity. `balance` is the account's
 * balance right after it posted (null while it is pending).
 */
export default function TransactionDetails({ transaction: t, accounts, balance, onClose }) {
  const credit = t.type === 'credit';
  const pending = String(t.status).toLowerCase() === 'pending';
  const account = accounts.find((a) => a.id === accountIdOf(t, accounts));
  return (
    <Dialog
      titleId="transaction-details-title"
      title={t.description}
      subtitle={`${t.category} · ${date(t.date)}`}
      closeLabel="Close transaction details"
      onClose={onClose}
      className="transaction-dialog"
    >
      <div className="transaction-hero">
        <span className={`transaction-icon ${credit ? 'credit' : 'debit'}`} aria-hidden="true">
          {credit ? <ArrowDownLeft size={20} /> : <ArrowUpRight size={20} />}
        </span>
        <div>
          <strong className={`transaction-hero-amount ${credit ? 'positive' : 'negative'}`}>
            {credit ? '+' : ''}
            {money(t.amount)}
          </strong>
          <span>{credit ? 'Money in' : 'Money out'}</span>
        </div>
        <StatusBadge status={t.status} />
      </div>
      <dl className="details">
        <div>
          <dt>Date</dt>
          <dd>{date(t.date)}</dd>
        </div>
        <div>
          <dt>Category</dt>
          <dd>{t.category}</dd>
        </div>
        <div>
          <dt>Account</dt>
          <dd>{account ? `${account.name} ${maskedNumber(account.lastFour)}` : '—'}</dd>
        </div>
        <div>
          <dt>Balance after</dt>
          <dd>{pending || balance == null ? 'Not yet in your balance' : money(balance)}</dd>
        </div>
        <div>
          <dt>Reference</dt>
          <dd className="mono">{t.id}</dd>
        </div>
      </dl>
      {pending && (
        <p className="transaction-note">
          Pending payments are held from your available balance until they complete.
        </p>
      )}
      <div className="transaction-actions cluster">
        {account && (
          <Link className="btn btn-secondary" to={`/accounts/${account.id}`}>
            <Landmark size={16} aria-hidden="true" /> View account
          </Link>
        )}
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => {
            onClose();
            askAssistant(`Tell me about transaction ${t.id} (${t.description}).`);
          }}
        >
          <Sparkles size={16} aria-hidden="true" /> Ask Finora about this
        </button>
      </div>
    </Dialog>
  );
}
