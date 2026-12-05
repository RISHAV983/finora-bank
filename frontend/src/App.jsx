import { useRef } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import Layout from './components/Layout';
import PublicLayout from './components/PublicLayout';
import { useApp } from './context/AppContext';
import Home from './pages/Home';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Accounts from './pages/Accounts';
import AccountDetails from './pages/AccountDetails';
import Transactions from './pages/Transactions';
import Transfer from './pages/Transfer';
import Bills from './pages/Bills';
import Beneficiaries from './pages/Beneficiaries';
import Cards from './pages/Cards';
import Notifications from './pages/Notifications';
import Profile from './pages/Profile';
import Settings from './pages/Settings';
import NotFound from './pages/NotFound';
function Protected() {
  const { user, authReady } = useApp();
  const location = useLocation();
  const wasSignedIn = useRef(false);
  if (!authReady) return null;
  if (user) {
    wasSignedIn.current = true;
    return <Outlet />;
  }
  // A visitor who opened a protected page directly returns to it after signing in. Someone who
  // just logged out starts fresh, so their next sign-in opens the dashboard.
  const state = wasSignedIn.current ? undefined : { from: location };
  return <Navigate to="/login" replace state={state} />;
}
export default function App() {
  return (
    <Routes>
      <Route element={<PublicLayout />}>
        <Route index element={<Home />} />
      </Route>
      <Route path="/login" element={<Login />} />
      <Route element={<Protected />}>
        <Route element={<Layout />}>
          <Route path="dashboard" element={<Dashboard />} />
          <Route path="accounts" element={<Accounts />} />
          <Route path="accounts/:id" element={<AccountDetails />} />
          <Route path="transactions" element={<Transactions />} />
          <Route path="transfer" element={<Transfer />} />
          <Route path="bills" element={<Bills />} />
          <Route path="beneficiaries" element={<Beneficiaries />} />
          <Route path="cards" element={<Cards />} />
          <Route path="notifications" element={<Notifications />} />
          <Route path="profile" element={<Profile />} />
          <Route path="settings" element={<Settings />} />
          {/* The assistant is a chat on every page, not a page of its own. Old links and
              bookmarks to /assistant open the dashboard with the chat already open. */}
          <Route
            path="assistant"
            element={<Navigate to="/dashboard" replace state={{ ask: '' }} />}
          />
        </Route>
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
