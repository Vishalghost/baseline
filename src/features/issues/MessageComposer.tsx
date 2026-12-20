import { useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Send } from 'lucide-react';
import { api, MAX_MESSAGE } from '../../lib/api';
import { useRole } from '../../lib/role';

/** A textarea and a Send button. Enter sends, Shift+Enter adds a line. The text stays if sending fails. */
export function MessageComposer({ issueId, placeholder }: { issueId: string; placeholder: string }) {
  const { actor } = useRole();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const empty = text.trim() === '';

  const send = async () => {
    if (busy || empty) return;
    setBusy(true);
    setError(null);
    try {
      await api.addIssueMessage(actor, issueId, text);
      setText('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send the message. Try again.');
    } finally {
      setBusy(false);
      // A disabled textarea drops focus; hand it back so the next message can be typed straight away.
      setTimeout(() => box.current?.focus(), 0);
    }
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void send();
    }
  };
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void send();
  };

  return (
    <form className="composer" onSubmit={onSubmit} noValidate>
      <label htmlFor="msg-text" className="sr-only">Write a message</label>
      <textarea
        id="msg-text"
        ref={box}
        rows={2}
        value={text}
        maxLength={MAX_MESSAGE}
        disabled={busy}
        placeholder={placeholder}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={onKeyDown}
        aria-describedby="msg-hint"
      />
      <div className="composer__bar">
        <span id="msg-hint" className="muted small">Enter to send, Shift+Enter for a new line · {text.length}/{MAX_MESSAGE}</span>
        <button type="submit" className="btn btn--sm" disabled={busy || empty}>
          <Send size={16} strokeWidth={2} aria-hidden="true" /> {busy ? 'Sending…' : 'Send'}
        </button>
      </div>
      {error && <p role="alert" className="form-error">{error}</p>}
    </form>
  );
}
