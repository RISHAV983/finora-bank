import { useState } from 'react';
import { ArrowRight, Compass, LockKeyhole, ShieldCheck } from 'lucide-react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { Field } from '../components/UI';
import BrandLogo from '../components/BrandLogo';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validate({ registerMode, name, email, password }) {
  const errors = {};
  if (registerMode && name.trim().length < 2) errors.name = 'Enter your name';
  if (!email.trim()) errors.email = 'Enter your email address';
  else if (!EMAIL_PATTERN.test(email.trim())) errors.email = 'Enter an email like name@example.com';
  if (!password) errors.password = 'Enter your password';
  else if (registerMode && password.length < 8) errors.password = 'Use at least 8 characters';
  return errors;
}
export default function Login() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [registerMode, setRegisterMode] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const { user, authReady, login, register, registerDemo } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  // Where to go after signing in: the protected page that sent the visitor here, else the
  // dashboard. A question typed for the assistant on a public page travels along with them.
  const from = location.state?.from;
  const target = from?.pathname
    ? `${from.pathname}${from.search || ''}${from.hash || ''}`
    : '/dashboard';
  const notice = location.state?.notice;
  const ask = location.state?.ask;
  const carried = ask === undefined ? undefined : { ask };
  const goOn = () => navigate(target, { state: carried });
  async function submit(e) {
    e.preventDefault();
    setError('');
    const errors = validate({ registerMode, name, email, password });
    setFieldErrors(errors);
    const firstInvalid = ['name', 'email', 'password'].find((key) => errors[key]);
    if (firstInvalid) {
      document.getElementById(`login-${firstInvalid}`)?.focus();
      return;
    }
    setBusy(true);
    try {
      if (registerMode) await register(name, email, password);
      else await login(email, password);
      goOn();
    } catch (err) {
      setError(err.message || 'Unable to authenticate. Please try again.');
      // Only reset on failure: on success this page is leaving, and a re-render here before the
      // navigation lands would trigger the signed-in redirect below a second time.
      setBusy(false);
    }
  }
  async function exploreDemo() {
    setError('');
    setFieldErrors({});
    setBusy(true);
    try {
      await registerDemo();
      goOn();
    } catch (err) {
      setError(err.message || 'Unable to start the demo. Please try again.');
      setBusy(false);
    }
  }
  if (authReady && user && !busy) return <Navigate to={target} replace state={carried} />;
  return (
    <div className="login-page">
      <div className="login-brand">
        <Link to="/" aria-label="Finora Bank home">
          <BrandLogo title="Finora Bank" gradient />
        </Link>
      </div>
      <div className="login-grid grid md-split">
        <div className="login-copy">
          <span className="eyebrow">Personal banking, redesigned</span>
          <h1>Clarity for every financial decision</h1>
          <p>Transfers, bills, cards and an AI assistant in one calm, simple app.</p>
          <div className="login-points">
            <span>
              <ShieldCheck /> Demo-safe financial actions
            </span>
            <span>
              <LockKeyhole /> Secure demo account authentication
            </span>
          </div>
        </div>
        <form className="login-card" onSubmit={submit} noValidate>
          <span className="eyebrow">{registerMode ? 'Create your account' : 'Welcome back'}</span>
          <h2>{registerMode ? 'Register for Finora' : 'Sign in to Finora'}</h2>
          {notice && (
            <p className="login-notice" role="status">
              {notice}
            </p>
          )}
          {/* Most visitors want a look around, so the demo is the main action, above the form. */}
          <div className="demo-entry">
            <button
              className="btn btn-primary full"
              type="button"
              onClick={exploreDemo}
              disabled={busy}
            >
              <Compass size={17} aria-hidden="true" /> Explore the demo
            </button>
            <p className="muted">No sign-up needed: opens a temporary account with sample data.</p>
          </div>
          <p className="login-divider">
            <span>
              {registerMode ? 'or create your own demo account' : 'or sign in with your account'}
            </span>
          </p>
          {registerMode && (
            <Field id="login-name" label="Full name" error={fieldErrors.name}>
              {(a11y) => (
                <input
                  {...a11y}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  autoComplete="name"
                  maxLength={80}
                  required
                />
              )}
            </Field>
          )}
          <Field id="login-email" label="Email address" error={fieldErrors.email}>
            {(a11y) => (
              <input
                {...a11y}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                type="email"
                autoComplete="email"
                required
              />
            )}
          </Field>
          <Field
            id="login-password"
            label="Password"
            help={registerMode ? 'At least 8 characters' : undefined}
            error={fieldErrors.password}
          >
            {(a11y) => (
              <input
                {...a11y}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                type="password"
                autoComplete={registerMode ? 'new-password' : 'current-password'}
                maxLength={128}
                required
              />
            )}
          </Field>
          {error && (
            <div className="form-error" role="alert">
              {error}
            </div>
          )}
          <button className="btn btn-secondary full" type="submit" disabled={busy}>
            {busy ? 'Please wait…' : registerMode ? 'Create account' : 'Sign in'}{' '}
            <ArrowRight size={17} />
          </button>
          <p className="muted">
            {registerMode ? 'Already registered?' : 'New to Finora?'}{' '}
            <button
              type="button"
              className="text-button"
              onClick={() => {
                setRegisterMode((v) => !v);
                setError('');
                setFieldErrors({});
              }}
            >
              {registerMode ? 'Sign in' : 'Create an account'}
            </button>
          </p>
        </form>
      </div>
      {/* The sign-in page has no demo banner, so this footer is its one demo notice. */}
      <footer className="login-footer">
        Finora is a fictional bank for portfolio demonstration purposes.
      </footer>
    </div>
  );
}
