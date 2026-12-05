import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  api,
  clearSession,
  hasSessionHint,
  markSignedIn,
  purgeLegacyToken,
  SESSION_EXPIRED_EVENT,
} from '../services/api';
import { useFetch } from '../hooks/useFetch';
const AppContext = createContext(null);
const PREFERENCES_KEY = 'finoraPreferences';
// hideBalances: the dashboard's hide/show eye. Remembered so balances stay hidden next visit.
// There is no setting to skip the review step: every transfer and bill payment is reviewed.
// An old stored "security" value is ignored, because only these keys are read back.
const DEFAULT_PREFERENCES = {
  notifications: true,
  compact: false,
  hideBalances: false,
};
const NO_RECORDS = [];
function readStoredJson(key, fallback) {
  try {
    const value = window.localStorage.getItem(key);
    return value ? JSON.parse(value) : fallback;
  } catch {
    return fallback;
  }
}
function writeStoredJson(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* Storage may be unavailable. */
  }
}
function readPreferences() {
  const stored = readStoredJson(PREFERENCES_KEY, {});
  const candidate = stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {};
  return Object.fromEntries(
    Object.entries(DEFAULT_PREFERENCES).map(([key, fallback]) => [
      key,
      typeof candidate[key] === 'boolean' ? candidate[key] : fallback,
    ]),
  );
}

// One server-backed list: the data plus a stable status object ({ loading, loaded, error, retry}).
function useResource(fetcher, options) {
  const { data, setData, loading, loaded, error, retry } = useFetch(fetcher, NO_RECORDS, options);
  const status = useMemo(
    () => ({ loading, loaded, error, retry }),
    [loading, loaded, error, retry],
  );
  return { data, setData, status };
}

const replaceById = (item) => (items) =>
  items.map((existing) => (existing.id === item.id ? item : existing));

