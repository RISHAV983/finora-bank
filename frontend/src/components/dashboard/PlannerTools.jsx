import { useRef, useState } from 'react';
import { Car, House, PiggyBank, RotateCcw, UserRound } from 'lucide-react';
import { depositSummary, loanSummary } from '../../utils/planner';

const fmt = (n) => `$${Math.round(n).toLocaleString('en-US')}`;
/** Digits with thousands separators, as the results show them ("25,000"). */
const withCommas = (n) => Math.round(n).toLocaleString('en-US');

// Ranges are illustrative for the demo; nothing here is a real offer.
const PLANS = [
  {
    id: 'personal',
    label: 'Personal loan',
    Icon: UserRound,
    kind: 'loan',
    amount: { label: 'Loan amount', min: 1000, max: 100000, step: 500, value: 25000 },
    years: { min: 1, max: 7, value: 5 },
    rate: { min: 8, max: 24, step: 0.25, value: 10.25 },
  },
  {
    id: 'home',
    label: 'Home loan',
    Icon: House,
    kind: 'loan',
    amount: { label: 'Loan amount', min: 20000, max: 1000000, step: 5000, value: 250000 },
    years: { min: 5, max: 30, value: 20 },
    rate: { min: 7, max: 12, step: 0.05, value: 8.5 },
  },
  {
    id: 'deposit',
    label: 'Fixed deposit',
    Icon: PiggyBank,
    kind: 'deposit',
    amount: { label: 'Deposit amount', min: 500, max: 100000, step: 500, value: 10000 },
    years: { min: 1, max: 10, value: 3 },
    rate: { min: 3, max: 8, step: 0.05, value: 6.5 },
  },
  {
    id: 'car',
    label: 'Car loan',
    Icon: Car,
    kind: 'loan',
    amount: { label: 'Loan amount', min: 5000, max: 150000, step: 500, value: 30000 },
    years: { min: 1, max: 8, value: 5 },
    rate: { min: 8, max: 16, step: 0.05, value: 9.5 },
  },
];

const initialValues = (plan) => ({
  amount: plan.amount.value,
  years: plan.years.value,
  rate: plan.rate.value,
});

/**
 * One labelled slider with a matching number box; the box is clamped on blur or Enter.
 * Dollar amounts are shown with thousands separators ("25,000"), so that box is a text field
 * with a numeric keypad; commas or a "$" typed into it are ignored. Tenure shows its unit.
 */
function SliderField({ id, label, unit, min, max, step = 1, value, onChange, minLabel, maxLabel }) {
  const [draft, setDraft] = useState(null);
  const percent = ((value - min) / (max - min)) * 100;
  const isMoney = unit === '$';
  function commit(raw) {
    const n = Number(String(raw).replace(/[,$\s]/g, ''));
    if (String(raw).trim() !== '' && Number.isFinite(n)) onChange(Math.min(max, Math.max(min, n)));
    setDraft(null);
  }
  return (
    <div className="planner-field">
      <div className="planner-field-head">
        <label htmlFor={`${id}-range`}>{label}</label>
        <span className="planner-number">
          {isMoney && <span aria-hidden="true">$</span>}
          <input
            type={isMoney ? 'text' : 'number'}
            inputMode={isMoney ? 'numeric' : undefined}
            aria-label={`${label}${unit === '%' ? ' (% per year)' : unit === 'yrs' ? ' (years)' : ' (dollars)'}`}
            {...(isMoney ? {} : { min, max, step })}
            value={draft ?? (isMoney ? withCommas(value) : value)}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={(event) => commit(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') commit(event.currentTarget.value);
            }}
          />
          {unit === '%' && <span aria-hidden="true">%</span>}
          {unit === 'yrs' && (
            <span className="planner-unit" aria-hidden="true">
              {value === 1 ? 'year' : 'years'}
            </span>
          )}
        </span>
      </div>
      <input
        id={`${id}-range`}
        type="range"
        className="planner-range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        style={{ '--fill': `${percent}%` }}
      />
      <div className="planner-limits" aria-hidden="true">
        <span>{minLabel}</span>
        <span>{maxLabel}</span>
      </div>
    </div>
  );
}

