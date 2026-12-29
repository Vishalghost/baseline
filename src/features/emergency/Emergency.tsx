import { useState } from 'react';
import { Download, Flame, Phone, ShieldAlert, UserRound } from 'lucide-react';
import { AsyncView } from '../../components/AsyncView';
import { EmptyState } from '../../components/EmptyState';
import { IconTile } from '../../components/IconTile';
import { api, formatPhone, type HomeContacts, type Tenancy } from '../../lib/api';
import { COUNTRY_LABEL, EMERGENCY_ADVICE, EMERGENCY_CHECKED_ON, type Country } from '../../lib/region';
import { useRole } from '../../lib/role';
import { useLive } from '../../lib/useLive';
import { telHref } from '../issues/links';
import { dialHref, saveLandlordToPhone } from './dial';

interface Loaded {
  tenancy: Tenancy;
  contacts: HomeContacts;
}

/** The tenant's emergency page: their landlord, and the national numbers for their country. Never a fixer's number. */
export function Emergency() {
  const { actor } = useRole();
  const { state, retry } = useLive(async (): Promise<Loaded[]> => {
    const tenancies = await api.listTenancies(actor);
    return Promise.all(tenancies.map(async (tenancy) => ({ tenancy, contacts: await api.getHomeContacts(actor, tenancy.id) })));
  }, actor.userId);
  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <p className="eyebrow">Your home</p>
          <h1>Emergency contacts</h1>
          <p className="muted">Who to call, fast. In danger, call the emergency number first, then your landlord.</p>
        </div>
      </div>
      <AsyncView state={state} retry={retry}>
        {(rows) => (rows.length === 0 ? <EmptyState icon={ShieldAlert} title="No home yet" description="Once your landlord adds you to a tenancy, their number and the emergency numbers show here." /> : <Body rows={rows} />)}
      </AsyncView>
    </div>
  );
}

function Body({ rows }: { rows: Loaded[] }) {
  // One list of national numbers per country, even if the tenant has several homes in it.
  const countries = [...new Set(rows.map((r) => r.contacts.country))];
  return (
    <>
      {countries.map((country) => {
        const first = rows.find((r) => r.contacts.country === country);
        return first ? <NationalNumbers key={country} country={country} contacts={first.contacts} /> : null;
      })}
      <section aria-labelledby="landlords" className="stack">
        <h2 id="landlords">Your landlord</h2>
        {rows.map((r) => <LandlordCard key={r.tenancy.id} row={r} showHome={rows.length > 1} />)}
      </section>
    </>
  );
}

function NationalNumbers({ country, contacts }: { country: Country; contacts: HomeContacts }) {
  const heading = `national-${country}`;
  return (
    <section aria-labelledby={heading} className="stack">
      <h2 id={heading}>Emergency numbers, {COUNTRY_LABEL[country]}</h2>
      <ul className="list list--tight">
        {contacts.emergency.map((e) => (
          <li key={e.number}>
            <a className="sos" href={dialHref(e.number)} aria-label={`Call ${e.label}: ${e.number}`}>
              <IconTile icon={Phone} tone="danger" size="lg" />
              <span className="sos__main">
                <span className="sos__label">{e.label}</span>
                {e.note && <span className="sos__note">{e.note}</span>}
              </span>
              <span className="sos__number num">{e.number}</span>
            </a>
          </li>
        ))}
      </ul>
      {EMERGENCY_ADVICE[country].map((line) => (
        <div key={line} className="card tcard">
          <IconTile icon={Flame} tone="warn" />
          <div className="tcard__main"><p style={{ margin: 0 }}>{line}</p></div>
        </div>
      ))}
      <p className="muted small">
        This list is not complete, and not every number works in every part of the country. Last checked {EMERGENCY_CHECKED_ON}.
      </p>
    </section>
  );
}

function LandlordCard({ row, showHome }: { row: Loaded; showHome: boolean }) {
  const { landlord } = row.contacts;
  const [error, setError] = useState<string | null>(null);
  const phone = landlord.phone;
  const save = () => {
    setError(null);
    if (!phone) return;
    try {
      saveLandlordToPhone(landlord.name, phone);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save this contact.');
    }
  };
  return (
    <div className="card tcard">
      <IconTile icon={UserRound} tone="tenant" size="lg" />
      <div className="tcard__main">
        {showHome && <p className="eyebrow">{row.tenancy.address}</p>}
        <h3 className="card__title" style={{ marginTop: 0 }}>{landlord.name}</h3>
        {phone ? (
          <>
            <p className="num" style={{ fontSize: '1.15rem', fontWeight: 600 }}>{formatPhone(phone)}</p>
            <div className="btn-row">
              <a className="btn" href={telHref(phone)}>
                <Phone size={16} strokeWidth={1.75} aria-hidden="true" /> Call {landlord.name.split(' ')[0]}
              </a>
              <button type="button" className="btn btn--secondary" onClick={save}>
                <Download size={16} strokeWidth={1.75} aria-hidden="true" /> Save to phone
              </button>
            </div>
          </>
        ) : (
          <p className="muted">Your landlord has not added a phone number yet.</p>
        )}
        {error && <p role="alert" className="form-error">{error}</p>}
      </div>
    </div>
  );
}
