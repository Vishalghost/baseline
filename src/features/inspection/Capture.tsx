import { useMemo, useRef, useState } from 'react';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import { ChevronLeft, CircleCheck, Plus } from 'lucide-react';
import { AsyncView } from '../../components/AsyncView';
import { api, type InspectionKind, type Tenancy } from '../../lib/api';
import { ConflictError } from '../../lib/errors';
import { clear, saveRoom } from '../../lib/frameStore';
import { useRole } from '../../lib/role';
import { useAsync } from '../../lib/useAsync';
import type { Keyframe } from '../../capture';
import { FrameStrip } from './FrameStrip';
import { RoomRecorder } from './RoomRecorder';
import { uploadFrames, type RoomFrame, type UploadCache } from './uploadFrames';

const DEFAULT_ROOMS = ['Living room', 'Kitchen', 'Bedroom', 'Bathroom', 'Hallway'];
const MAX_FRAMES = 60;
const MAX_ROOMS = 20;
const SEALED_ELSEWHERE = 'This inspection was already sealed from another tab or device. These photos were not saved.';

/** The copy in this browser, which the compare screen reads. */
async function saveLocal(inspectionId: string, items: readonly RoomFrame[]): Promise<void> {
  await clear(inspectionId);
  for (const room of new Set(items.map((i) => i.room))) {
    await saveRoom(inspectionId, room, items.filter((i) => i.room === room).map((i) => i.frame.blob));
  }
}

const selectionKey = (items: readonly RoomFrame[]) => items.map((i) => `${i.room}/${i.frame.meta.id}`).sort().join('\n');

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

/** What the confirmation says. `real` is false in the demo, where the photos stay in this browser. */
interface Sealed {
  frames: number;
  rooms: number;
  real: boolean;
  /** The photos on screen are not the ones an earlier try sealed. */
  changed: boolean;
}

/** A seal that was sent, kept so the identical one can be sent again if its answer is lost. */
interface SentSeal {
  inspectionId: string;
  rooms: string[];
  frames: { id: string; room: string }[];
  items: RoomFrame[];
  real: boolean;
}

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
  const [sealed, setSealed] = useState<Sealed | null>(null);
  const [progress, setProgress] = useState('');
  // Both survive a failed seal: what is already uploaded, and the seals that were sent without a yes.
  const uploads = useRef<UploadCache>(new Map());
  const sentSeals = useRef<SentSeal[]>([]);
  // `sealing` disables the button only after a render; this stops a second click before that.
  const busy = useRef(false);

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

  const finishSeal = async (sent: SentSeal, changed: boolean) => {
    // With real uploads the server holds the photos, so the local copy is written only once the seal is won (a
    // losing tab must not replace the winner's), and failing to write it does not undo the seal.
    if (sent.real) await saveLocal(sent.inspectionId, sent.items).catch(() => undefined);
    setSealed({ frames: sent.frames.length, rooms: sent.rooms.length, real: sent.real, changed });
    setPhase('sealed');
  };

  /**
   * After an error: if the inspection is now sealed, find out whether by us. Only sending an identical seal again
   * can tell, and only once it is sealed: while it is open, an old list could seal a photo since removed.
   * Returns false when there is nothing to add to the error itself.
   */
  const explainSealed = async (onScreen: readonly RoomFrame[]) => {
    const fresh = await api.getTenancy(actor, tenancy.id).catch(() => null);
    const insp = fresh?.inspections.find((i) => i.kind === kind);
    if (!insp?.capturedAt) return false;
    for (const sent of sentSeals.current.filter((s) => s.inspectionId === insp.id).reverse()) {
      try {
        await api.sealInspection(actor, insp.id, { rooms: sent.rooms, frames: sent.frames });
      } catch (e) {
        if (e instanceof ConflictError) continue;
        return false;
      }
      await finishSeal(sent, selectionKey(onScreen) !== selectionKey(sent.items));
      return true;
    }
    setSealError(SEALED_ELSEWHERE);
    return true;
  };

  const seal = async () => {
    if (busy.current) return;
    busy.current = true;
    setSealing(true);
    setSealError('');
    const sealRooms = withFrames;
    const items = sealRooms.flatMap((room) => (frames[room] ?? []).map((frame) => ({ room, frame })));
    try {
      const insp = await api.createInspection(actor, tenancy.id, kind);
      if (total > MAX_FRAMES) throw new Error(`An inspection holds at most ${MAX_FRAMES} frames. Remove ${total - MAX_FRAMES} to continue.`);
      const stored = await uploadFrames(actor, insp.id, items, uploads.current, (done, all) =>
        setProgress(`Uploading ${done} of ${all} photos…`),
      );
      setProgress('');
      if (!stored.real) {
        // In the demo this browser holds the only copy, so it is saved first. Asking for the open inspection again
        // fails if another tab has sealed it meanwhile, whose photos must not be replaced.
        await api.createInspection(actor, tenancy.id, kind);
        await saveLocal(insp.id, items);
      }
      const sent: SentSeal = { inspectionId: insp.id, rooms: sealRooms, frames: stored.frames, items, real: stored.real };
      sentSeals.current.push(sent);
      await api.sealInspection(actor, insp.id, { rooms: sent.rooms, frames: sent.frames });
      await finishSeal(sent, false);
    } catch (e) {
      if (!(await explainSealed(items))) setSealError(e instanceof Error ? e.message : 'Could not seal the inspection. Try again.');
    } finally {
      busy.current = false;
      setProgress('');
      setSealing(false);
    }
  };

  if (phase === 'sealed' && sealed) {
    return (
      <section aria-labelledby="sealed" className="card stack">
        <div className="sealed">
          <CircleCheck size={28} strokeWidth={1.75} aria-hidden="true" />
          <h2 id="sealed" className="card__title">{label} inspection sealed</h2>
        </div>
        <p className="muted">
          {sealed.frames} {sealed.frames === 1 ? 'frame' : 'frames'} across {sealed.rooms} {sealed.rooms === 1 ? 'room' : 'rooms'} are saved
          {sealed.real ? '' : ' on this device'} and can no longer change.
        </p>
        {sealed.changed && (
          <p className="notice" role="alert">Your first try had already sealed the inspection. Changes you made after it are not included.</p>
        )}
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
              {/* No removing while sealing: what is on screen must be what gets sealed. */}
              <FrameStrip room={r} frames={frames[r] ?? []} onRemove={sealing ? undefined : (id) => removeFrame(r, id)} />
            </li>
          ))}
        </ul>
        {over && <p className="notice" role="alert">An inspection holds at most {MAX_FRAMES} frames. Remove {total - MAX_FRAMES} to continue.</p>}
        {sealError && <p className="notice notice--error" role="alert">{sealError}</p>}
        {/* Always present, so screen readers hear it when the text appears. */}
        <div role="status" className="muted num">{progress}</div>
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
