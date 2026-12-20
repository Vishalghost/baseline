import { useMemo, useRef, useState } from 'react';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import { ChevronLeft, CircleCheck, Plus } from 'lucide-react';
import { AsyncView } from '../../components/AsyncView';
import { api, type InspectionKind, type Tenancy } from '../../lib/api';
import { clear, saveRoom } from '../../lib/frameStore';
import { useRole } from '../../lib/role';
import { useAsync } from '../../lib/useAsync';
import type { Keyframe } from '../../capture';
import { FrameStrip } from './FrameStrip';
import { RoomRecorder } from './RoomRecorder';

const DEFAULT_ROOMS = ['Living room', 'Kitchen', 'Bedroom', 'Bathroom', 'Hallway'];
const MAX_FRAMES = 60;
const MAX_ROOMS = 20;

export function Capture() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const kind: InspectionKind = params.get('kind') === 'MOVE_OUT' ? 'MOVE_OUT' : 'MOVE_IN';
  const { actor } = useRole();
  // Loading the tenancy is the access check: someone who is not a party to it gets an error state.
  const { state, retry } = useAsync(() => api.getTenancy(actor, id), `${id}:${actor.userId}`);
  const label = kind === 'MOVE_OUT' ? 'move-out' : 'move-in';

  return (
    <AsyncView state={state} retry={retry}>
      {(t) => {
        const insp = t.inspections.find((i) => i.kind === kind);
        const locked = t.status === 'REPORT_ISSUED' || Boolean(insp?.capturedAt);
        return (
          <div className="stack">
            <div className="page-head">
              <div>
                <p className="eyebrow">{label} inspection</p>
                <h1>Record a walkthrough</h1>
              </div>
              <Link className="back-link" to={`/tenancies/${id}`}><ChevronLeft size={16} strokeWidth={1.75} aria-hidden="true" /> Back to tenancy</Link>
            </div>
            {locked ? (
              <section aria-labelledby="locked" className="card stack">
                <h2 id="locked" className="card__title">Recording is locked</h2>
                <p className="muted">
                  {t.status === 'REPORT_ISSUED'
                    ? 'The report has been issued, so this inspection can no longer change.'
                    : 'This inspection is sealed, so frames can no longer be added.'}
                </p>
              </section>
            ) : (
              <Walkthrough tenancy={t} kind={kind} />
            )}
          </div>
        );
      }}
    </AsyncView>
  );
}

type Phase = 'record' | 'review' | 'sealed';

