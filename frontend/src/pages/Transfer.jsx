import { useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, RotateCcw } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import { AmountInput, Card, Field, PageHeader, Steps } from '../components/UI';
import { amountError, useFocusOnChange } from '../utils/forms';
import { maskedNumber, money } from '../utils/format';
import { arrivalEstimate } from '../utils/transfer';
import ResourceGate from '../components/ResourceGate';
import PaymentSummary from '../components/PaymentSummary';

const STEPS = ['Details', 'Review', 'Confirmation'];

function TransferForm() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { accounts, beneficiaries, applyPayment } = useApp();
  const preselected = beneficiaries.find((b) => b.id === searchParams.get('beneficiary'));
  const [step, setStep] = useState(1);
  // ?from=<account id> (from an account's page) preselects the paying account.
  const fromAccount = accounts.find((a) => a.id === searchParams.get('from'));
  const [source, setSource] = useState(fromAccount?.id || accounts[0]?.id || '');
  const [beneficiary, setBeneficiary] = useState(preselected?.id || beneficiaries[0]?.id || '');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [fieldError, setFieldError] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const headingRef = useFocusOnChange(step);
  const selectedAccount = accounts.find((a) => a.id === source);
  const selectedBeneficiary = beneficiaries.find((b) => b.id === beneficiary);
  const numericAmount = Number(amount);
  // Review step: the balance the paying account will have once the transfer is recorded.
  const balanceAfter = selectedAccount
    ? Math.round((selectedAccount.balance - numericAmount) * 100) / 100
    : null;

  // Live summary (wide screens): the amount and balance only once the amount is valid.
  const amountValid = Boolean(selectedAccount) && !amountError(amount, selectedAccount.available);
  const summaryRows = [
    {
      label: 'To',
      value: selectedBeneficiary
        ? `${selectedBeneficiary.name} ${maskedNumber(selectedBeneficiary.account)}`
        : '',
    },
    { label: 'Recipient bank', value: selectedBeneficiary?.bank },
    {
      label: 'From',
      value: selectedAccount
        ? `${selectedAccount.name} ${maskedNumber(selectedAccount.lastFour)}`
        : '',
    },
    {
      label: 'Arrives',
      value: selectedBeneficiary ? arrivalEstimate(selectedBeneficiary.bank) : '',
    },
    { label: 'Balance after transfer', value: amountValid ? money(balanceAfter) : '' },
    ...(note.trim() ? [{ label: 'Note', value: note.trim() }] : []),
  ];

  function review(e) {
    e.preventDefault();
    setError('');
    if (!selectedAccount || !selectedBeneficiary) {
      setError('Select an account and beneficiary.');
      return;
    }
    const problem = amountError(amount, selectedAccount.available);
    setFieldError(problem);
    if (problem) {
      document.getElementById('transfer-amount')?.focus();
      return;
    }
    // Every transfer is reviewed before it is sent; there is no way to skip this step.
    setStep(2);
  }

  async function confirm() {
    setBusy(true);
    setError('');
    try {
      const response = await api.transfer({
        sourceAccount: source,
        beneficiaryId: beneficiary,
        amount: Number(amount),
        note,
      });
      applyPayment(response);
      // Keep a snapshot of what was sent: the form fields are cleared for "Make another transfer",
      // and the success step must keep describing this transfer, with the server's new balance.
      setResult({
        reference: response.reference,
        transactionId: response.transaction?.id,
        amount: Number(response.amount ?? amount),
        recipient: selectedBeneficiary,
        account: response.account || selectedAccount,
        note,
      });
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
            Transfer details
          </h2>
          <form className="form-grid grid md-cols-2" onSubmit={review} noValidate>
            <Field id="transfer-source" label="From account">
              <select
                id="transfer-source"
                value={source}
                onChange={(e) => setSource(e.target.value)}
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} {maskedNumber(a.lastFour)}
                  </option>
                ))}
              </select>
            </Field>
            <Field id="transfer-beneficiary" label="Beneficiary">
              <select
                id="transfer-beneficiary"
                value={beneficiary}
                onChange={(e) => setBeneficiary(e.target.value)}
              >
                {beneficiaries.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} {maskedNumber(b.account)}
                  </option>
                ))}
              </select>
            </Field>
            <Field
              id="transfer-amount"
              className="full-row amount-field"
              label="Amount"
              help={selectedAccount ? `Available: ${money(selectedAccount.available)}` : undefined}
              error={fieldError}
            >
              {(a11y) => (
                <AmountInput
                  {...a11y}
                  value={amount}
                  onChange={(e) => {
                    setAmount(e.target.value);
                    if (fieldError) setFieldError('');
                  }}
                />
              )}
            </Field>
            <Field id="transfer-note" label="Note" optional className="full-row">
              <input
                id="transfer-note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={80}
                placeholder="e.g. September rent"
              />
            </Field>
            {error && (
              <div className="form-error full-row" role="alert">
                {error}
              </div>
            )}
            <div className="form-actions full-row">
              <button className="btn btn-primary" type="submit" disabled={busy}>
                {busy ? 'Processing…' : 'Review transfer'} <ArrowRight size={16} />
              </button>
            </div>
          </form>
        </Card>
      )}
      {step === 1 && (
        <PaymentSummary
          id="transfer-summary-title"
          title="Transfer summary"
          amountLabel="You send"
          amount={amount}
          valid={amountValid}
          rows={summaryRows}
        />
      )}
      {step === 2 && (
        <Card>
          <div className="review-box">
            <h2 ref={headingRef} tabIndex={-1}>
              Review transfer
            </h2>
            <p>Check the details before confirming.</p>
            <dl className="details">
              <div>
                <dt>From</dt>
                <dd>
                  {selectedAccount?.name} {maskedNumber(selectedAccount?.lastFour)}
                </dd>
              </div>
              <div>
                <dt>To</dt>
                <dd>
                  {selectedBeneficiary?.name} {maskedNumber(selectedBeneficiary?.account)}
                </dd>
              </div>
              <div>
                <dt>Recipient bank</dt>
                <dd>{selectedBeneficiary?.bank}</dd>
              </div>
              <div>
                <dt>Amount</dt>
                <dd>{money(numericAmount)}</dd>
              </div>
              <div>
                <dt>Arrives</dt>
                <dd>{arrivalEstimate(selectedBeneficiary?.bank)}</dd>
              </div>
              <div>
                <dt>Balance after transfer</dt>
                <dd>{balanceAfter === null ? '—' : money(balanceAfter)}</dd>
              </div>
              <div>
                <dt>Note</dt>
                <dd>{note || '—'}</dd>
              </div>
            </dl>
          </div>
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
              {busy ? 'Confirming…' : 'Confirm demo transfer'} <ArrowRight size={16} />
            </button>
          </div>
        </Card>
      )}
      {step === 3 && result && (
        <Card className="success-card transfer-success">
          <CheckCircle2 size={52} aria-hidden="true" />
          <span className="badge transfer-success-badge">Simulated · demo data</span>
          {/* The heading says what happened: how much, and to whom. */}
          <h2 ref={headingRef} tabIndex={-1}>
            {money(result.amount)} sent to {result.recipient?.name}
          </h2>
          <p>
            No money moved. Your fictional demo balance and activity were updated on the server.
          </p>
          <dl className="details transfer-receipt">
            <div>
              <dt>To</dt>
              <dd>
                {result.recipient?.name} {maskedNumber(result.recipient?.account)}
              </dd>
            </div>
            <div>
              <dt>Recipient bank</dt>
              <dd>{result.recipient?.bank}</dd>
            </div>
            <div>
              <dt>From</dt>
              <dd>
                {result.account?.name} {maskedNumber(result.account?.lastFour)}
              </dd>
            </div>
            <div>
              <dt>Arrives</dt>
              <dd>{arrivalEstimate(result.recipient?.bank)}</dd>
            </div>
            <div>
              <dt>New balance</dt>
              <dd>{money(result.account?.balance)}</dd>
            </div>
            {result.note && (
              <div>
                <dt>Note</dt>
                <dd>{result.note}</dd>
              </div>
            )}
            {/* The reference gets its own full-width row and never breaks mid-code. */}
            <div className="transfer-reference">
              <dt>Reference</dt>
              <dd>{result.reference}</dd>
            </div>
          </dl>
          <div className="transfer-success-actions">
            <button className="btn btn-primary" onClick={() => navigate('/dashboard')}>
              Done
            </button>
            {result.transactionId && (
              <Link
                className="btn btn-secondary"
                to={`/transactions?tx=${encodeURIComponent(result.transactionId)}`}
              >
                View transaction
              </Link>
            )}
          </div>
          <button
            type="button"
            className="btn btn-ghost transfer-again"
            onClick={() => {
              setStep(1);
              setAmount('');
              setNote('');
            }}
          >
            <RotateCcw size={16} aria-hidden="true" /> Make another transfer
          </button>
        </Card>
      )}
    </div>
  );
}

export default function Transfer() {
  const { resources } = useApp();
  return (
    <>
      <PageHeader title="Transfer money" description="Send money to a saved beneficiary." />
      <ResourceGate need={[resources.accounts, resources.beneficiaries]} label="transfer details">
        <TransferForm />
      </ResourceGate>
    </>
  );
}
