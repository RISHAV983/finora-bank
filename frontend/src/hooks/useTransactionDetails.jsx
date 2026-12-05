import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import TransactionDetails from '../components/TransactionDetails';
import { useApp } from '../context/AppContext';
import { runningBalances } from '../utils/ledger';

/**
 * Transaction details live in the URL (`?tx=<id>`), so a details view can be linked to, and the
 * browser's Back button closes it. Returns `hrefFor(id)` for links that open a transaction (other
 * query parameters, such as an Activity search, are kept) and the dialog element to render.
 */
export default function useTransactionDetails() {
  const { transactions, accounts } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const openId = searchParams.get('tx');
  const balances = useMemo(() => runningBalances(transactions, accounts), [transactions, accounts]);

  function hrefFor(id) {
    const next = new URLSearchParams(searchParams);
    next.set('tx', id);
    return `?${next.toString()}`;
  }
  function close() {
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete('tx');
        return next;
      },
      { replace: true },
    );
  }
  const open = openId ? transactions.find((t) => t.id === openId) : null;
  const dialog = open ? (
    <TransactionDetails
      transaction={open}
      accounts={accounts}
      balance={balances.get(open.id)}
      onClose={close}
    />
  ) : null;
  return { hrefFor, dialog };
}
