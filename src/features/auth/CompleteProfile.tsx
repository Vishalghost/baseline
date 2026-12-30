// The first sign-in on the real backend: the account exists, the profile (which fixes the role) does not.
import { useState, type FormEvent } from 'react';
import { Navigate } from 'react-router-dom';
import { ErrorState } from '../../components/ErrorState';
import { Spinner } from '../../components/Spinner';
import { ROLE_LABEL, ROLES, type Role } from '../../domain/roles';
import { normalizePhone, type Country } from '../../lib/api';
import { useRole } from '../../lib/role';
import { loadGen3 } from './backendMode';
import { Field } from './Field';

type Errors = Partial<Record<'name' | 'role' | 'country' | 'phone' | 'form', string>>;

export function CompleteProfile() {
  const { account, signOut } = useRole();
  /** Null until the person types: the name given at sign-up is offered until then. */
  const [typedName, setName] = useState<string | null>(null);
  const [role, setRole] = useState<Role | ''>('');
  const [country, setCountry] = useState<Country | ''>('');
  const [phone, setPhone] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  /** Set when a profile already existed with a different role from the one chosen here. */
  const [existingRole, setExistingRole] = useState<Role | null>(null);

  if (!account) return <Navigate to="/sign-in" replace />;
  const { state, refresh } = account;
  if (state.status === 'loading') return <Spinner />;
  if (state.status === 'error') return <ErrorState message={state.message} onRetry={() => void refresh()} />;
  if (state.status === 'signed-out') return <Navigate to="/sign-in" replace />;
  if (state.status === 'ready') return <Navigate to="/dashboard" replace />;
  const name = typedName ?? state.name;

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const found: Errors = {};
    if (!name.trim() || name.trim().length > 80) found.name = 'Enter your name (up to 80 characters).';
    if (!role) found.role = 'Choose landlord or tenant.';
    if (!country) found.country = 'Choose India or the United States.';
    if (phone.trim() && country && !normalizePhone(phone, country)) found.phone = 'Enter a valid phone number for your country.';
    setErrors(found);
    const first = (['name', 'role', 'country', 'phone'] as const).find((k) => found[k]);
    if (first || !role || !country) {
      e.currentTarget.querySelector<HTMLElement>(first === 'role' ? 'input[name="role"]' : `#profile-${first}`)?.focus();
      return;
    }
    setBusy(true);
    try {
      const { gen3Auth } = await loadGen3();
      const actor = await gen3Auth.completeProfile({ name, role, country, phone: phone.trim() || undefined });
      if (actor.role !== role) setExistingRole(actor.role);
      else await refresh();
    } catch (err) {
      setErrors({ form: err instanceof Error ? err.message : 'Could not save your profile. Try again.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth">
      <div className="auth__card card">
        <h1>Complete your profile</h1>
        {existingRole ? (
          <div className="stack">
            <p role="alert">You already have a profile as a {ROLE_LABEL[existingRole].toLowerCase()}. The role cannot be changed.</p>
            <button type="button" className="btn" onClick={() => void refresh()}>Continue</button>
          </div>
        ) : (
          <>
            <p className="muted small" style={{ margin: 0 }}>Signed in as {state.email}.</p>
            <form className="stack" onSubmit={(e) => void submit(e)} noValidate>
              <Field id="profile-name" label="Name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} error={errors.name} />
              <fieldset className="picker" aria-describedby={errors.role ? 'profile-role-note profile-role-err' : 'profile-role-note'}>
                <legend>Your role</legend>
                <p id="profile-role-note" className="muted small" style={{ margin: 0 }}>Choose carefully: your role cannot be changed later.</p>
                {ROLES.map((r) => (
                  <label key={r} className="check">
                    <input type="radio" name="role" value={r} checked={role === r} onChange={() => setRole(r)} />
                    <span>{ROLE_LABEL[r]}</span>
                  </label>
                ))}
                {errors.role && <p id="profile-role-err" className="form-error">{errors.role}</p>}
              </fieldset>
              <div>
                <label htmlFor="profile-country">Country</label>
                <select
                  id="profile-country" value={country} onChange={(e) => setCountry(e.target.value as Country | '')}
                  aria-invalid={errors.country ? true : undefined} aria-describedby={errors.country ? 'profile-country-err' : undefined}
                >
                  <option value="">Choose a country</option>
                  <option value="IN">India</option>
                  <option value="US">United States</option>
                </select>
                {errors.country && <p id="profile-country-err" className="form-error">{errors.country}</p>}
              </div>
              <Field
                id="profile-phone" label="Phone (optional)" type="tel" autoComplete="tel" hint="A landlord's phone is shown to their tenants."
                value={phone} onChange={(e) => setPhone(e.target.value)} error={errors.phone}
              />
              {errors.form && <p role="alert" className="form-error">{errors.form}</p>}
              <button type="submit" className="btn" disabled={busy}>{busy ? 'Saving…' : 'Save profile'}</button>
            </form>
          </>
        )}
        <button type="button" className="link-btn" onClick={signOut}>Sign out</button>
      </div>
    </div>
  );
}
