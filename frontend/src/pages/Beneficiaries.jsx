import { Pencil, Plus, Send, Users, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { Card, EmptyState, Field, MoreMenu, PageHeader } from '../components/UI';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
import ResourceGate from '../components/ResourceGate';
import { initials, maskedNumber } from '../utils/format';

const emptyForm = { name: '', bank: '', lastFour: '' };

export default function Beneficiaries() {
  const { beneficiaries, resources, saveBeneficiary, notify } = useApp();
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const dialogRef = useRef(null);
  const triggerRef = useRef(null);
  const isOpen = Boolean(editing);

  // While the dialog is open: Escape closes it and Tab cycles inside it.
  useEffect(() => {
    if (!isOpen) return undefined;
    function onKeyDown(event) {
      if (event.key === 'Escape') {
        setEditing(null);
        return;
      }
      if (event.key !== 'Tab' || !dialogRef.current) return;
      const items = [...dialogRef.current.querySelectorAll(FOCUSABLE)];
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const inside = dialogRef.current.contains(document.activeElement);
      if (event.shiftKey && (document.activeElement === first || !inside)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !inside)) {
        event.preventDefault();
        first.focus();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

  // When the dialog closes, put focus back on the button that opened it.
  useEffect(() => {
    if (!isOpen && triggerRef.current) {
      triggerRef.current.focus();
      triggerRef.current = null;
    }
  }, [isOpen]);

  // `trigger` is the control focus returns to when the dialog closes (the ⋯ button for an edit,
  // whose menu item disappears once chosen).
  function openForm(beneficiary = null, trigger = document.activeElement) {
    triggerRef.current = trigger;
    setFieldErrors({});
    setEditing(beneficiary || {});
    setForm(
      beneficiary
        ? {
            name: beneficiary.name,
            bank: beneficiary.bank,
            lastFour: beneficiary.account.replace(/\D/g, '').slice(-4),
          }
        : emptyForm,
    );
    setError('');
  }

  function closeForm() {
    setEditing(null);
    setError('');
  }

  async function submit(event) {
    event.preventDefault();
    if (saving) return;
    const name = form.name.trim();
    const bank = form.bank.trim();
    const lastFour = form.lastFour.trim();
    const errors = {};
    if (name.length < 2 || name.length > 80)
      errors.name = 'Enter a name between 2 and 80 characters.';
    if (bank.length < 2 || bank.length > 80)
      errors.bank = 'Enter a bank name between 2 and 80 characters.';
    if (!/^\d{4}$/.test(lastFour))
      errors.lastFour = 'Enter only the last four digits of the demo account.';
    setFieldErrors(errors);
    const firstInvalid = ['name', 'bank', 'lastFour'].find((key) => errors[key]);
    if (firstInvalid) {
      document.getElementById(`beneficiary-${firstInvalid}`)?.focus();
      return;
    }

    setSaving(true);
    setError('');
    try {
      const saved = await saveBeneficiary({
        ...(editing.id ? { id: editing.id } : {}),
        name,
        bank,
        lastFour,
      });
      closeForm();
      notify(`${saved?.name || name} ${editing.id ? 'updated' : 'added'}`);
    } catch (saveError) {
      setError(saveError.message || 'Unable to save this beneficiary. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Beneficiaries"
        description="People you can send money to."
        action={
          <button
            type="button"
            className="btn btn-primary"
            onClick={(event) => openForm(null, event.currentTarget)}
          >
            <Plus size={17} aria-hidden="true" /> Add beneficiary
          </button>
        }
      />
      <ResourceGate need={[resources.beneficiaries]} label="beneficiaries">
        {beneficiaries.length === 0 && (
          <Card>
            <EmptyState
              icon={Users}
              title="No beneficiaries yet"
              message="Add someone once, then send them money in a few taps."
              action={
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={(event) => openForm(null, event.currentTarget)}
                >
                  <Plus size={17} aria-hidden="true" /> Add beneficiary
                </button>
              }
            />
          </Card>
        )}
        <div className="beneficiary-grid grid lg-cols-3">
          {beneficiaries.map((beneficiary) => (
            <Card key={beneficiary.id}>
              <div className="beneficiary">
                <div className="avatar large" aria-hidden="true">
                  {initials(beneficiary.name)}
                </div>
                <div className="beneficiary-info">
                  <h2>{beneficiary.name}</h2>
                  <span>{beneficiary.bank}</span>
                  <small>{maskedNumber(beneficiary.account)}</small>
                </div>
                <MoreMenu
                  label={`More actions for ${beneficiary.name}`}
                  items={[
                    {
                      label: 'Edit details',
                      icon: Pencil,
                      onSelect: (trigger) => openForm(beneficiary, trigger),
                    },
                  ]}
                />
              </div>
              <div className="beneficiary-actions">
                <Link
                  className="btn btn-secondary"
                  to={`/transfer?beneficiary=${encodeURIComponent(beneficiary.id)}`}
                  aria-label={`Send money to ${beneficiary.name}`}
                >
                  <Send size={15} aria-hidden="true" /> Send money
                </Link>
              </div>
            </Card>
          ))}
        </div>
      </ResourceGate>
      {editing && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeForm();
          }}
        >
          <section
            className="modal"
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="beneficiary-dialog-title"
          >
            <div className="section-head">
              <div>
                <h2 id="beneficiary-dialog-title">
                  {editing.id ? 'Edit demo beneficiary' : 'Add demo beneficiary'}
                </h2>
                <p>Only fictional details are stored with your demo account.</p>
              </div>
              <button
                type="button"
                className="icon-button"
                onClick={closeForm}
                aria-label="Close beneficiary form"
              >
                <X aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={submit} noValidate>
              <Field id="beneficiary-name" label="Recipient name" error={fieldErrors.name}>
                {(a11y) => (
                  <input
                    {...a11y}
                    autoFocus
                    value={form.name}
                    onChange={(event) =>
                      setForm((current) => ({ ...current, name: event.target.value }))
                    }
                    maxLength={80}
                    required
                  />
                )}
              </Field>
              <Field id="beneficiary-bank" label="Bank name" error={fieldErrors.bank}>
                {(a11y) => (
                  <input
                    {...a11y}
                    value={form.bank}
                    onChange={(event) =>
                      setForm((current) => ({ ...current, bank: event.target.value }))
                    }
                    maxLength={80}
                    required
                  />
                )}
              </Field>
              <Field
                id="beneficiary-lastFour"
                label="Last four digits of demo account"
                help="Do not enter a real account number or any banking credentials."
                error={fieldErrors.lastFour}
              >
                {(a11y) => (
                  <input
                    {...a11y}
                    value={form.lastFour}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        lastFour: event.target.value.replace(/\D/g, '').slice(0, 4),
                      }))
                    }
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder="1234"
                    maxLength={4}
                    required
                  />
                )}
              </Field>
              {error && (
                <p className="form-error" role="alert">
                  {error}
                </p>
              )}
              <div className="form-actions">
                <button type="button" className="btn btn-secondary" onClick={closeForm}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Saving…' : 'Save demo details'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </>
  );
}
