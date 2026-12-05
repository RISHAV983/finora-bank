/**
 * Account and running-balance helpers for transaction lists.
 *
 * Transactions arrive newest first (the API orders by date, then by when they were recorded).
 * A running balance is the account balance right after a transaction posted, so it is worked
 * out backwards from the account's current balance.
 */

/**
 * The account a transaction belongs to. Transfers and bill payments carry `accountId`. Demo data
 * created before that field existed has none; all of it was seeded into the checking account.
 */
export function accountIdOf(transaction, accounts) {
  if (transaction.accountId) return transaction.accountId;
  return (accounts.find((a) => a.type === 'Checking') ?? accounts[0])?.id ?? null;
}

/**
 * Map of transaction id → balance right after it posted, or null while it is Pending (a pending
 * item has not changed the balance yet). `transactions` must be newest first.
 */
export function runningBalances(transactions, accounts) {
  const running = new Map(accounts.map((a) => [a.id, a.balance]));
  const result = new Map();
  for (const t of transactions) {
    const accountId = accountIdOf(t, accounts);
    if (!running.has(accountId) || String(t.status).toLowerCase() === 'pending') {
      result.set(t.id, null);
      continue;
    }
    const after = running.get(accountId);
    result.set(t.id, after);
    // Amounts are signed (debits negative), so the balance before is after minus the amount.
    running.set(accountId, Math.round((after - Number(t.amount)) * 100) / 100);
  }
  return result;
}