function Walkthrough({ tenancy, kind }: { tenancy: Tenancy; kind: InspectionKind }) {
  const { actor } = useRole();
  const [rooms, setRooms] = useState<string[]>(DEFAULT_ROOMS);
  const [frames, setFrames] = useState<Record<string, Keyframe[]>>({});
  const [active, setActive] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>('record');
  const [newRoom, setNewRoom] = useState('');
  const [roomError, setRoomError] = useState('');
  const [sealing, setSealing] = useState(false);
  const [sealError, setSealError] = useState('');
  const [sealedCount, setSealedCount] = useState(0);
  // Survives a failed seal so a retry does not ask for the same upload URLs twice.
  const requested = useRef<{ inspectionId: string; count: number } | null>(null);

  const total = useMemo(() => Object.values(frames).reduce((n, f) => n + f.length, 0), [frames]);
  const withFrames = rooms.filter((r) => (frames[r]?.length ?? 0) > 0);
  const label = kind === 'MOVE_OUT' ? 'Move-out' : 'Move-in';

  const commit = (room: string, kept: Keyframe[], next: 'pick' | 'advance') => {
    setFrames((f) => ({ ...f, [room]: kept }));
    if (next === 'advance') {
      const after = rooms.slice(rooms.indexOf(room) + 1).find((r) => (frames[r]?.length ?? 0) === 0);
      setActive(after ?? null);
    } else {
      setActive(null);
    }
  };

  const addRoom = () => {
    const name = newRoom.trim().replace(/\s+/g, ' ');
    if (!name) return;
    if (name.length > 40) return setRoomError('Keep room names under 40 characters.');
    const existing = rooms.find((r) => r.toLowerCase() === name.toLowerCase());
    if (existing) {
      setRoomError('');
      setNewRoom('');
      setActive(existing);
      return;
    }
    if (rooms.length >= MAX_ROOMS) return setRoomError(`An inspection holds at most ${MAX_ROOMS} rooms.`);
    setRooms((r) => [...r, name]);
    setRoomError('');
    setNewRoom('');
    setActive(name);
  };

  const removeFrame = (room: string, id: string) =>
    setFrames((f) => ({ ...f, [room]: (f[room] ?? []).filter((k) => k.meta.id !== id) }));

  const seal = async () => {
    setSealing(true);
    setSealError('');
    try {
      const sealRooms = withFrames;
      const insp = await api.createInspection(actor, tenancy.id, kind);
      await clear(insp.id);
      for (const r of sealRooms) {
        await saveRoom(insp.id, r, (frames[r] ?? []).map((k) => k.blob));
      }
      // Only ask for the URLs this inspection does not have yet, so a retry after edits never double-counts.
      const already = requested.current?.inspectionId === insp.id ? requested.current.count : 0;
      if (total > MAX_FRAMES) throw new Error(`An inspection holds at most ${MAX_FRAMES} frames. Remove ${total - MAX_FRAMES} to continue.`);
      if (total > already) {
        await api.requestUploadUrls(actor, insp.id, total - already);
        // The mock's upload URLs are placeholders; the frames stay in this browser until a backend exists.
        requested.current = { inspectionId: insp.id, count: total };
      }
      await api.sealInspection(actor, insp.id, { rooms: sealRooms });
      setSealedCount(total);
      setPhase('sealed');
    } catch (e) {
      setSealError(e instanceof Error ? e.message : 'Could not seal the inspection. Try again.');
    } finally {
      setSealing(false);
    }
  };

  if (phase === 'sealed') {
    return (
      <section aria-labelledby="sealed" className="card stack">
        <div className="sealed">
          <CircleCheck size={28} strokeWidth={1.75} aria-hidden="true" />
          <h2 id="sealed" className="card__title">{label} inspection sealed</h2>
        </div>
        <p className="muted">
          {sealedCount} {sealedCount === 1 ? 'frame' : 'frames'} across {withFrames.length} {withFrames.length === 1 ? 'room' : 'rooms'} are saved on
          this device and can no longer change.
        </p>
        <div className="btn-row">
          <Link className="btn" to={`/tenancies/${tenancy.id}`}>Back to tenancy</Link>
          {kind === 'MOVE_OUT' && <Link className="btn btn--secondary" to={`/tenancies/${tenancy.id}/compare`}>Compare before and after</Link>}
        </div>
      </section>
    );
  }

  if (phase === 'review') {
    const over = total > MAX_FRAMES;
    return (
      <section aria-labelledby="review" className="stack">
        <div>
          <h2 id="review">Review frames</h2>
          <p className="muted">
            <span className="num">{total}</span> {total === 1 ? 'frame' : 'frames'} in {withFrames.length} {withFrames.length === 1 ? 'room' : 'rooms'}.
            Remove any frame you do not want to keep. Once sealed, nothing can change.
          </p>
        </div>
        {withFrames.length === 0 && <p className="notice" role="status">No frames yet. Go back and record at least one room.</p>}
        <ul className="review-rooms">
          {withFrames.map((r) => (
            <li key={r} className="card stack">
              <h3 className="card__title">{r} <span className="muted num">({frames[r]?.length})</span></h3>
              <FrameStrip room={r} frames={frames[r] ?? []} onRemove={(id) => removeFrame(r, id)} />
            </li>
          ))}
        </ul>
        {over && <p className="notice" role="alert">An inspection holds at most {MAX_FRAMES} frames. Remove {total - MAX_FRAMES} to continue.</p>}
        {sealError && <p className="notice notice--error" role="alert">{sealError}</p>}
        <div className="btn-row">
          <button type="button" className="btn btn--secondary" onClick={() => setPhase('record')} disabled={sealing}>Back to recording</button>
          <button type="button" className="btn" onClick={() => void seal()} disabled={sealing || total === 0 || over}>
            {sealing ? 'Sealing…' : 'Finish and seal'}
          </button>
        </div>
      </section>
    );
  }

  if (active) {
    const current = frames[active] ?? [];
    const others = total - current.length;
    return (
      <RoomRecorder
        key={active}
        room={active}
        existing={current}
        budget={MAX_FRAMES - others - current.length}
        totalKept={others + current.length}
        maxFrames={MAX_FRAMES}
        onDone={(kept) => commit(active, kept, 'advance')}
        onChangeRoom={(kept) => commit(active, kept, 'pick')}
      />
    );
  }

  return (
    <section aria-labelledby="pick" className="stack">
      <div>
        <h2 id="pick">Which room are you in?</h2>
        <p className="muted">Pick a room, then walk slowly around it. Sharp, different views are kept automatically.</p>
      </div>
      <ul className="chips">
        {rooms.map((r) => {
          const n = frames[r]?.length ?? 0;
          return (
            <li key={r}>
              <button type="button" className={`chip${n > 0 ? ' chip--done' : ''}`} onClick={() => setActive(r)}>
                {r}
                {n > 0 && <span className="chip__count num"> {n}</span>}
              </button>
            </li>
          );
        })}
      </ul>
      <form
        className="add-room"
        onSubmit={(e) => {
          e.preventDefault();
          addRoom();
        }}
      >
        <label htmlFor="new-room">Add another room</label>
        <div className="add-room__row">
          <input id="new-room" value={newRoom} maxLength={60} onChange={(e) => setNewRoom(e.target.value)} placeholder="For example, Balcony" />
          <button type="submit" className="btn btn--secondary"><Plus size={16} strokeWidth={1.75} aria-hidden="true" /> Add room</button>
        </div>
        {roomError && <p className="form-error" role="alert">{roomError}</p>}
      </form>
      <div className="recorder__summary">
        <p className="muted" role="status">
          <span className="num">{total}</span> of {MAX_FRAMES} frames kept in {withFrames.length} {withFrames.length === 1 ? 'room' : 'rooms'}.
        </p>
        <button type="button" className="btn" onClick={() => setPhase('review')} disabled={total === 0}>
          Review frames
        </button>
      </div>
    </section>
  );
}