/** "Simplify financial planning with the right tools": loan EMI and deposit calculators. */
export default function PlannerTools() {
  const [tab, setTab] = useState(0);
  const [values, setValues] = useState(() => PLANS.map(initialValues));
  const tabRefs = useRef([]);
  const plan = PLANS[tab];
  const current = values[tab];
  const set = (key) => (next) =>
    setValues((all) => all.map((v, i) => (i === tab ? { ...v, [key]: next } : v)));

  const isLoan = plan.kind === 'loan';
  const result = isLoan
    ? loanSummary(current.amount, current.rate, current.years)
    : depositSummary(current.amount, current.rate, current.years);

  function selectTab(next) {
    const index = (next + PLANS.length) % PLANS.length;
    setTab(index);
    tabRefs.current[index]?.focus();
  }
  function onTabKey(event) {
    const moves = { ArrowRight: tab + 1, ArrowLeft: tab - 1, Home: 0, End: PLANS.length - 1 };
    if (event.key in moves) {
      event.preventDefault();
      selectTab(moves[event.key]);
    }
  }

  return (
    <section className="planner" aria-labelledby="planner-title">
      <h2 id="planner-title">Simplify financial planning with the right tools</h2>
      <p className="planner-sub">Flexible EMIs to address your needs</p>
      <div className="planner-tabs" role="tablist" aria-label="Calculator type">
        {PLANS.map((item, index) => (
          <button
            key={item.id}
            ref={(node) => {
              tabRefs.current[index] = node;
            }}
            type="button"
            role="tab"
            id={`planner-tab-${item.id}`}
            aria-selected={tab === index}
            aria-controls="planner-panel"
            tabIndex={tab === index ? 0 : -1}
            onClick={() => selectTab(index)}
            onKeyDown={onTabKey}
          >
            <item.Icon size={17} aria-hidden="true" /> {item.label}
          </button>
        ))}
      </div>
      <div
        className="planner-grid grid xl-split"
        role="tabpanel"
        id="planner-panel"
        aria-labelledby={`planner-tab-${plan.id}`}
      >
        <div className="planner-inputs">
          <SliderField
            key={`${plan.id}-amount`}
            id={`${plan.id}-amount`}
            label={plan.amount.label}
            unit="$"
            {...plan.amount}
            value={current.amount}
            onChange={set('amount')}
            minLabel={fmt(plan.amount.min)}
            maxLabel={fmt(plan.amount.max)}
          />
          <SliderField
            key={`${plan.id}-years`}
            id={`${plan.id}-years`}
            label={isLoan ? 'Loan tenure' : 'Deposit tenure'}
            unit="yrs"
            {...plan.years}
            value={current.years}
            onChange={set('years')}
            minLabel={`${plan.years.min} year${plan.years.min === 1 ? '' : 's'}`}
            maxLabel={`${plan.years.max} years`}
          />
          <SliderField
            key={`${plan.id}-rate`}
            id={`${plan.id}-rate`}
            label="Interest rate"
            unit="%"
            {...plan.rate}
            value={current.rate}
            onChange={set('rate')}
            minLabel={`${plan.rate.min}% PA`}
            maxLabel={`${plan.rate.max}% PA`}
          />
        </div>
        <div className="planner-result">
          <div className="planner-headline" aria-live="polite">
            <span>{isLoan ? 'Your monthly EMI will be' : 'Your deposit will mature at'}</span>
            <strong>{fmt(isLoan ? result.emi : result.maturity)}</strong>
          </div>
          <dl>
            {isLoan ? (
              <>
                <div>
                  <dt>Amount payable</dt>
                  <dd>{fmt(result.payable)}</dd>
                </div>
                <div>
                  <dt>Interest amount</dt>
                  <dd>{fmt(result.interest)}</dd>
                </div>
              </>
            ) : (
              <div>
                <dt>Interest earned</dt>
                <dd>{fmt(result.interest)}</dd>
              </div>
            )}
            <div>
              <dt>{isLoan ? 'Principal amount' : 'Deposit amount'}</dt>
              <dd>{fmt(result.principal)}</dd>
            </div>
          </dl>
          <p className="planner-note">Illustrative demo figures only. Not a real offer.</p>
          <div className="planner-actions">
            <button
              type="button"
              className="btn btn-ghost planner-reset"
              onClick={() =>
                setValues((all) => all.map((v, i) => (i === tab ? initialValues(plan) : v)))
              }
            >
              <RotateCcw size={16} aria-hidden="true" /> Reset
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
