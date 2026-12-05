import { ShieldCheck } from 'lucide-react';
import { money } from '../utils/format';

/**
 * Live summary beside the Transfer and Bill payment forms on wide screens (1051px+): it fills
 * the space that sat empty to the right of the form and shows, as the person types, what will
 * happen. Phones and tablets do not show it (CSS): the form already fills those screens, and
 * the review step shows the same facts before anything is sent.
 *
 * Not a live region: it changes on every keystroke, and the review step reads it all out once.
 *
 * - `amount`: the typed amount, shown only when it is a valid amount (`valid`).
 * - `rows`: [{ label, value }] in reading order; an empty value shows as "—".
 */
export default function PaymentSummary({ id, title, amountLabel, amount, valid, rows }) {
  return (
    <aside className="payment-summary" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      <div className={`payment-summary-amount${valid ? '' : ' is-empty'}`}>
        <span>{amountLabel}</span>
        <strong>{valid ? money(Number(amount)) : money(0)}</strong>
      </div>
      <dl className="details payment-summary-rows">
        {rows.map(({ label, value }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value || '—'}</dd>
          </div>
        ))}
      </dl>
      <p className="payment-summary-note">
        <ShieldCheck size={16} aria-hidden="true" />
        You’ll review everything before anything is sent.
      </p>
    </aside>
  );
}
