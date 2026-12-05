import { describe, expect, it } from 'vitest';
import { accountIdOf, runningBalances } from './ledger';

const accounts = [
  { id: 'CHK-001', type: 'Checking', balance: 1000 },
  { id: 'SAV-002', type: 'Savings', balance: 5000 },
];

describe('ledger', () => {
  it('uses accountId when present and falls back to the checking account', () => {
    expect(accountIdOf({ accountId: 'SAV-002' }, accounts)).toBe('SAV-002');
    expect(accountIdOf({}, accounts)).toBe('CHK-001');
  });

  it('works running balances backwards per account, newest first', () => {
    const txns = [
      { id: 'a', amount: -50, status: 'Simulated', accountId: 'CHK-001' },
      { id: 'b', amount: -200, status: 'Completed', accountId: 'SAV-002' },
      { id: 'c', amount: 300, status: 'Completed', accountId: 'CHK-001' },
      { id: 'd', amount: -20.1, status: 'Completed', accountId: 'CHK-001' },
    ];
    const balances = runningBalances(txns, accounts);
    expect(balances.get('a')).toBe(1000);
    expect(balances.get('c')).toBe(1050);
    expect(balances.get('d')).toBe(750);
    expect(balances.get('b')).toBe(5000);
  });

  it('gives pending items no balance and leaves the running total untouched', () => {
    const txns = [
      { id: 'p', amount: -112, status: 'Pending', accountId: 'CHK-001' },
      { id: 'q', amount: -10, status: 'Completed', accountId: 'CHK-001' },
    ];
    const balances = runningBalances(txns, accounts);
    expect(balances.get('p')).toBeNull();
    expect(balances.get('q')).toBe(1000);
  });
});
