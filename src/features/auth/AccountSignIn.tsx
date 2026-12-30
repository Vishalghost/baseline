// Sign-in and sign-up against the real backend (VITE_BACKEND=gen3). The demo build never renders this.
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { ErrorState } from '../../components/ErrorState';
import { Spinner } from '../../components/Spinner';
import { useRole } from '../../lib/role';
import { loadGen3 } from './backendMode';
import { Field } from './Field';
import { ResendLink } from './ResendLink';

type View = 'sign-in' | 'sign-up' | 'check-email';
type Errors = Partial<Record<'name' | 'email' | 'password' | 'form', string>>;

const TITLE: Record<View, string> = { 'sign-in': 'Sign in', 'sign-up': 'Create your account', 'check-email': 'Check your email' };
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function AccountSignIn() {
  const { account } = useRole();
  const from = (useLocation().state as { from?: string } | null)?.from;
  const [view, setView] = useState<View>('sign-in');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  /** Set when a sign-in was refused as unverified, which emails a link. */
  const [unverified, setUnverified] = useState<{ email: string; at: number } | null>(null);
  const [signedUpAt, setSignedUpAt] = useState(0);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const shown = useRef<View>('sign-in');

  useEffect(() => {
    if (shown.current === view) return;
    shown.current = view;
    headingRef.current?.focus();
  }, [view]);

  if (!account || account.state.status === 'loading') return <Spinner />;
  if (account.state.status === 'error') return <ErrorState message={account.state.message} onRetry={() => void account.refresh()} />;
  if (account.state.status === 'needs-profile') return <Navigate to="/complete-profile" replace />;
  if (account.state.status === 'ready') return <Navigate to={from ?? '/dashboard'} replace />;

  const go = (next: View) => {
    setView(next);
    setErrors({});
    setUnverified(null);
    setPassword('');
  };

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const signingUp = view === 'sign-up';
    const found: Errors = {};
    if (signingUp && (!name.trim() || name.trim().length > 80)) found.name = 'Enter your name (up to 80 characters).';
    if (!EMAIL.test(email.trim())) found.email = 'Enter a valid email address.';
    if (signingUp && password.length < 10) found.password = 'Use a password of at least 10 characters.';
    else if (!password) found.password = 'Enter your password.';
    setErrors(found);
    setUnverified(null);
    const first = (['name', 'email', 'password'] as const).find((k) => found[k]);
    if (first) {
      e.currentTarget.querySelector<HTMLElement>(`#account-${first}`)?.focus();
      return;
    }
    setBusy(true);
    let gen3: Awaited<ReturnType<typeof loadGen3>>;
    try {
      gen3 = await loadGen3();
    } catch {
      // A code chunk that failed to load stays failed in this page, so a reload is the way out.
      setErrors({ form: 'Could not load sign-in. Check your connection and reload the page.' });
      setBusy(false);
      return;
    }
    try {
      if (signingUp) {
        const result = await gen3.gen3Auth.signUp({ name, email, password });
        if (result.status === 'verify-email') {
          go('check-email');
          setSignedUpAt(Date.now());
        } else {
          await account.refresh();
        }
      } else {
        await gen3.gen3Auth.signIn(email, password);
        await account.refresh();
      }
    } catch (err) {
      if (err instanceof gen3.EmailNotVerifiedError) setUnverified({ email: email.trim(), at: Date.now() });
      else if (err instanceof gen3.ProfileRequiredError) await account.refresh();
      else setErrors({ form: err instanceof Error ? err.message : 'Something went wrong. Try again.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth">
      <div className="auth__card card">
        <h1 ref={headingRef} tabIndex={-1}>{TITLE[view]}</h1>
        {view === 'check-email' ? (
          <div className="stack">
            <p>
              If {email.trim()} can be used for a new account, we have emailed it a link. Open the link to confirm the
              address, then sign in. You will choose landlord or tenant after that.
            </p>
            <p className="muted small">Nothing after a few minutes? Check your spam folder. If the link does not work, come back here and sign in: we will email a new one if you need it.</p>
            <ResendLink key={signedUpAt} email={email.trim()} sentAt={signedUpAt} />
            <button type="button" className="btn" onClick={() => go('sign-in')}>Back to sign in</button>
          </div>
        ) : (
          <>
            {unverified && (
              <div className="stack stack--tight">
                <div role="alert">
                  <p className="form-error">Confirm your email address before signing in.</p>
                  <p className="small" style={{ margin: 0 }}>
                    We have emailed {unverified.email} a link (if one went out in the last minute, use that one). It may end on a plain
                    confirmation page: come back here to sign in.
                  </p>
                </div>
                <ResendLink key={unverified.at} email={unverified.email} sentAt={unverified.at} />
              </div>
            )}
            <form className="stack" onSubmit={(e) => void submit(e)} noValidate>
              {view === 'sign-up' && (
                <Field id="account-name" label="Name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} error={errors.name} />
              )}
              <Field id="account-email" label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} error={errors.email} />
              <Field
                key={view} id="account-password" label="Password" type="password"
                autoComplete={view === 'sign-up' ? 'new-password' : 'current-password'}
                hint={view === 'sign-up' ? 'At least 10 characters.' : undefined}
                value={password} onChange={(e) => setPassword(e.target.value)} error={errors.password}
              />
              {errors.form && <p role="alert" className="form-error">{errors.form}</p>}
              <button type="submit" className="btn" disabled={busy}>
                {view === 'sign-up' ? (busy ? 'Creating account…' : 'Create account') : busy ? 'Signing in…' : 'Sign in'}
              </button>
            </form>
            <button type="button" className="link-btn" disabled={busy} onClick={() => go(view === 'sign-up' ? 'sign-in' : 'sign-up')}>
              {view === 'sign-up' ? 'I already have an account' : 'Create an account'}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
