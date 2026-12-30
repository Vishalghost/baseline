import { useEffect, useState } from 'react';
import { loadGen3 } from './backendMode';

/** The backend sends one verification email per address per minute and silently skips the rest. */
export const RESEND_WAIT_SECONDS = 60;

/** `sentAt` is when the last link may have been sent: the button stays off for a minute after it. */
export function ResendLink({ email, sentAt }: { email: string; sentAt: number }) {
  const [since, setSince] = useState(sentAt);
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ error: boolean; text: string } | null>(null);
  const left = Math.max(0, Math.ceil((since + RESEND_WAIT_SECONDS * 1000 - now) / 1000));
  const waiting = left > 0;

  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [waiting]);

  const send = async () => {
    setBusy(true);
    setNote(null);
    try {
      const { gen3Auth } = await loadGen3();
      await gen3Auth.resendVerification(email);
      setNote({ error: false, text: 'Done. If a new link is due, it is on its way. Check your spam folder too.' });
      setSince(Date.now());
      setNow(Date.now());
    } catch (e) {
      setNote({ error: true, text: e instanceof Error ? e.message : 'Could not send the link. Try again.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack stack--tight">
      <button type="button" className="btn btn--secondary" disabled={busy || waiting} onClick={() => void send()}>
        {busy ? 'Sending…' : 'Send the link again'}
      </button>
      {waiting && <p className="muted small" style={{ margin: 0 }}>You can ask for another link in {left} seconds.</p>}
      <p role="status" className={note?.error ? 'form-error' : 'small'} style={{ margin: 0 }}>{note?.text}</p>
    </div>
  );
}
