import { useEffect, useRef, useState, type FormEvent } from 'react';
import { CircleCheck, LifeBuoy, Send } from 'lucide-react';
import { AsyncView } from '../../components/AsyncView';
import { EmptyState } from '../../components/EmptyState';
import { api, MAX_SUBJECT, MAX_SUPPORT_MESSAGE, MIN_SUBJECT, type SupportTicket } from '../../lib/api';
import { formatDateTime } from '../../lib/format';
import { useRole } from '../../lib/role';
import { useLive } from '../../lib/useLive';

/** Plain answers about how Baseline works. No legal claims. */
export const FAQ: readonly { q: string; a: string }[] = [
  {
    q: 'What is Baseline?',
    a: 'Baseline keeps one shared record of what a home looked like at move-in and at move-out, so a landlord and a tenant can talk about the deposit with the same pictures in front of them.',
  },
  {
    q: 'Who records the walkthrough?',
    a: 'The landlord records the walkthrough with the phone camera. The tenant can see the move-in and move-out record and the deposit report, and can dispute any line of it.',
  },
  {
    q: 'What does the tenant see?',
    a: "A tenant sees their own problem reports, the status of each one, messages with the landlord, and the deposit report once it is issued. They never see the landlord's service contacts.",
  },
  {
    q: 'How do I report a problem as a tenant?',
    a: 'Open Your home and choose Report a problem. Pick the room, describe what is wrong and add a photo. The landlord is notified and the status updates as they act on it.',
  },
  {
    q: 'Who decides the deductions?',
    a: 'The landlord reviews and confirms every suggestion. The automatic suggestions are labelled, and nothing reaches the tenant until the landlord confirms it.',
  },
  {
    q: 'Does Baseline give legal advice?',
    a: 'No. Baseline records evidence and itemises charges. It is not a law firm, so ask a lawyer where you live about your own situation.',
  },
];

const STATUS_CLASS: Record<SupportTicket['status'], string> = { OPEN: 'badge--warn', ANSWERED: 'badge--ok' };

export function Help() {
  const { actor, region } = useRole();
  const { state, retry } = useLive(() => api.listSupportTickets(actor), actor.userId);
  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <p className="eyebrow">Support</p>
          <h1>Help</h1>
          <p className="muted">Send a message to the Baseline team. You can see it and its status below.</p>
        </div>
      </div>
      <ContactForm />
      <section aria-labelledby="my-tickets" className="stack">
        <h2 id="my-tickets">Your messages</h2>
        <AsyncView state={state} retry={retry}>
          {(tickets) =>
            tickets.length === 0 ? (
              <EmptyState icon={LifeBuoy} title="No messages yet" description="When you send a message to support it appears here." />
            ) : (
              <ul className="list list--tight">
                {tickets.map((t) => (
                  <li key={t.id} className="card ticket">
                    <div className="ticket__head">
                      <h3 className="card__title" style={{ margin: 0 }}>{t.subject}</h3>
                      <span className={`badge ${STATUS_CLASS[t.status]}`}>{t.status === 'OPEN' ? 'OPEN' : 'ANSWERED'}</span>
                    </div>
                    <p className="muted small">{formatDateTime(t.createdAt, region)}</p>
                    <p className="ticket__body">{t.message}</p>
                  </li>
                ))}
              </ul>
            )
          }
        </AsyncView>
      </section>
      <section aria-labelledby="faq" className="stack stack--tight">
        <h2 id="faq">Common questions</h2>
        <div className="card faq">
          {FAQ.map((f) => (
            <details key={f.q}>
              <summary>{f.q}</summary>
              <p>{f.a}</p>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}

function ContactForm() {
  const { actor } = useRole();
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [errors, setErrors] = useState<{ subject?: string; message?: string; form?: string }>({});
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const subjectRef = useRef<HTMLInputElement>(null);
  const messageRef = useRef<HTMLTextAreaElement>(null);

  // Focus lands on the first bad field, which also reads out its error (aria-describedby).
  useEffect(() => {
    if (errors.subject) subjectRef.current?.focus();
    else if (errors.message) messageRef.current?.focus();
  }, [errors]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setSent(false);
    const next: typeof errors = {};
    const s = subject.trim();
    const m = message.trim();
    if (s.length < MIN_SUBJECT || s.length > MAX_SUBJECT) next.subject = `Give the subject ${MIN_SUBJECT} to ${MAX_SUBJECT} characters.`;
    if (!m) next.message = 'Write a message.';
    else if (m.length > MAX_SUPPORT_MESSAGE) next.message = `Keep the message under ${MAX_SUPPORT_MESSAGE} characters.`;
    setErrors(next);
    if (next.subject || next.message) return;
    setBusy(true);
    try {
      await api.createSupportTicket(actor, { subject: s, message: m });
      setSubject('');
      setMessage('');
      setSent(true);
    } catch (err) {
      // The text stays in the fields so nothing is lost.
      setErrors({ form: err instanceof Error ? err.message : 'Could not send your message. Try again.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="card stack" onSubmit={(e) => void submit(e)} noValidate aria-labelledby="contact-support">
      <h2 id="contact-support">Contact support</h2>
      <div>
        <label htmlFor="help-subject">Subject</label>
        <input
          ref={subjectRef} id="help-subject" value={subject} maxLength={MAX_SUBJECT + 50} onChange={(e) => setSubject(e.target.value)}
          aria-invalid={errors.subject ? true : undefined} aria-describedby={errors.subject ? 'help-subject-err' : undefined}
        />
        {errors.subject && <p id="help-subject-err" className="form-error">{errors.subject}</p>}
      </div>
      <div>
        <label htmlFor="help-message">Message</label>
        <textarea
          ref={messageRef} id="help-message" rows={5} value={message} onChange={(e) => setMessage(e.target.value)}
          aria-invalid={errors.message ? true : undefined} aria-describedby={errors.message ? 'help-message-err' : undefined}
        />
        <p className="muted small field-count">{message.trim().length} / {MAX_SUPPORT_MESSAGE}</p>
        {errors.message && <p id="help-message-err" className="form-error">{errors.message}</p>}
      </div>
      {errors.form && <p role="alert" className="form-error">{errors.form}</p>}
      <div className="btn-row">
        <button type="submit" className="btn" disabled={busy}>
          <Send size={16} strokeWidth={1.75} aria-hidden="true" /> {busy ? 'Sending…' : 'Send message'}
        </button>
      </div>
      <p role="status" className="small" style={{ margin: 0 }}>
        {sent && (
          <span className="badge badge--ok"><CircleCheck size={14} strokeWidth={1.75} aria-hidden="true" /> Message sent. It is listed below.</span>
        )}
      </p>
    </form>
  );
}
