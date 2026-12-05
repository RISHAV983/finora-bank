import { CreditCard, Lock, Unlock } from 'lucide-react';
import { useState } from 'react';
import { useApp } from '../context/AppContext';
import { Card, PageHeader, StatusBadge } from '../components/UI';
import { maskedNumber, money } from '../utils/format';
import ResourceGate from '../components/ResourceGate';
export default function Cards() {
  const { user, cards, resources, setCardFrozen, notify } = useApp();
  const [pendingId, setPendingId] = useState('');
  const [error, setError] = useState('');
  // Freezing is instant and reversible, so it is confirmed with an Undo toast rather than a
  // blocking dialog.
  async function setFrozen(card, frozen, { offerUndo = true } = {}) {
    setPendingId(card.id);
    setError('');
    try {
      await setCardFrozen(card.id, frozen);
      notify(
        frozen ? `${card.name} frozen. New payments are blocked.` : `${card.name} unfrozen.`,
        offerUndo
          ? {
              actionLabel: 'Undo',
              onAction: () => setFrozen(card, !frozen, { offerUndo: false }),
            }
          : {},
      );
    } catch (e) {
      setError(e.message);
    } finally {
      setPendingId('');
    }
  }
  return (
    <>
      <PageHeader title="Cards" description="View and manage your Finora cards." />
      <ResourceGate need={[resources.cards]} label="cards">
        {error && (
          <div className="form-error" role="alert">
            {error}
          </div>
        )}
        <div className="cards-grid grid">
          {cards.map((c) => {
            // The big number and the bar show the same thing: what is still available.
            const available = Math.max(0, c.limit - c.spent);
            const availableShare = c.limit > 0 ? Math.min(100, (available / c.limit) * 100) : 0;
            return (
              <Card key={c.id} className={`card-management${c.frozen ? ' is-frozen' : ''}`}>
                <div
                  className={`bank-card tier-${c.name.replace(/^finora\s*/i, '').toLowerCase()}`}
                >
                  <div className="card-brand">
                    FINORA <span>{c.name.replace(/^finora\s*/i, '').toUpperCase()}</span>
                  </div>
                  <CreditCard />
                  <strong>•••• •••• •••• {c.number}</strong>
                  <div>
                    <span>
                      CARDHOLDER
                      <br />
                      <b>{(user?.name || 'Demo user').toUpperCase()}</b>
                    </span>
                    <span>
                      EXPIRES
                      <br />
                      <b>{c.expiry}</b>
                    </span>
                  </div>
                </div>
                {/* Details sit beside the card: the limit and the freeze action on the left, the
                    card's facts on the right (stacked under each other on narrow screens). */}
                <div className="card-info">
                  <div className="card-info-main">
                    <div className="card-title">
                      <h2>{c.name}</h2>
                      <StatusBadge status={c.status} />
                    </div>
                    {c.frozen && (
                      <p className="frozen-note">Card frozen: new payments are blocked</p>
                    )}
                    <div className="limit">
                      <span id={`limit-label-${c.id}`}>Available limit</span>
                      <strong>{money(available)}</strong>
                      {/* Filled part = available, matching the number above. */}
                      <div
                        className="limit-bar"
                        role="meter"
                        aria-labelledby={`limit-label-${c.id}`}
                        aria-valuemin={0}
                        aria-valuemax={c.limit}
                        aria-valuenow={available}
                        aria-valuetext={`${money(available)} of ${money(c.limit)} available`}
                      >
                        <i style={{ width: `${availableShare}%` }} />
                      </div>
                      <small className="limit-caption">
                        <span>
                          {Math.round(availableShare)}% of {money(c.limit)} available
                        </span>
                        <span>{money(c.spent)} used</span>
                      </small>
                    </div>
                    <button
                      type="button"
                      className={`btn ${c.frozen ? 'btn-primary' : 'btn-secondary'} full`}
                      disabled={pendingId === c.id}
                      onClick={() => setFrozen(c, !c.frozen)}
                    >
                      {c.frozen ? (
                        <>
                          <Unlock size={16} /> Unfreeze demo card
                        </>
                      ) : (
                        <>
                          <Lock size={16} /> Freeze demo card
                        </>
                      )}
                    </button>
                  </div>
                  <div className="card-facts">
                    <h3>Card details</h3>
                    <dl className="details">
                      <div>
                        <dt>Card number</dt>
                        <dd>{maskedNumber(c.number)}</dd>
                      </div>
                      <div>
                        <dt>Expires</dt>
                        <dd>{c.expiry}</dd>
                      </div>
                      <div>
                        <dt>Cardholder</dt>
                        <dd>{user?.name || 'Demo user'}</dd>
                      </div>
                      <div>
                        <dt>Credit limit</dt>
                        <dd>{money(c.limit)}</dd>
                      </div>
                      <div>
                        <dt>Payments</dt>
                        <dd>{c.frozen ? 'Blocked' : 'Allowed'}</dd>
                      </div>
                    </dl>
                    <p className="card-demo-note">
                      Full card numbers are never shown or stored in this portfolio.
                    </p>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      </ResourceGate>
    </>
  );
}
