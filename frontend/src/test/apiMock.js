import { vi } from 'vitest';

// Test-only fixtures. They mirror the server's demo dataset closely enough for the UI; the app
// itself seeds nothing locally, so every test that renders a page must say what the API returns.
export const fixtures = {
  user: { id: 1, name: 'Sam Rivera', email: 'sam@example.test' },
  accounts: [
    {
      id: 'CHK-001',
      name: 'Everyday Checking',
      type: 'Checking',
      balance: 12840.55,
      available: 12728.55,
      currency: 'USD',
      lastFour: '4821',
    },
    {
      id: 'SAV-002',
      name: 'Growth Savings',
      type: 'Savings',
      balance: 24500,
      available: 24500,
      currency: 'USD',
      lastFour: '9137',
    },
  ],
  transactions: [
    {
      id: 'TX-1',
      date: '2026-11-05',
      description: 'FreshMart Groceries',
      category: 'Groceries',
      amount: -86.42,
      type: 'debit',
      status: 'Completed',
    },
    {
      id: 'TX-2',
      date: '2026-11-04',
      description: 'Salary Deposit',
      category: 'Income',
      amount: 3250,
      type: 'credit',
      status: 'Completed',
    },
  ],
  beneficiaries: [
    { id: 'ben-1', name: 'Ava Johnson', bank: 'Northstar Bank', account: '•••• 7732' },
    { id: 'ben-2', name: 'Liam Chen', bank: 'Finora Bank', account: '•••• 2914' },
  ],
  cards: [
    {
      id: 'card-1',
      name: 'Finora Platinum',
      number: '5308',
      expiry: '08/29',
      status: 'Active',
      frozen: false,
      limit: 8000,
      spent: 1840.25,
    },
  ],
  notifications: [
    { id: 'n1', title: 'Security check complete', message: 'Verified.', time: 'now', read: false },
    { id: 'n2', title: 'Bill due soon', message: 'Metro Energy.', time: 'later', read: true },
  ],
  bills: [
    {
      id: 'bill-1',
      provider: 'Metro Energy',
      category: 'Electricity',
      amount: 124.8,
      dueDate: '2026-11-10',
      status: 'Pending',
    },
  ],
};

const LISTS = ['accounts', 'transactions', 'beneficiaries', 'cards', 'notifications', 'bills'];
const MOCKED = [
  'health',
  'me',
  'login',
  'register',
  'logout',
  'updateCard',
  'markNotificationRead',
  'transfer',
  'billPayment',
  'createBeneficiary',
  'updateBeneficiary',
  ...LISTS,
];

/** Use as: vi.mock('../services/api', async (orig) => (await import('../test/apiMock')).withMockedApi(await orig())) */
export function withMockedApi(actual) {
  const api = { ...actual.api };
  for (const name of MOCKED) api[name] = vi.fn();
  return { ...actual, api };
}

/** Make the mocked API behave like a signed-in session. Call from beforeEach (restoreMocks resets mocks). */
export function armSignedInApi(api, overrides = {}) {
  const data = { ...fixtures, ...overrides };
  // Same hint the real api module sets after sign-in (not imported: that module is being mocked).
  window.localStorage.setItem('finoraSignedIn', '1');
  api.me.mockResolvedValue({ user: data.user, csrfToken: 'csrf-test' });
  api.login.mockResolvedValue({ user: data.user, csrfToken: 'csrf-test' });
  api.logout.mockResolvedValue({ status: 'logged_out' });
  api.health.mockResolvedValue({ status: 'ok', llm: { configured: true } });
  for (const name of LISTS) api[name].mockResolvedValue(data[name]);
  return data;
}
