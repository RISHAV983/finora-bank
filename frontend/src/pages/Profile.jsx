import { LockKeyhole, Mail, Phone, ShieldCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Card, Field, PageHeader } from '../components/UI';
import { initials, shortEmail } from '../utils/format';
export default function Profile() {
  const { user } = useApp();
  return (
    <>
      <PageHeader title="Profile" description="Your basic profile information." />
      {/* One column: the page is 800px wide, and two columns squeezed "Your privacy" into a
          strip about 190px wide. */}
      <div className="profile-grid stack">
        <Card className="profile-summary">
          <div className="avatar huge" aria-hidden="true">
            {initials(user?.name)}
          </div>
          <h2>{user?.name || 'Demo user'}</h2>
          <p title={user?.email || ''}>{shortEmail(user?.email)}</p>
          <span className="badge badge-completed">
            <ShieldCheck size={14} /> Signed in
          </span>
        </Card>
        <Card className="profile-details">
          <h2>Personal information</h2>
          <p className="profile-note">Demo profile: editing is disabled.</p>
          <div className="form-grid grid">
            <Field id="profile-name" label="Full name">
              <input id="profile-name" value={user?.name || ''} readOnly />
            </Field>
            <Field id="profile-email" label="Email address">
              <div className="input-with-icon">
                <Mail size={16} aria-hidden="true" />
                <input
                  id="profile-email"
                  value={shortEmail(user?.email)}
                  title={user?.email || ''}
                  readOnly
                />
              </div>
            </Field>
            <Field id="profile-phone" label="Phone number">
              <div className="input-with-icon">
                <Phone size={16} aria-hidden="true" />
                <input id="profile-phone" value="+1 (555) 014-2048" readOnly />
              </div>
            </Field>
            <Field id="profile-type" label="Profile type">
              <input id="profile-type" value="Personal" readOnly />
            </Field>
          </div>
        </Card>
        <Card>
          <div className="section-head">
            <div>
              <h2>Your privacy</h2>
              <p>What Finora keeps about you</p>
            </div>
            <LockKeyhole aria-hidden="true" />
          </div>
          <p className="muted">
            Only your name, email address and password, and the password is stored securely. We
            never ask for ID documents or for details from another bank.
          </p>
        </Card>
      </div>
    </>
  );
}
