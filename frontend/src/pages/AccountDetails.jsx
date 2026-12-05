import { useState } from 'react';
import {
  ArrowRight,
  ArrowRightLeft,
  Check,
  Copy,
  Download,
  LockKeyhole,
  ReceiptText,
} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { Card, EmptyState, PageHeader, TransactionItem } from '../components/UI';
import { daysAgoISO, maskedNumber, money } from '../utils/format';
import { accountIdOf } from '../utils/ledger';
import useTransactionDetails from '../hooks/useTransactionDetails';

// Spreadsheet apps run cells that start with these characters as formulas, so neutralise them.
const csvCell = (value) => {
  const text = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
};
function downloadTransactionsCsv(rows, accountId) {
  const header = ['Date', 'ID', 'Description', 'Category', 'Type', 'Amount', 'Status'];
  const lines = rows.map((t) =>
    [t.date, t.id, t.description, t.category, t.type, t.amount, t.status].map(csvCell).join(','),
  );
  const blob = new Blob([[header.join(','), ...lines].join('\r\n')], {
    type: 'text/csv;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `finora-demo-${accountId}-statement.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

const STATEMENT_DAYS = 30;

export default function AccountDetails() {
  const { id } = useParams();
  const { accounts, transactions } = useApp();
  const [copied, setCopied] = useState(false);
  const account = accounts.find((a) => a.id === id);
  // Only this account's transactions (it used to show the same six for every account).
  const { hrefFor, dialog } = useTransactionDetails();
  const mine = transactions.filter((t) => accountIdOf(t, accounts) === id);
  const recent = mine.slice(0, 6);
  // Last 30 days for this account: money in, money out, and the statement download.
  const since = daysAgoISO(STATEMENT_DAYS);
  const period = mine.filter((t) => t.date >= since);
  const moneyIn = period
    .filter((t) => t.type === 'credit')
    .reduce((s, t) => s + Number(t.amount), 0);
  const moneyOut = period
    .filter((t) => t.type === 'debit')
    .reduce((s, t) => s + Math.abs(Number(t.amount)), 0);
  async function copyAccountNumber() {
    try {
      await navigator.clipboard.writeText(maskedNumber(account.lastFour));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* Clipboard access can be blocked; the masked number is still visible on screen. */
    }
  }
  if (!account)
    return (
      <Card>
        <h2>Account not found</h2>
        <Link to="/accounts">Back to accounts</Link>
      </Card>
    );
  return (
    <>
      <PageHeader
        title={account.name}
        description={`${account.type} account ${maskedNumber(account.lastFour)}`}
        back={{ to: '/accounts', label: 'Accounts' }}
      />
      <div className="detail-grid grid lg-split">
        <Card className="balance-hero">
          <span>Current balance</span>
          <strong>{money(account.balance)}</strong>
          <dl className="balance-figures">
            <div>
              <dt>Available</dt>
              <dd>{money(account.available)}</dd>
            </div>
            <div>
              <dt>Pending</dt>
              <dd>{money(Math.max(0, account.balance - account.available))}</dd>
            </div>
            <div>
              <dt>In · last {STATEMENT_DAYS} days</dt>
              <dd>+{money(moneyIn)}</dd>
            </div>
            <div>
              <dt>Out · last {STATEMENT_DAYS} days</dt>
              <dd>-{money(moneyOut)}</dd>
            </div>
          </dl>
          <div className="balance-actions cluster">
            <Link className="btn balance-action-main" to={`/transfer?from=${account.id}`}>
              <ArrowRightLeft size={16} aria-hidden="true" /> Transfer from this account
            </Link>
            <Link className="btn balance-action" to={`/bills?from=${account.id}`}>
              <ReceiptText size={16} aria-hidden="true" /> Pay a bill
            </Link>
            <button
              type="button"
              className="btn balance-action"
              onClick={() => downloadTransactionsCsv(period, account.id)}
              disabled={period.length === 0}
            >
              <Download size={16} aria-hidden="true" /> Download statement
            </button>
          </div>
          <small className="balance-note">
            The statement is a spreadsheet (CSV) of this account&apos;s last {STATEMENT_DAYS} days.
          </small>
        </Card>
        <Card>
          <div className="section-head">
            <h2>Account details</h2>
            <LockKeyhole size={18} />
          </div>
          <dl className="details">
            <div>
              <dt>Account type</dt>
              <dd>{account.type}</dd>
            </div>
            <div>
              <dt>Account number</dt>
              <dd>
                {maskedNumber(account.lastFour)}{' '}
                <button
                  type="button"
                  className="inline-icon"
                  aria-label={copied ? 'Account number copied' : 'Copy account number'}
                  onClick={copyAccountNumber}
                >
                  {copied ? <Check size={14} /> : <Copy size={14} />}
                </button>
              </dd>
            </div>
            <div>
              <dt>Currency</dt>
              <dd>{account.currency}</dd>
            </div>
            <div>
              <dt>Routing number</dt>
              <dd>{maskedNumber('1024')}</dd>
            </div>
          </dl>
        </Card>
        <Card className="span-full">
          <div className="section-head">
            <div>
              <h2>Account activity</h2>
              <p>Recent transactions</p>
            </div>
            <Link to="/transactions">
              All activity <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>
          {recent.length === 0 ? (
            <EmptyState
              icon={ReceiptText}
              title="No transactions yet"
              message="Transfers and payments from this account will show up here."
            />
          ) : (
            recent.map((t) => <TransactionItem key={t.id} transaction={t} to={hrefFor(t.id)} />)
          )}
        </Card>
      </div>
      {dialog}
    </>
  );
}
