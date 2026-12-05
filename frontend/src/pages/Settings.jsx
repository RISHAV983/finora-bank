import { Bell, Eye, ShieldCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Card, PageHeader } from '../components/UI';

export default function Settings() {
  const { preferences, updatePreference, notify } = useApp();
  const settings = [
    {
      key: 'notifications',
      title: 'Notifications',
      description: 'Show security and payment alerts.',
      Icon: Bell,
    },
    {
      key: 'compact',
      title: 'Compact transaction view',
      description: 'Use denser rows when reviewing activity.',
      Icon: Eye,
    },
  ];

  return (
    <>
      {/* The switches are the settings you can change. The demo status is not a setting: the
          demo banner and the footer already say it. Payment review is shown, but as a fixed
          protection, not a switch: in a bank it must not be optional. */}
      <PageHeader title="Settings" description="Choose how Finora alerts you and shows activity." />
      <div className="settings-list stack">
        {settings.map(({ key, title, description, Icon }) => (
          <Card key={key}>
            <div className="setting">
              <div className="setting-icon">
                <Icon aria-hidden="true" />
              </div>
              <div>
                <h2>{title}</h2>
                <p>{description}</p>
              </div>
              <button
                type="button"
                className={`switch ${preferences[key] ? 'on' : ''}`}
                onClick={() => {
                  updatePreference(key, !preferences[key]);
                  notify(`${title} turned ${preferences[key] ? 'off' : 'on'}`);
                }}
                aria-label={`${preferences[key] ? 'Disable' : 'Enable'} ${title.toLowerCase()}`}
                aria-pressed={preferences[key]}
              >
                <i />
              </button>
            </div>
          </Card>
        ))}
        <Card className="setting-fixed">
          <div className="setting">
            <div className="setting-icon">
              <ShieldCheck aria-hidden="true" />
            </div>
            <div>
              <h2>Review before every payment</h2>
              <p>
                Every transfer and bill payment shows a review step before anything is sent. This
                protection can’t be turned off.
              </p>
              {/* Under the text rather than beside it, so phones keep the full line width. */}
              <span className="badge setting-always-on">Always on</span>
            </div>
          </div>
        </Card>
      </div>
    </>
  );
}
