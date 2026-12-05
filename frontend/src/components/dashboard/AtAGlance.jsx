import { Download, MessageCircle, ShieldCheck, Snowflake } from 'lucide-react';

/**
 * "Banking beyond numbers": four things the app really does, for the public landing page. They
 * describe features, not anyone's data, so they are the same for every visitor.
 */
const FEATURES = [
  {
    Icon: ShieldCheck,
    title: 'Review before you send',
    detail: 'Every transfer and bill payment has a review step.',
  },
  {
    Icon: Snowflake,
    title: 'Freeze a card in one tap',
    detail: 'Lock a card the moment it goes missing, unlock it when found.',
  },
  {
    Icon: MessageCircle,
    title: 'Ask Finora',
    detail: 'Ask about balances, spending and bills in plain words.',
  },
  {
    Icon: Download,
    title: 'Export your activity',
    detail: 'Download an account’s transactions as a spreadsheet file.',
  },
];

export default function AtAGlance() {
  return (
    <section className="glance grid md-split" aria-labelledby="glance-title">
      <div className="glance-copy">
        <span className="glance-arrow glance-arrow-one" aria-hidden="true" />
        <span className="glance-arrow glance-arrow-two" aria-hidden="true" />
        <h2 id="glance-title">Banking beyond numbers</h2>
        <p>Built around you, with a safety check at every step.</p>
      </div>
      <ul className="glance-grid grid cols-2">
        {FEATURES.map(({ Icon, title, detail }) => (
          <li key={title}>
            <span className="glance-icon" aria-hidden="true">
              <Icon size={22} />
            </span>
            <strong>{title}</strong>
            <span className="glance-detail">{detail}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
