import { useState } from 'react';
import { Wrench } from 'lucide-react';
import { api, ISSUE_STATUS_ORDER, MAX_NOTE, type Contact, type Issue, type IssueStatus } from '../../lib/api';
import { useRole } from '../../lib/role';
import { TRADE_LABEL, callPhrase } from '../../lib/triage';
import { matchingContacts } from './links';

const ACTIONS: { to: IssueStatus; label: string }[] = [
  { to: 'ACKNOWLEDGED', label: 'Acknowledge' },
  { to: 'FIXER_CALLED', label: 'Mark fixer called' },
  { to: 'RESOLVED', label: 'Resolve' },
];

/**
 * Landlord only. Status moves forward only, and each move can carry a short note the tenant reads.
 * "Mark fixer called" first asks who is coming, trade match first, so the tenant is told by name.
 */
export function StatusActions({ issue, contacts }: { issue: Issue; contacts: Contact[] }) {
  const { actor } = useRole();
  const [note, setNote] = useState('');
  const [picking, setPicking] = useState(false);
  const [choice, setChoice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const at = ISSUE_STATUS_ORDER.indexOf(issue.status);
  const trade = issue.triage.trade;
  const suggested = matchingContacts(contacts, trade);
  const others = contacts.filter((c) => c.trade !== trade);
  // Until the landlord picks, the first contact for the trade is selected; "" means naming nobody.
  const selected = choice ?? suggested[0]?.id ?? '';

  const move = async (to: IssueStatus, contactId?: string) => {
    setBusy(true);
    setError(null);
    try {
      await api.updateIssueStatus(actor, issue.id, to, { ...(contactId ? { contactId } : {}), ...(note.trim() ? { note } : {}) });
      setNote('');
      setPicking(false);
      setChoice(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update the status.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack">
      <div>
        <label htmlFor="st-note">Note for your tenant (optional)</label>
        <textarea
          id="st-note"
          rows={2}
          maxLength={MAX_NOTE}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="For example: the plumber comes Saturday morning"
        />
        <p className="muted small field-count">{note.length}/{MAX_NOTE}</p>
      </div>
      <div className="btn-row">
        {ACTIONS.map((a, n) => {
          // Only forward moves are possible, and the next step is the main one.
          const idx = ISSUE_STATUS_ORDER.indexOf(a.to);
          const isPicker = a.to === 'FIXER_CALLED';
          return (
            <button
              key={a.to}
              type="button"
              className={`btn${idx === at + 1 ? '' : ' btn--secondary'}`}
              disabled={idx <= at || busy}
              aria-expanded={isPicker ? picking : undefined}
              onClick={() => (isPicker ? setPicking((p) => !p) : void move(a.to))}
              data-step={n}
            >
              {a.label}
            </button>
          );
        })}
      </div>
      {picking && (
        <fieldset className="picker">
          <legend>Who is fixing it?</legend>
          {suggested.length === 0 && (
            <p className="muted small">
              You have no {TRADE_LABEL[trade].toLowerCase()} saved yet. Add {callPhrase(trade)} in the call card below and they will show up here.
            </p>
          )}
          {suggested.map((c) => (
            <Choice key={c.id} contact={c} checked={selected === c.id} onPick={setChoice} hint="Suggested" />
          ))}
          {others.map((c) => (
            <Choice key={c.id} contact={c} checked={selected === c.id} onPick={setChoice} />
          ))}
          <label className="choice">
            <input type="radio" name="fixer" value="" checked={selected === ''} onChange={() => setChoice('')} />
            <span>Do not name anyone yet</span>
          </label>
          <div className="btn-row">
            <button type="button" className="btn" disabled={busy} onClick={() => void move('FIXER_CALLED', selected || undefined)}>
              <Wrench size={18} strokeWidth={1.75} aria-hidden="true" /> {busy ? 'Saving…' : 'Confirm fixer called'}
            </button>
            <button type="button" className="btn btn--secondary" onClick={() => setPicking(false)}>Cancel</button>
          </div>
        </fieldset>
      )}
      {error && <p role="alert" className="form-error">{error}</p>}
    </div>
  );
}

function Choice({ contact, checked, onPick, hint }: { contact: Contact; checked: boolean; onPick: (id: string) => void; hint?: string }) {
  return (
    <label className="choice">
      <input type="radio" name="fixer" value={contact.id} checked={checked} onChange={() => onPick(contact.id)} />
      <span>
        {contact.name} <span className="muted small">({TRADE_LABEL[contact.trade]}{hint ? `, ${hint.toLowerCase()}` : ''})</span>
      </span>
    </label>
  );
}
