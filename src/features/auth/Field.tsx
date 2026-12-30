import { Eye, EyeOff } from 'lucide-react';
import { useState, type InputHTMLAttributes } from 'react';

type Props = InputHTMLAttributes<HTMLInputElement> & { id: string; label: string; error?: string; hint?: string };

/** A labelled input whose error and hint are read with it. Password fields get a show/hide button. */
export function Field({ id, label, error, hint, type, ...input }: Props) {
  const [show, setShow] = useState(false);
  const described = [hint && `${id}-hint`, error && `${id}-err`].filter(Boolean).join(' ');
  const control = (
    <input
      id={id} type={type === 'password' && show ? 'text' : type} {...input}
      aria-invalid={error ? true : undefined} aria-describedby={described || undefined}
    />
  );
  return (
    <div>
      <label htmlFor={id}>{label}</label>
      {type === 'password' ? (
        <div className="input-wrap">
          {control}
          <button type="button" className="icon-btn input-wrap__btn" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow((v) => !v)}>
            {show ? <EyeOff size={20} strokeWidth={1.75} aria-hidden="true" /> : <Eye size={20} strokeWidth={1.75} aria-hidden="true" />}
          </button>
        </div>
      ) : control}
      {hint && <p id={`${id}-hint`} className="muted small" style={{ margin: 0 }}>{hint}</p>}
      {error && <p id={`${id}-err`} className="form-error">{error}</p>}
    </div>
  );
}
