import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  LogIn,
  AlertCircle,
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  Check,
  ChevronRight,
  Inbox,
  Loader2,
  MoreHorizontal,
  X,
} from 'lucide-react';
import { money, date } from '../utils/format';
import { useApp } from '../context/AppContext';

export function Button({ children, variant = 'primary', className = '', ...props }) {
  return (
    <button className={`btn btn-${variant} ${className}`} {...props}>
      {children}
    </button>
  );
}
export function Card({ children, className = '' }) {
  return <section className={`panel ${className}`}>{children}</section>;
}
export function LoadingState({ label = 'Loading…' }) {
  return (
    <div className="state">
      <Loader2 className="spin" size={22} />
      <span>{label}</span>
    </div>
  );
}
export function ErrorState({ message = 'Unable to load this section.', retry }) {
  return (
    <div className="state error">
      <AlertCircle size={22} />
      <span>{message}</span>
      {retry && (
        <Button variant="ghost" onClick={retry}>
          Retry
        </Button>
      )}
    </div>
  );
}
/**
 * An empty list: a yellow "sun" badge (the landing page's illustration style, so the brand
 * yellow appears inside the app too), a title, one line on what will appear here, and an
 * optional next step. Yellow is the brand colour here, not a warning.
 */
export function EmptyState({
  title = 'Nothing here yet',
  message = 'There is no data to display.',
  icon: Icon = Inbox,
  action = null,
}) {
  return (
    <div className="state empty-state">
      <span className="empty-state-art" aria-hidden="true">
        <Icon size={26} strokeWidth={2} />
      </span>
      <div className="empty-state-copy">
        <strong>{title}</strong>
        <p>{message}</p>
        {action && <div className="empty-state-action">{action}</div>}
      </div>
    </div>
  );
}
export function StatusBadge({ status }) {
  return <span className={`badge badge-${status.toLowerCase()}`}>{status}</span>;
}
/**
 * A transaction's status only needs a badge when it asks for attention (Pending, Failed…).
 * Completed is the normal state, so it shows nothing rather than a green badge on every row.
 */
export function TransactionStatus({ status }) {
  if (!status || status.toLowerCase() === 'completed') return null;
  return <StatusBadge status={status} />;
}
/**
 * One transaction as a row. `account` (a name) and `balance` (running balance after it, or null
 * while pending) are optional extras the Activity list shows on phones.
 */
export function TransactionItem({ transaction, to, account, balance }) {
  const credit = transaction.type === 'credit';
  const Row = to ? Link : 'div';
  const showBalance = balance !== undefined;
  return (
    <Row className={`transaction-item${to ? ' transaction-link' : ''}`} {...(to ? { to } : {})}>
      <div className={`transaction-icon ${credit ? 'credit' : 'debit'}`}>
        {credit ? <ArrowDownLeft size={17} /> : <ArrowUpRight size={17} />}
      </div>
      <div className="transaction-main">
        <strong>
          {transaction.description} <TransactionStatus status={transaction.status} />
        </strong>
        <span>
          {transaction.category} · {date(transaction.date)}
          {account ? ` · ${account}` : ''}
        </span>
      </div>
      <div className="transaction-figures">
        <div className={`amount ${credit ? 'positive' : 'negative'}`}>
          {credit ? '+' : ''}
          {money(transaction.amount)}
        </div>
        {showBalance && (
          <small className="transaction-balance">
            {balance === null ? 'Not yet in balance' : `Balance ${money(balance)}`}
          </small>
        )}
      </div>
      {to && <ChevronRight className="transaction-chevron" size={16} aria-hidden="true" />}
    </Row>
  );
}
/** Page title block. `back` ({ to, label }) puts a back link top-left, above the title. */
export function PageHeader({ eyebrow, title, description, action, back }) {
  return (
    <div className="page-header row-between align-end">
      <div>
        {back && (
          <Link to={back.to} className="back-link">
            <ArrowLeft size={16} aria-hidden="true" /> {back.label}
          </Link>
        )}
        {eyebrow && <span className="eyebrow">{eyebrow}</span>}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {action}
    </div>
  );
}
/**
 * "⋯" button that opens a small list of secondary actions. Same pattern as the account menu in
 * the header: a button with aria-expanded controlling a panel. Escape or a click outside closes
 * it and returns focus to the button. Each item's onSelect receives the ⋯ button, so a dialog it
 * opens can hand focus back there when it closes.
 */
