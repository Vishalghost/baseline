import { useState, type FormEvent } from 'react';
import { MessageCircle, Phone, UserCheck, UserPlus } from 'lucide-react';
import { api, formatPhone, ISSUE_STATUS_ORDER, type Contact, type Issue, type Tenancy } from '../../lib/api';
import { useRole } from '../../lib/role';
import { TRADE_LABEL, callPhrase } from '../../lib/triage';
import { CONTACT_PLACEHOLDER, issueMessage, matchingContacts, telHref, whatsappHref } from './links';

/** Landlord only. Call or WhatsApp the contact for the trade this issue needs, or add one right here. */
export function FixerCard({ issue, tenancy, contacts }: { issue: Issue; tenancy: Tenancy; contacts: Contact[] }) {
  const { actor } = useRole();
  const trade = issue.triage.trade;
  const matches = matchingContacts(contacts, trade);
  const [justAdded, setJustAdded] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const canSelect = ISSUE_STATUS_ORDER.indexOf(issue.status) < ISSUE_STATUS_ORDER.indexOf('FIXER_CALLED');
  const added = matches.find((c) => c.id === justAdded);

  const select = async (c: Contact) => {
    setBusy(true);
    setError(null);
    try {
      await api.updateIssueStatus(actor, issue.id, 'FIXER_CALLED', { contactId: c.id });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not select that fixer.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card stack" aria-labelledby="fix-h">
      <h2 id="fix-h">Call {callPhrase(trade)}</h2>
      {matches.length === 0 ? (
        <AddFixerForm issue={issue} country={tenancy.country} onSaved={(c) => setJustAdded(c.id)} />
      ) : (
        <>
          {added && (
            <p role="status" className="callout callout--ok">
              <UserCheck size={18} strokeWidth={1.75} aria-hidden="true" />
              <span>Saved {added.name}. Call them now{canSelect ? ', or select them as the fixer so your tenant is told' : ''}.</span>
            </p>
          )}
          <ul className="list list--tight">
            {matches.map((c) => (
              <li key={c.id} className="fixer">
                <p className="fixer__who"><strong>{c.name}</strong> <span className="muted small num">{formatPhone(c.phone)}</span></p>
                <div className="btn-row">
                  <a className="btn" href={telHref(c.phone)}>
                    <Phone size={18} strokeWidth={1.75} aria-hidden="true" /> Call {c.name} ({c.trade})
                  </a>
                  <a
                    className="btn btn--secondary"
                    href={whatsappHref(c.phone, issueMessage(issue, tenancy, c.name))}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`WhatsApp ${c.name}`}
                  >
                    <MessageCircle size={18} strokeWidth={1.75} aria-hidden="true" /> WhatsApp
                  </a>
                  {canSelect && (
                    <button type="button" className="btn btn--secondary" disabled={busy} onClick={() => void select(c)}>
                      <UserCheck size={18} strokeWidth={1.75} aria-hidden="true" /> Select {c.name} as fixer
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
          {error && <p role="alert" className="form-error">{error}</p>}
        </>
      )}
    </section>
  );
}

/** Name and phone for the trade this issue needs. The contact is saved for next time too. */
function AddFixerForm({ issue, country, onSaved }: { issue: Issue; country: Tenancy['country']; onSaved: (c: Contact) => void }) {
  const { actor } = useRole();
  const trade = issue.triage.trade;
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const label = `Add ${callPhrase(trade)}`;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onSaved(await api.saveContact(actor, { name, trade, phone, country }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save that contact.');
      setBusy(false);
    }
  };

  return (
    <form className="stack stack--tight" aria-label={label} onSubmit={(e) => void submit(e)} noValidate>
      <p className="muted">You have no {TRADE_LABEL[trade].toLowerCase()} saved yet. Add one and call them from here.</p>
      <div>
        <label htmlFor="fx-name">Name</label>
        <input id="fx-name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} autoComplete="off" placeholder={CONTACT_PLACEHOLDER[country].name} />
      </div>
      <div>
        <label htmlFor="fx-phone">Phone</label>
        <input id="fx-phone" type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="off" placeholder={CONTACT_PLACEHOLDER[country].phone} />
      </div>
      {error && <p role="alert" className="form-error">{error}</p>}
      <div className="btn-row">
        <button type="submit" className="btn" disabled={busy}>
          <UserPlus size={18} strokeWidth={2} aria-hidden="true" /> {busy ? 'Saving…' : `Save ${TRADE_LABEL[trade].toLowerCase()}`}
        </button>
      </div>
    </form>
  );
}
