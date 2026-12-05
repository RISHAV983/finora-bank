import { ArrowRight, Landmark } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { Card, PageHeader } from '../components/UI';
import { maskedNumber, money } from '../utils/format';
import ResourceGate from '../components/ResourceGate';
export default function Accounts() {
  const { accounts, resources } = useApp();
  return (
    <>
      <PageHeader title="Accounts" description="Your checking and savings accounts at a glance." />
      <ResourceGate need={[resources.accounts]} label="accounts">
        <div className="account-grid grid sm-cols-2">
          {accounts.map((a) => (
            <Card key={a.id} className="account-card">
              <div className="account-top">
                <div className="account-icon">
                  <Landmark size={21} />
                </div>
                <span>{a.type}</span>
              </div>
              <h2>{a.name}</h2>
              <span className="muted">{maskedNumber(a.lastFour)}</span>
              <strong className="account-balance">{money(a.balance)}</strong>
              <div className="account-available">
                <span>Available</span>
                <b>{money(a.available)}</b>
              </div>
              <Link className="text-link" to={`/accounts/${a.id}`}>
                View account details <ArrowRight size={15} />
              </Link>
            </Card>
          ))}
        </div>
      </ResourceGate>
    </>
  );
}