export function MoreMenu({
  label,
  items,
  icon: ButtonIcon = MoreHorizontal,
  buttonClassName = 'more-button',
  disabled = false,
  title,
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);
  const buttonRef = useRef(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return undefined;
    function onPointerDown(event) {
      if (!wrapRef.current?.contains(event.target)) setOpen(false);
    }
    function onKeyDown(event) {
      if (event.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    }
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div className="more-menu" ref={wrapRef}>
      <button
        type="button"
        ref={buttonRef}
        className={buttonClassName}
        aria-label={label}
        title={title}
        aria-expanded={open}
        aria-controls={panelId}
        disabled={disabled}
        onClick={() => setOpen((value) => !value)}
      >
        <ButtonIcon size={20} aria-hidden="true" />
      </button>
      <ul id={panelId} className="more-panel" hidden={!open}>
        {items.map(({ key, label: itemLabel, icon: Icon, onSelect, current }) => (
          <li key={key ?? itemLabel}>
            <button
              type="button"
              className={`menu-item${current ? ' is-current' : ''}`}
              aria-current={current ? 'true' : undefined}
              onClick={() => {
                setOpen(false);
                onSelect(buttonRef.current);
              }}
            >
              {Icon && <Icon size={17} aria-hidden="true" />} {itemLabel}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

const BANNER_KEY = 'finoraDemoBannerDismissed';
function bannerDismissed() {
  try {
    return window.sessionStorage.getItem(BANNER_KEY) === '1';
  } catch {
    return false;
  }
}
export function DemoBanner() {
  const [hidden, setHidden] = useState(bannerDismissed);
  if (hidden) return null;
  function dismiss() {
    try {
      window.sessionStorage.setItem(BANNER_KEY, '1');
    } catch {
      /* Storage may be unavailable; the banner still hides for this page view. */
    }
    setHidden(true);
  }
  return (
    <div className="demo-banner">
      {/* Full sentence from 1024px; one short line below so the notice never wraps. */}
      <strong>
        <span className="banner-long">Demo environment</span>
        <span className="banner-short">Demo</span>
      </strong>
      <span className="banner-long">
        All balances, cards and transactions are simulated portfolio data. No real financial
        transaction can be performed.
      </span>
      <span className="banner-short">Simulated data, no real money.</span>
      <button
        type="button"
        className="banner-dismiss"
        onClick={dismiss}
        aria-label="Dismiss demo environment notice"
      >
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  );
}

/**
 * Ordered step indicator: a numbered marker per step joined by a line. Completed steps show a
 * check, the current one is filled and has aria-current="step", upcoming ones are outlined.
 */
export function Steps({ steps, current }) {
  return (
    <ol className="steps" aria-label="Progress">
      {steps.map((label, index) => {
        const number = index + 1;
        const state = number < current ? 'done' : number === current ? 'current' : 'upcoming';
        return (
          <li
            key={label}
            className={`step step-${state}`}
            aria-current={state === 'current' ? 'step' : undefined}
          >
            <span className="step-marker" aria-hidden="true">
              {state === 'done' ? <Check size={14} strokeWidth={3} /> : number}
            </span>
            <span className="step-label">
              <span className="sr-only">Step {number}: </span>
              {label}
            </span>
            {state === 'done' && <span className="sr-only"> (completed)</span>}
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Labelled form field with optional helper text and an inline error. The error is announced
 * (role="alert") and linked to the control through aria-describedby.
 */
export function Field({ id, label, optional, help, error, className = '', children }) {
  const describedBy = [help ? `${id}-help` : null, error ? `${id}-error` : null]
    .filter(Boolean)
    .join(' ');
  const control =
    typeof children === 'function'
      ? children({
          id,
          'aria-invalid': error ? true : undefined,
          'aria-describedby': describedBy || undefined,
        })
      : children;
  return (
    <div className={`field ${className}`}>
      <label htmlFor={id}>
        {label}
        {optional && <span className="optional"> (optional)</span>}
      </label>
      {control}
      {help && (
        <small id={`${id}-help`} className="field-help">
          {help}
        </small>
      )}
      {error && (
        <p id={`${id}-error`} className="field-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/** Money input with a visual "$" prefix; the symbol is decorative so the label stays "Amount". */
export function AmountInput(props) {
  return (
    <div className="input-prefix">
      <span aria-hidden="true">$</span>
      <input inputMode="decimal" placeholder="0.00" autoComplete="off" {...props} />
    </div>
  );
}

/** Short-lived confirmation message. Rendered only while a toast is showing. */
export function Toaster() {
  const { toast, dismissToast } = useApp();
  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(dismissToast, 4000);
    return () => window.clearTimeout(timer);
  }, [toast, dismissToast]);
  if (!toast) return null;
  return (
    <div className="toast" role="status" aria-live="polite">
      <span>{toast.message}</span>
      {toast.actionLabel && (
        <button
          type="button"
          className="toast-action"
          onClick={() => {
            dismissToast();
            toast.onAction?.();
          }}
        >
          {toast.actionLabel}
        </button>
      )}
      <button
        type="button"
        className="toast-close"
        onClick={dismissToast}
        aria-label="Dismiss message"
      >
        <X size={15} aria-hidden="true" />
      </button>
    </div>
  );
}

/**
 * A link to a signed-in page from a public page. Visitors see where it really goes ("Sign in to
 * pay a bill", with a sign-in icon); signed-in users see the plain action ("Pay a bill"). After
 * signing in, the visitor lands on the page they asked for.
 */
export function SignInLink({ to, children, className = 'btn btn-primary', ...rest }) {
  const { user } = useApp() ?? {}; // no provider (isolated tests) = a visitor
  const action = String(children);
  const label = user ? action : `Sign in to ${action.charAt(0).toLowerCase()}${action.slice(1)}`;
  return (
    <Link className={className} to={to} {...rest}>
      {!user && <LogIn size={16} aria-hidden="true" />}
      {label}
    </Link>
  );
}