export function AppProvider({ children }) {
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [preferences, setPreferences] = useState(readPreferences);
  const [toast, setToast] = useState(null);
  // One toast at a time; a new message replaces the current one.
  const notify = useCallback((message, options = {}) => {
    setToast({ id: Date.now(), message, ...options });
  }, []);
  const dismissToast = useCallback(() => setToast(null), []);

  // Every list below belongs to the signed-in user and lives on the server, so the screens and the
  // chatbot read the same records. Nothing is seeded in the browser. Signing out (or a different
  // user signing in) clears the lists, so one person's data is never shown to the next.
  const fetchOptions = { enabled: Boolean(user), resetKey: user?.id };
  const accounts = useResource(api.accounts, fetchOptions);
  const transactions = useResource(api.transactions, fetchOptions);
  const beneficiaries = useResource(api.beneficiaries, fetchOptions);
  const cards = useResource(api.cards, fetchOptions);
  const notifications = useResource(api.notifications, fetchOptions);
  const bills = useResource(api.bills, fetchOptions);

  useEffect(() => {
    let active = true;
    purgeLegacyToken();
    if (!hasSessionHint()) {
      setAuthReady(true);
      return () => {
        active = false;
      };
    }
    api
      .me()
      .then(({ user: current }) => {
        if (active) setUser(current);
      })
      .catch(() => {
        clearSession();
        if (active) setUser(null);
      })
      .finally(() => {
        if (active) setAuthReady(true);
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    function onSessionExpired() {
      setUser(null);
    }
    window.addEventListener(SESSION_EXPIRED_EVENT, onSessionExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onSessionExpired);
  }, []);
  const login = useCallback(async (email, password) => {
    const result = await api.login({ email, password });
    markSignedIn();
    setUser(result.user);
    return result.user;
  }, []);
  const register = useCallback(async (name, email, password) => {
    const result = await api.register({ name, email, password });
    markSignedIn();
    setUser(result.user);
    return result.user;
  }, []);
  // Creates a throwaway account through the normal register API so reviewers can look around
  // without inventing credentials. Nothing about it is special on the server.
  const registerDemo = useCallback(async () => {
    const id =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    const password = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
    return register('Demo User', `demo-${id}@example.test`, password);
  }, [register]);
  const logout = useCallback(async () => {
    try {
      if (hasSessionHint()) await api.logout();
    } catch {
      /* The session is cleared locally even if the server could not be reached. */
    } finally {
      clearSession();
      setUser(null);
    }
  }, []);

  // Actions persist on the server first and then show the server's answer. If the request fails
  // the error is thrown to the page and nothing on screen changes.
  const { data: cardList, setData: setCards } = cards;
  const setCardFrozen = useCallback(
    async (id, frozen) => {
      const updated = await api.updateCard(id, frozen);
      setCards(replaceById(updated));
      return updated;
    },
    [setCards],
  );
  const toggleCard = useCallback(
    async (id) => {
      const card = cardList.find((item) => item.id === id);
      if (!card) return null;
      const updated = await api.updateCard(id, !card.frozen);
      setCards(replaceById(updated));
      return updated;
    },
    [cardList, setCards],
  );
  const { setData: setNotifications } = notifications;
  const markRead = useCallback(
    async (id) => {
      const updated = await api.markNotificationRead(id);
      setNotifications(replaceById(updated));
      return updated;
    },
    [setNotifications],
  );
  const markAllRead = useCallback(
    async (ids) => {
      const updated = await Promise.all(ids.map((id) => api.markNotificationRead(id)));
      setNotifications((items) =>
        items.map((item) => updated.find((u) => u.id === item.id) || item),
      );
      return updated;
    },
    [setNotifications],
  );
  const { setData: setAccounts } = accounts;
  const { setData: setTransactions } = transactions;
  // Called with the response of a simulated transfer or bill payment, which carries the new
  // transaction and the updated account exactly as the server (and the chatbot) now see them.
  const applyPayment = useCallback(
    ({ transaction, account }) => {
      if (account) setAccounts(replaceById(account));
      if (transaction)
        setTransactions((items) => [transaction, ...items.filter((t) => t.id !== transaction.id)]);
    },
    [setAccounts, setTransactions],
  );
  const { setData: setBeneficiaries } = beneficiaries;
  const saveBeneficiary = useCallback(
    async ({ id, name, bank, lastFour }) => {
      const payload = { name, bank, lastFour };
      const saved = id
        ? await api.updateBeneficiary(id, payload)
        : await api.createBeneficiary(payload);
      setBeneficiaries((items) =>
        id ? items.map((item) => (item.id === saved.id ? saved : item)) : [...items, saved],
      );
      return saved;
    },
    [setBeneficiaries],
  );
  const updatePreference = useCallback(
    (key, checked) => setPreferences((current) => ({ ...current, [key]: checked })),
    [],
  );
  useEffect(() => {
    writeStoredJson(PREFERENCES_KEY, preferences);
  }, [preferences]);
  const value = useMemo(
    () => ({
      user,
      authReady,
      accounts: accounts.data,
      transactions: transactions.data,
      beneficiaries: beneficiaries.data,
      cards: cards.data,
      notifications: notifications.data,
      bills: bills.data,
      resources: {
        accounts: accounts.status,
        transactions: transactions.status,
        beneficiaries: beneficiaries.status,
        cards: cards.status,
        notifications: notifications.status,
        bills: bills.status,
      },
      preferences,
      toast,
      notify,
      dismissToast,
      login,
      register,
      registerDemo,
      logout,
      toggleCard,
      setCardFrozen,
      markRead,
      markAllRead,
      applyPayment,
      saveBeneficiary,
      updatePreference,
    }),
    [
      user,
      authReady,
      accounts.data,
      accounts.status,
      transactions.data,
      transactions.status,
      beneficiaries.data,
      beneficiaries.status,
      cards.data,
      cards.status,
      notifications.data,
      notifications.status,
      bills.data,
      bills.status,
      preferences,
      toast,
      notify,
      dismissToast,
      login,
      register,
      registerDemo,
      logout,
      toggleCard,
      setCardFrozen,
      markRead,
      markAllRead,
      applyPayment,
      saveBeneficiary,
      updatePreference,
    ],
  );
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
export const useApp = () => useContext(AppContext);
