import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Camera, CircleCheck, ChevronLeft, Send, TriangleAlert, X } from 'lucide-react';
import { AsyncView } from '../../components/AsyncView';
import { api, MAX_DESCRIPTION, MAX_TITLE, type Issue, type Tenancy } from '../../lib/api';
import { useRole } from '../../lib/role';
import { safetyTip } from '../../lib/triage';
import { useAsync } from '../../lib/useAsync';
import { CategoryChip, StatusChip, STATUS_HINT } from './IssueBits';
import { downscaleImage } from './photo';

const COMMON_ROOMS = ['Living room', 'Kitchen', 'Bedroom', 'Bathroom', 'Balcony', 'Other / whole flat'];

export function ReportIssue() {
  const { id = '' } = useParams();
  return <ReportView key={id} id={id} />;
}

function ReportView({ id }: { id: string }) {
  const { actor } = useRole();
  const { state, retry } = useAsync(() => api.getTenancy(actor, id), `${id}:${actor.userId}`);
  return <AsyncView state={state} retry={retry}>{(t) => <ReportForm tenancy={t} />}</AsyncView>;
}

function ReportForm({ tenancy }: { tenancy: Tenancy }) {
  const { actor } = useRole();
  const rooms = [...new Set([...COMMON_ROOMS, ...tenancy.inspections.flatMap((i) => i.rooms)])];
  const [room, setRoom] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<Issue | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const pick = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setPhotoBusy(true);
    downscaleImage(file).then(
      (url) => {
        setPhoto(url);
        setPhotoBusy(false);
      },
      (err: unknown) => {
        setError(err instanceof Error ? err.message : 'That photo could not be used.');
        setPhotoBusy(false);
      },
    );
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || photoBusy) return;
    setBusy(true);
    setError(null);
    try {
      setSent(await api.createIssue(actor, tenancy.id, { room, title, description, photo }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Try again.');
      setBusy(false);
    }
  };

  if (sent) return <Sent issue={sent} country={tenancy.country} onAnother={() => {
    setSent(null);
    setBusy(false);
    setRoom('');
    setTitle('');
    setDescription('');
    setPhoto(null);
  }} />;

  return (
    <div className="stack narrow">
      <div>
        <Link className="back-link" to="/dashboard"><ChevronLeft size={18} strokeWidth={1.75} aria-hidden="true" /> Back</Link>
        <p className="eyebrow" style={{ marginTop: 'var(--space-3)' }}>{tenancy.unit || 'Your home'}</p>
        <h1>Report a problem</h1>
        <p className="muted">Tell your landlord what is wrong. Add a photo if you can; it helps them decide what to do.</p>
      </div>
      <form className="card stack" onSubmit={(e) => void submit(e)} noValidate>
        <div>
          <label htmlFor="is-room">Room</label>
          <select id="is-room" value={room} onChange={(e) => setRoom(e.target.value)} required>
            <option value="" disabled>Choose a room</option>
            {rooms.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="is-title">What is the problem?</label>
          <input id="is-title" value={title} maxLength={MAX_TITLE} onChange={(e) => setTitle(e.target.value)} placeholder="For example: kitchen tap is leaking" autoComplete="off" />
        </div>
        <div>
          <label htmlFor="is-desc">Details (optional)</label>
          <textarea id="is-desc" rows={4} value={description} maxLength={MAX_DESCRIPTION} onChange={(e) => setDescription(e.target.value)} placeholder="When did it start? Is it getting worse?" />
          <p className="muted small field-count">{description.length}/{MAX_DESCRIPTION}</p>
        </div>
        <div>
          <span className="label-like">Photo (optional)</span>
          {photo ? (
            <figure className="photo-preview">
              <img src={photo} alt="Photo of the problem you are reporting" />
              <button type="button" className="btn btn--secondary btn--sm" onClick={() => setPhoto(null)}>
                <X size={16} strokeWidth={1.75} aria-hidden="true" /> Remove photo
              </button>
            </figure>
          ) : (
            <div className="btn-row">
              <button type="button" className="btn btn--secondary" disabled={photoBusy} onClick={() => fileRef.current?.click()}>
                <Camera size={18} strokeWidth={1.75} aria-hidden="true" /> {photoBusy ? 'Preparing photo' : 'Take or choose a photo'}
              </button>
            </div>
          )}
          <input
            ref={fileRef}
            className="sr-only"
            type="file"
            accept="image/*"
            capture="environment"
            aria-label="Photo of the problem"
            tabIndex={-1}
            onChange={pick}
          />
        </div>
        {error && <p role="alert" className="form-error">{error}</p>}
        <div className="btn-row">
          <button type="submit" className="btn" disabled={busy || photoBusy}>
            <Send size={18} strokeWidth={1.75} aria-hidden="true" /> {busy ? 'Sending' : 'Send to landlord'}
          </button>
          <Link className="btn btn--quiet" to="/dashboard">Cancel</Link>
        </div>
      </form>
    </div>
  );
}

/** The confirmation. A tenant sees the category and where it stands, never the landlord's estimate. */
function Sent({ issue, country, onAnother }: { issue: Issue; country: Tenancy['country']; onAnother: () => void }) {
  const tip = safetyTip(issue.triage, country);
  return (
    <div className="stack narrow">
      <div className="card stack" role="status">
        <span className="tile tile--ok tile--lg" aria-hidden="true"><CircleCheck size={28} strokeWidth={1.75} /></span>
        <h1>Sent to your landlord</h1>
        <p className="muted">{issue.title} · {issue.room}</p>
        <div className="chip-row">
          <span className="muted small" style={{ alignSelf: 'center' }}>Auto-triage:</span>
          <CategoryChip category={issue.triage.category} />
          <StatusChip status={issue.status} />
        </div>
        <p className="muted">{STATUS_HINT[issue.status]}</p>
      </div>
      {tip && (
        <div className="callout callout--danger" role="note">
          <TriangleAlert size={20} strokeWidth={1.75} aria-hidden="true" />
          <p><strong>Stay safe while you wait.</strong> {tip}</p>
        </div>
      )}
      <div className="btn-row">
        <Link className="btn" to={`/issues/${issue.id}`}>See this report</Link>
        <Link className="btn btn--secondary" to="/issues">All my reports</Link>
        <button type="button" className="btn btn--quiet" onClick={onAnother}>Report another problem</button>
      </div>
    </div>
  );
}
