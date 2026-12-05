import { useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, ReceiptText } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import { AmountInput, Card, Field, PageHeader, Steps } from '../components/UI';
import { amountError, useFocusOnChange } from '../utils/forms';
import { maskedNumber, money } from '../utils/format';
import ResourceGate from '../components/ResourceGate';
import { BILL_PROVIDERS } from '../data/billProviders';
import PaymentSummary from '../components/PaymentSummary';

const providers = BILL_PROVIDERS;
const STEPS = ['Details', 'Review', 'Confirmation'];

function BillForm() {
  const { accounts, applyPayment } = useApp();
  const [searchParams] = useSearchParams();
  const requested = providers.findIndex((p) => p.provider === searchParams.get('provider'));
  const initial = requested >= 0 ? requested : 0;
  const [provider, setProvider] = useState(initial);
  // ?from=<account id> (from an account's page) preselects the paying account.
  const fromAccount = accounts.find((a) => a.id === searchParams.get('from'));
  const [source, setSource] = useState(fromAccount?.id || accounts[0]?.id || '');
  const [customer, setCustomer] = useState(providers[initial].customer);
  const [amount, setAmount] = useState(providers[initial].amount);
  const [step, setStep] = useState(1);
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState(null);
  const headingRef = useFocusOnChange(step);
  const account = accounts.find((a) => a.id === source);

  // Live summary (wide screens): the amount and balance only once the amount is valid.
  const amountValid = Boolean(account) && !amountError(amount, account.available);
  const summaryRows = [
    { label: 'Provider', value: providers[provider].provider },
    { label: 'Customer number', value: customer.trim() },
    {
      label: 'Pay from',
      value: account ? `${account.name} ${maskedNumber(account.lastFour)}` : '',
    },
    {
      label: 'Balance after payment',
      value: amountValid ? money(Math.round((account.balance - Number(amount)) * 100) / 100) : '',
    },
  ];

  function changeProvider(e) {
    const i = Number(e.target.value);
    setProvider(i);
    setAmount(providers[i].amount);
    setCustomer(providers[i].customer);
    setFieldErrors({});
  }

  function review(e) {
    e.preventDefault();
    setError('');
    const errors = {};
    if (!customer.trim()) errors.customer = 'Enter the customer or account number';
    const problem = amountError(amount, account?.available);
    if (problem) errors.amount = problem;
    setFieldErrors(errors);
    const firstInvalid = ['customer', 'amount'].find((key) => errors[key]);
    if (firstInvalid) {
      document.getElementById(`bill-${firstInvalid}`)?.focus();
      return;
    }
    // Every bill payment is reviewed before it is paid; there is no way to skip this step.
    setStep(2);
  }

  async function confirm() {
    setBusy(true);
    setError('');
    try {
      const response = await api.billPayment({
        provider: providers[provider].provider,
        customer,
        amount: Number(amount),
        sourceAccount: account.id,
      });
      applyPayment(response);
      setReceipt({ reference: response.reference, transactionId: response.transaction?.id });
      setStep(3);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={`workflow${step === 1 ? ' has-summary' : ''}`}>
      <Steps steps={STEPS} current={step} />
      {step === 1 && (
        <Card>
          <h2 className="step-title" ref={headingRef} tabIndex={-1}>
            Bill details
          </h2>
          <form className="form-grid grid md-cols-2" onSubmit={review} noValidate>
            <Field id="bill-provider" label="Provider">
              <select id="bill-provider" value={provider} onChange={changeProvider}>
                {providers.map((p, i) => (
                  <option key={p.provider} value={i}>
                    {p.category} · {p.provider}
                  </option>
                ))}
              </select>
            </Field>
            {/* The amount field below shows this account's available balance. */}
            <Field id="bill-source" label="Pay from">
              {(a11y) => (
                <select {...a11y} value={source} onChange={(e) => setSource(e.target.value)}>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} {maskedNumber(a.lastFour)}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field
              id="bill-customer"
              label="Customer / account number"
              help="Pre-filled demo number for this provider. You can change it."
              error={fieldErrors.customer}
            >
              {(a11y) => (
                <input
                  {...a11y}
                  value={customer}
                  onChange={(e) => setCustomer(e.target.value)}
                  placeholder="e.g. CUS-10293"
                  maxLength={100}
                />
              )}
            </Field>
            <Field
              id="bill-amount"
              label="Amount"
              help={account ? `Available: ${money(account.available)}` : undefined}
              error={fieldErrors.amount}
            >
              {(a11y) => (
                <AmountInput {...a11y} value={amount} onChange={(e) => setAmount(e.target.value)} />
              )}
            </Field>
            <div className="bill-preview">
              <ReceiptText />
              <div>
                <strong>{providers[provider].provider}</strong>
                <span>Suggested demo amount: {money(Number(providers[provider].amount))}</span>
              </div>
            </div>
            {error && (
              <div className="form-error full-row" role="alert">
                {error}
              </div>
            )}
            <div className="form-actions full-row">
              <button className="btn btn-primary" type="submit" disabled={busy}>
                {busy ? 'Processing…' : 'Review payment'} <ArrowRight size={16} />
              </button>
            </div>
          </form>
        </Card>
      )}
      {step === 1 && (
        <PaymentSummary
          id="bill-summary-title"
          title="Payment summary"
          amountLabel="You pay"
          amount={amount}
          valid={amountValid}
          rows={summaryRows}
        />
      )}
      {step === 2 && (
        <Card>
          <h2 ref={headingRef} tabIndex={-1}>
            Review bill payment
          </h2>
          <dl className="details">
            <div>
              <dt>Provider</dt>
              <dd>{providers[provider].provider}</dd>
            </div>
            <div>
              <dt>Customer</dt>
              <dd>{customer}</dd>
            </div>
            <div>
              <dt>Amount</dt>
              <dd>{money(Number(amount))}</dd>
            </div>
            <div>
              <dt>Funding account</dt>
              <dd>
                {account?.name} {maskedNumber(account?.lastFour)}
              </dd>
            </div>
          </dl>
          {error && (
            <div className="form-error" role="alert">
              {error}
            </div>
          )}
          <div className="form-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setStep(1)}>
              <ArrowLeft size={16} /> Edit
            </button>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={confirm}>
              {busy ? 'Processing…' : 'Confirm demo payment'} <ArrowRight size={16} />
            </button>
          </div>
        </Card>
      )}
      {step === 3 && receipt && (
        <Card className="success-card">
          <CheckCircle2 size={52} />
          <h2 ref={headingRef} tabIndex={-1}>
            Bill payment simulated
          </h2>
          <p>
            No real payment was sent. Your fictional demo account and transaction list were updated
            on the server.
          </p>
          <p>
            <strong>Reference:</strong> {receipt.reference}
          </p>
          <div>
            <button className="btn btn-primary" onClick={() => setStep(1)}>
              Pay another bill
            </button>
            <Link
              className="btn btn-secondary"
              to={`/transactions?search=${encodeURIComponent(receipt.transactionId || receipt.reference)}`}
            >
              View transaction
            </Link>
          </div>
        </Card>
      )}
    </div>
  );
}

export default function Bills() {
  const { resources } = useApp();
  return (
    <>
      <PageHeader title="Bill payments" description="Pay a utility or service bill." />
      <ResourceGate need={[resources.accounts]} label="your accounts">
        <BillForm />
      </ResourceGate>
    </>
  );
}
