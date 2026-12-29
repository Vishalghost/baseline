import { useState, type FormEvent } from 'react';
import { Download, Pencil, Phone, Plus, Trash2, Users } from 'lucide-react';
import { AsyncView } from '../../components/AsyncView';
import { EmptyState } from '../../components/EmptyState';
import { IconTile } from '../../components/IconTile';
import { Modal } from '../../components/Modal';
import { api, formatPhone, type Contact, type Country } from '../../lib/api';
import { COUNTRIES, COUNTRY_LABEL } from '../../lib/region';
import { useRole } from '../../lib/role';
import { TRADES, TRADE_LABEL, type Trade } from '../../lib/triage';
import { useLive } from '../../lib/useLive';
import { saveToPhone } from './saveToPhone';
import { CONTACT_PLACEHOLDER, telHref } from './links';

export function Contacts() {
  const { actor } = useRole();
  const { state, retry } = useLive(async () => {
    const [list, tenancies] = await Promise.all([api.listContacts(actor), api.listTenancies(actor)]);
    // New contacts start in the landlord's market: that of their first tenancy.
    return { list, country: tenancies[0]?.country ?? ('IN' as Country) };
  }, actor.userId);
  return (
    <>
      <div className="page-head">
        <div>
          <p className="eyebrow">Maintenance</p>
          <h1>Service contacts</h1>
        </div>
      </div>
      <AsyncView state={state} retry={retry}>{(d) => <ContactsBody initial={d.list} defaultCountry={d.country} />}</AsyncView>
    </>
  );
}

type Editing = { kind: 'add' } | { kind: 'edit'; contact: Contact } | null;

export function ContactsBody({ initial, defaultCountry = 'IN' }: { initial: Contact[]; defaultCountry?: Country }) {
  const { actor } = useRole();
  const [contacts, setContacts] = useState(initial);
  // The list is live: when a fresh one arrives (another tab, a contact added from an issue) it replaces ours.
  const [seen, setSeen] = useState(initial);
  if (seen !== initial) {
    setSeen(initial);
    setContacts(initial);
  }
  const [editing, setEditing] = useState<Editing>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const remove = async (c: Contact) => {
    setError(null);
    try {
      await api.deleteContact(actor, c.id);
      setContacts((all) => all.filter((x) => x.id !== c.id));
      setConfirmId(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete that contact.');
    }
  };

  const save = (c: Contact) => {
    setError(null);
    try {
      saveToPhone(c);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save that contact to your phone.');
    }
  };

  const saved = (c: Contact) => {
    setContacts((all) => (all.some((x) => x.id === c.id) ? all.map((x) => (x.id === c.id ? c : x)) : [...all, c]));
    setEditing(null);
  };

  const add = (
    <button type="button" className="btn" onClick={() => setEditing({ kind: 'add' })}>
      <Plus size={18} strokeWidth={2} aria-hidden="true" /> Add contact
    </button>
  );

  return (
    <div className="stack">
      <p className="muted">The people you call when a tenant reports a problem. Issues show the right one for the job.</p>
      <div className="btn-row">{add}</div>
      {error && <p role="alert" className="form-error">{error}</p>}
      {contacts.length === 0 ? (
        <EmptyState icon={Users} title="No contacts yet" description="Add a plumber, electrician or carpenter so you can call them from an issue." />
      ) : (
        <ul className="list">
          {contacts.map((c) => (
            <li key={c.id} className="card tcard">
              <IconTile icon={Phone} tone="landlord" />
              <div className="tcard__main">
                <h2 className="card__title" style={{ marginTop: 0 }}>{c.name}</h2>
                <p className="muted">
                  {TRADE_LABEL[c.trade]} · <a className="num" href={telHref(c.phone)}>{formatPhone(c.phone)}</a>
                </p>
              </div>
              <div className="btn-row">
                {confirmId !== c.id && (
                  <>
                    <a className="btn btn--sm" href={telHref(c.phone)} aria-label={`Call ${c.name}`}>
                      <Phone size={16} strokeWidth={1.75} aria-hidden="true" /> Call
                    </a>
                    <button type="button" className="btn btn--secondary btn--sm" onClick={() => save(c)} aria-label={`Save ${c.name} to phone`}>
                      <Download size={16} strokeWidth={1.75} aria-hidden="true" /> Save to phone
                    </button>
                  </>
                )}
                {confirmId === c.id ? (
                  <>
                    <button type="button" className="btn btn--danger btn--sm" onClick={() => void remove(c)}>Yes, delete {c.name}</button>
                    <button type="button" className="btn btn--secondary btn--sm" onClick={() => setConfirmId(null)}>Keep</button>
                  </>
                ) : (
                  <>
                    <button type="button" className="btn btn--secondary btn--sm" onClick={() => setEditing({ kind: 'edit', contact: c })} aria-label={`Edit ${c.name}`}>
                      <Pencil size={16} strokeWidth={1.75} aria-hidden="true" /> Edit
                    </button>
                    <button type="button" className="btn btn--secondary btn--sm" onClick={() => setConfirmId(c.id)} aria-label={`Delete ${c.name}`}>
                      <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" /> Delete
                    </button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {editing && (
        <ContactForm
          key={editing.kind === 'edit' ? editing.contact.id : 'new'}
          contact={editing.kind === 'edit' ? editing.contact : null}
          defaultCountry={defaultCountry}
          onClose={() => setEditing(null)}
          onSaved={saved}
        />
      )}
    </div>
  );
}

interface FormProps {
  contact: Contact | null;
  defaultCountry: Country;
  onClose: () => void;
  onSaved: (c: Contact) => void;
}

function ContactForm({ contact, defaultCountry, onClose, onSaved }: FormProps) {
  const { actor } = useRole();
  const [name, setName] = useState(contact?.name ?? '');
  const [trade, setTrade] = useState<Trade>(contact?.trade ?? 'plumber');
  const [country, setCountry] = useState<Country>(contact?.country ?? defaultCountry);
  const [phone, setPhone] = useState(contact ? formatPhone(contact.phone) : '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onSaved(await api.saveContact(actor, { ...(contact ? { id: contact.id } : {}), name, trade, phone, country }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
      setBusy(false);
    }
  };

  return (
    <Modal title={contact ? 'Edit contact' : 'Add contact'} onClose={onClose}>
      <form className="stack" onSubmit={(e) => void submit(e)} noValidate>
        <div>
          <label htmlFor="ct-name">Name</label>
          <input id="ct-name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder={CONTACT_PLACEHOLDER[country].name} autoComplete="off" />
        </div>
        <div>
          <label htmlFor="ct-trade">What they do</label>
          <select id="ct-trade" value={trade} onChange={(e) => setTrade(e.target.value as Trade)}>
            {TRADES.map((t) => <option key={t} value={t}>{TRADE_LABEL[t]}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="ct-country">Country</label>
          <select id="ct-country" value={country} onChange={(e) => setCountry(e.target.value as Country)}>
            {COUNTRIES.map((c) => <option key={c} value={c}>{COUNTRY_LABEL[c]}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="ct-phone">Phone</label>
          <input id="ct-phone" type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder={CONTACT_PLACEHOLDER[country].phone} autoComplete="off" />
        </div>
        {error && <p role="alert" className="form-error">{error}</p>}
        <div className="btn-row">
          <button type="submit" className="btn" disabled={busy}>{contact ? 'Save changes' : 'Add contact'}</button>
          <button type="button" className="btn btn--secondary" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Modal>
  );
}
