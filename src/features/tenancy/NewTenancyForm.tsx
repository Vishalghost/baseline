import { useState, type FormEvent } from 'react';
import { Modal } from '../../components/Modal';
import { api, type Tenancy } from '../../lib/api';
import { COUNTRIES, COUNTRY_LABEL, CURRENCY_FOR_COUNTRY, US_STATES, type Country } from '../../lib/region';
import { useRole } from '../../lib/role';

interface Props {
  onClose: () => void;
  onCreated: (t: Tenancy) => void;
}

/** Rupees typed as "150000" or "1,50,000.50" to paise. Returns null when it is not a positive amount. */
export function parseRupeesToMinor(text: string): number | null {
  const trimmed = text.trim().replace(/^[₹$]\s*/, '');
  const m = /^(\d{1,3}(?:,\d{2})*,\d{3}|\d{1,3}(?:,\d{3})+|\d+)(\.\d{1,2})?$/.exec(trimmed);
  if (!m) return null;
  const clean = m[1]!.replace(/,/g, '') + (m[2] ?? '');
  const minor = Math.round(Number(clean) * 100);
  return minor > 0 ? minor : null;
}

export function NewTenancyForm({ onClose, onCreated }: Props) {
  const { actor } = useRole();
  const [address, setAddress] = useState('');
  const [unit, setUnit] = useState('');
  const [email, setEmail] = useState('');
  const [deposit, setDeposit] = useState('');
  const [country, setCountry] = useState<Country>('IN');
  const [state, setState] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const currency = CURRENCY_FOR_COUNTRY[country];
  const symbol = country === 'US' ? '$' : '₹';

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const depositCents = parseRupeesToMinor(deposit);
    if (depositCents === null) {
      setError(country === 'US' ? 'Enter the deposit in dollars, for example 1800.' : 'Enter the deposit in rupees, for example 150000.');
      return;
    }
    if (country === 'US' && !state) {
      setError('Choose the state the property is in.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      onCreated(await api.createTenancy(actor, { address, unit, tenantEmail: email, depositCents, country, state: country === 'US' ? state : null, currency }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
      setBusy(false);
    }
  };

  return (
    <Modal title="New tenancy" onClose={onClose}>
      <form className="stack" onSubmit={(e) => void submit(e)}>
        <div>
          <label htmlFor="nt-country">Country</label>
          <select id="nt-country" value={country} onChange={(e) => { setCountry(e.target.value as Country); setState(''); }}>
            {COUNTRIES.map((c) => <option key={c} value={c}>{COUNTRY_LABEL[c]}</option>)}
          </select>
          <p className="muted small" style={{ margin: '0.25rem 0 0' }}>Currency: {currency}</p>
        </div>
        {country === 'US' && (
          <div>
            <label htmlFor="nt-state">State</label>
            <select id="nt-state" required value={state} onChange={(e) => setState(e.target.value)}>
              <option value="">Choose a state</option>
              {US_STATES.map((st) => <option key={st.code} value={st.code}>{st.name}</option>)}
            </select>
          </div>
        )}
        <div>
          <label htmlFor="nt-address">Property address</label>
          <input id="nt-address" required maxLength={200} value={address} onChange={(e) => setAddress(e.target.value)} placeholder={country === 'US' ? '1204 Barton Springs Rd, Austin, TX 78704' : 'Prestige Lakeside, Whitefield, Bengaluru 560066'} />
        </div>
        <div>
          <label htmlFor="nt-unit">Flat or unit (optional)</label>
          <input id="nt-unit" maxLength={60} value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="Flat 4B" />
        </div>
        <div>
          <label htmlFor="nt-email">Tenant email</label>
          <input id="nt-email" type="email" required autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div>
          <label htmlFor="nt-deposit">Security deposit ({symbol})</label>
          <input id="nt-deposit" inputMode="decimal" required value={deposit} onChange={(e) => setDeposit(e.target.value)} placeholder={country === 'US' ? '1800' : '150000'} />
        </div>
        {error && <p role="alert" className="form-error">{error}</p>}
        <div className="btn-row">
          <button type="submit" className="btn" disabled={busy}>Create tenancy</button>
          <button type="button" className="btn btn--secondary" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Modal>
  );
}
