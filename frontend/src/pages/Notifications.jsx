import { useState } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  Bell,
  CheckCheck,
  ReceiptText,
  ShieldCheck,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { Card, EmptyState, PageHeader } from '../components/UI';
import ResourceGate from '../components/ResourceGate';

// Where a notification leads, inferred from its wording (the API has no link field).
function relatedLink(notification) {
  const text = `${notification.title} ${notification.message}`;
  if (/bill/i.test(text)) {
    const provider = text.match(/Your (.+?) demo payment/)?.[1];
    return {
      to: provider ? `/bills?provider=${encodeURIComponent(provider)}` : '/bills',
      label: 'Pay bill',
    };
  }
  if (/transfer/i.test(text)) return { to: '/transactions', label: 'View activity' };
  return null;
}

// Icon by kind, inferred from the wording like relatedLink above.
function kindOf(notification) {
  const text = `${notification.title} ${notification.message}`;
  if (/bill/i.test(text)) return { kind: 'bill', Icon: ReceiptText };
  if (/transfer/i.test(text)) return { kind: 'transfer', Icon: ArrowLeftRight };
  if (/security|sign-in|signed in|password|login/i.test(text))
    return { kind: 'security', Icon: ShieldCheck };
  return { kind: 'general', Icon: Bell };
}

export default function Notifications() {
  const { notifications, resources, markRead, markAllRead, preferences, notify } = useApp();
  const [error, setError] = useState('');
  const [busyAll, setBusyAll] = useState(false);
  const unreadIds = notifications.filter((n) => !n.read).map((n) => n.id);

  async function onMarkRead(id) {
    setError('');
    try {
      await markRead(id);
      notify('Notification marked as read');
    } catch (e) {
      setError(e.message);
    }
  }
  async function onMarkAll() {
    setError('');
    setBusyAll(true);
    try {
      await markAllRead(unreadIds);
      notify('All notifications marked as read');
    } catch (e) {
      setError(e.message);
    } finally {
      setBusyAll(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Notifications"
        description="Security alerts and account activity."
        action={
          preferences.notifications && unreadIds.length > 0 ? (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onMarkAll}
              disabled={busyAll}
            >
              <CheckCheck size={16} aria-hidden="true" /> Mark all read
            </button>
          ) : null
        }
      />
      {!preferences.notifications ? (
        <Card>
          <h2>Notifications are turned off</h2>
          <p>
            Enable them again in <Link to="/settings">Settings</Link> to see security and payment
            alerts.
          </p>
        </Card>
      ) : (
        <ResourceGate need={[resources.notifications]} label="notifications">
          {error && (
            <div className="form-error" role="alert">
              {error}
            </div>
          )}
          {notifications.length === 0 && (
            <Card>
              <EmptyState
                icon={Bell}
                title="You’re all caught up"
                message="Security alerts, payment updates and reminders will show up here."
              />
            </Card>
          )}
          <div className="notification-list">
            {notifications.map((n) => {
              const link = relatedLink(n);
              const { kind, Icon } = kindOf(n);
              return (
                <Card key={n.id} className={n.read ? 'read' : 'unread'}>
                  <div className="notification-row">
                    <div className={`notification-icon kind-${kind}`}>
                      <Icon size={18} aria-hidden="true" />
                    </div>
                    <div className="notification-body">
                      <h2>
                        {!n.read && <span className="unread-dot" aria-hidden="true" />}
                        {n.title}
                        {!n.read && <span className="sr-only"> (unread)</span>}
                      </h2>
                      <p>{n.message}</p>
                      <small>{n.time}</small>
                    </div>
                    <div className="notification-actions">
                      {link && (
                        <Link className="btn btn-ghost" to={link.to}>
                          {link.label} <ArrowRight size={15} aria-hidden="true" />
                        </Link>
                      )}
                      {!n.read && (
                        <button
                          type="button"
                          className="btn btn-ghost"
                          onClick={() => onMarkRead(n.id)}
                        >
                          <CheckCheck size={16} aria-hidden="true" /> Mark read
                        </button>
                      )}
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        </ResourceGate>
      )}
    </>
  );
}
