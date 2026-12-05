import { ArrowRight, CalendarDays, CheckCircle2, ReceiptText, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { Card, EmptyState, TransactionItem } from '../components/UI';
import HeroBanner, { DashboardAsk } from '../components/dashboard/HeroBanner';
import BalanceSummary from '../components/dashboard/BalanceSummary';
import { daysAgoISO, greeting, money, shortDate } from '../utils/format';
import ResourceGate from '../components/ResourceGate';
import useTransactionDetails from '../hooks/useTransactionDetails';
const SPENDING_DAYS = 30;

export default function Dashboard() {
  const { hrefFor, dialog } = useTransactionDetails();
  const {
    user,
    accounts,
    transactions,
    notifications,
    cards,
    bills,
    resources,
    preferences,
    updatePreference,
  } = useApp();
  // Spending = payments (money out) in the last SPENDING_DAYS days, pending ones included and
  // said so. Money coming in (salary, transfers in) is not spending, so it is not counted.
  const since = daysAgoISO(SPENDING_DAYS);
  const debits = transactions.filter((t) => t.type === 'debit' && t.date >= since);
  const pendingCount = debits.filter((t) => String(t.status).toLowerCase() === 'pending').length;
  const spend = debits.reduce((s, t) => s + Math.abs(t.amount), 0);
  const totalsByCategory = debits.reduce(
    (totals, t) => ({ ...totals, [t.category]: (totals[t.category] || 0) + Math.abs(t.amount) }),
    {},
  );
  const spendingBreakdown = Object.entries(totalsByCategory)
    .map(([label, amount]) => ({
      label,
      amount,
      percentage: spend ? Math.round((amount / spend) * 100) : 0,
    }))
    .sort((a, b) => b.amount - a.amount);
  // Bills have their own home (Upcoming payments) and transfers theirs (Recent activity), so the
  // security card lists security alerts only.
  const securityAlerts = notifications
    .filter((n) => /security|sign-in|signed in|password|login/i.test(`${n.title} ${n.message}`))
    .slice(0, 2);
  return (
    <>
      <HeroBanner
        greeting={user?.name ? `${greeting()}, ${user.name.trim().split(/\s+/)[0]}` : greeting()}
      />
      <ResourceGate
        need={[
          resources.accounts,
          resources.transactions,
          resources.cards,
          resources.notifications,
          resources.bills,
        ]}
        label="your dashboard"
      >
        <BalanceSummary
          accounts={accounts}
          cards={cards}
          bills={bills}
          hidden={preferences.hideBalances}
          onToggleHidden={() => updatePreference('hideBalances', !preferences.hideBalances)}
        />
        {/* Money first, questions second: the Ask Finora bar comes after the balance. */}
        <DashboardAsk />
        <div className="dashboard-grid grid lg-split">
          {/* Two columns on wide screens. Right (narrower): recent activity and upcoming payments.
              Left (wider): spending summary, then security status. Cards keep their content height;
              nothing is stretched, and the two columns come out about the same height. In the
              markup, and so on phones, activity comes first. */}
          <div className="dashboard-stack dashboard-side stack">
            <Card>
              <div className="section-head">
                <div>
                  <h2>Recent activity</h2>
                  <p>Your latest transactions</p>
                </div>
                <Link to="/transactions">
                  View all <ArrowRight size={15} aria-hidden="true" />
                </Link>
              </div>
              {transactions.length === 0 && (
                <EmptyState
                  icon={ReceiptText}
                  title="No activity yet"
                  message="Payments in and out of your accounts will show up here."
                />
              )}
              <div className="transaction-list">
                {transactions.slice(0, 5).map((t) => (
                  <TransactionItem key={t.id} transaction={t} to={hrefFor(t.id)} />
                ))}
              </div>
            </Card>
            <Card className="upcoming-card">
              <div className="section-head">
                <div>
                  <h2>Upcoming payments</h2>
                  <p>Next scheduled items</p>
                </div>
                <CalendarDays size={18} />
              </div>
              {bills.length === 0 && (
                <EmptyState
                  icon={CalendarDays}
                  title="Nothing due"
                  message="Bills you need to pay will show up here."
                />
              )}
              <div className="upcoming-list">
                {bills.map((p) => (
                  <div className="upcoming" key={p.id}>
                    <div className="mini-icon">
                      <ReceiptText size={16} />
                    </div>
                    <div>
                      <strong>{p.provider}</strong>
                      <span>
                        {p.category} · <span className="due-date">due {shortDate(p.dueDate)}</span>
                      </span>
                    </div>
                    <b>{money(p.amount)}</b>
                    <Link
                      className="btn btn-secondary pay-link"
                      to={`/bills?provider=${encodeURIComponent(p.provider)}`}
                      aria-label={`Pay ${p.provider} bill of ${money(p.amount)}`}
                    >
                      Pay
                    </Link>
                  </div>
                ))}
              </div>
            </Card>
          </div>
          <div className="dashboard-stack dashboard-main stack">
            <Card className="spending-card">
              <div className="section-head">
                <div>
                  <h2>Spending summary</h2>
                  {/* The spending total lives with its breakdown instead of in a separate tile. */}
                  <p className="spending-total">
                    <strong>{money(spend)}</strong>
                    <span>
                      {debits.length} payment{debits.length === 1 ? '' : 's'} · last {SPENDING_DAYS}{' '}
                      days
                    </span>
                  </p>
                  <p>
                    By category
                    {pendingCount > 0 &&
                      ` · includes ${pendingCount} pending payment${pendingCount === 1 ? '' : 's'}`}
                  </p>
                </div>
              </div>
              <div className="spending-chart">
                {spendingBreakdown.map(({ label, amount, percentage }) => (
                  <div className="bar-row" key={label}>
                    <div>
                      <span>{label}</span>
                      <strong>
                        {percentage}% · {money(amount)}
                      </strong>
                    </div>
                    <div className="bar">
                      <i style={{ width: `${percentage}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </Card>
            <Card>
              <div className="section-head">
                <div>
                  <h2>Security status</h2>
                  <p>Sign-in and security alerts</p>
                </div>
                <ShieldCheck size={20} />
              </div>
              <div className="security-box">
                <strong>
                  <CheckCircle2 size={16} aria-hidden="true" /> Signed in securely
                </strong>
                <span>
                  Only you can see this account&apos;s data. Log out when you finish on a shared
                  device.
                </span>
              </div>
              {preferences.notifications ? (
                <div className="notification-preview">
                  {securityAlerts.map((n) => (
                    <Link key={n.id} to="/notifications">
                      <span className={n.read ? 'dot muted' : 'dot'} aria-hidden="true" />
                      <div>
                        <strong>{n.title}</strong>
                        <p>{n.message}</p>
                      </div>
                    </Link>
                  ))}
                </div>
              ) : (
                <p className="muted">Notifications are disabled in Settings.</p>
              )}
            </Card>
          </div>
        </div>
      </ResourceGate>
      {dialog}
    </>
  );
}
