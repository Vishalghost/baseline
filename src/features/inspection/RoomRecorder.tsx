import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, ImagePlus, Pause, Play, ArrowRight, TriangleAlert } from 'lucide-react';
import {
  CaptureError,
  LiveCapture,
  captureFromFiles,
  isInAppBrowser,
  type Decision,
  type Keyframe,
} from '../../capture';
import { FrameStrip } from './FrameStrip';

interface Props {
  room: string;
  /** Frames already kept for this room from an earlier visit. */
  existing: readonly Keyframe[];
  /** How many more frames the inspection can still take. */
  budget: number;
  totalKept: number;
  maxFrames: number;
  onDone: (frames: Keyframe[]) => void;
  onChangeRoom: (frames: Keyframe[]) => void;
}

type Status = 'idle' | 'starting' | 'running' | 'paused';

const HINTS: Partial<Record<Decision['reason'], string>> = {
  blurry: 'Hold steady',
  exposure: 'Too dark or too bright',
  'lens-blocked': 'Something is covering the lens',
  'no-change': 'Move to a new view',
};

function preflight(): CaptureError | null {
  if (typeof window !== 'undefined' && window.isSecureContext === false) {
    return new CaptureError('insecure-context', 'Camera access requires HTTPS');
  }
  if (!globalThis.navigator?.mediaDevices?.getUserMedia) {
    return isInAppBrowser()
      ? new CaptureError('in-app-browser', 'Camera unavailable in this in-app browser')
      : new CaptureError('unsupported', 'getUserMedia is not supported');
  }
  return null;
}

function problemCopy(e: CaptureError): { title: string; body: string } {
  switch (e.code) {
    case 'permission-denied':
      return {
        title: 'Camera access is blocked',
        body: 'Allow the camera for this site in your browser settings, then try again. Or add photos from your phone instead.',
      };
    case 'no-camera':
      return { title: 'No camera found', body: 'This device has no usable camera. You can add photos from your gallery instead.' };
    case 'in-app-browser':
      return {
        title: 'Open this page in Chrome or Safari',
        body: 'In-app browsers often block the camera. Open the link in your main browser, or add photos instead.',
      };
    case 'insecure-context':
      return { title: 'The camera needs a secure page', body: 'Open this app over HTTPS to use the camera, or add photos instead.' };
    case 'unsupported':
      return { title: 'This browser cannot open the camera', body: 'Use a recent Chrome, Safari or Edge, or add photos instead.' };
    case 'stream-ended':
      return { title: 'The camera stopped', body: 'The frames you already captured are kept. Start the camera again to continue.' };
    default:
      return { title: 'The camera could not start', body: 'Try again, or add photos from your phone instead.' };
  }
}

export function RoomRecorder({ room, existing, budget, totalKept, maxFrames, onDone, onChangeRoom }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const lcRef = useRef<LiveCapture | null>(null);
  const mounted = useRef(true);
  const [status, setStatus] = useState<Status>('idle');
  const [problem, setProblem] = useState<CaptureError | null>(preflight);
  const [added, setAdded] = useState<Keyframe[]>([]);
  const [hint, setHint] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');

  const kept = existing.length + added.length;
  const left = budget - added.length;
  const full = left <= 0;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      const lc = lcRef.current;
      lcRef.current = null;
      if (lc) void lc.stop().catch(() => undefined);
    };
  }, []);

  const start = async () => {
    setProblem(null);
    setNote('');
    const early = preflight();
    if (early) {
      setProblem(early);
      return;
    }
    setStatus('starting');
    // A restart after "stream-ended" replaces the capture: bank the old one's frames first.
    const old = lcRef.current;
    lcRef.current = null;
    if (old) {
      try {
        const res = await old.stop();
        if (mounted.current) {
          setAdded((a) => {
            const ids = new Set(a.map((f) => f.meta.id));
            return [...a, ...res.frames.filter((f) => !ids.has(f.meta.id))].sort((x, y) => x.meta.seq - y.meta.seq);
          });
        }
      } catch {
        // Its frames already reached `added` through onFrame.
      }
    }
    try {
      const lc = new LiveCapture({
        room,
        video: videoRef.current ?? undefined,
        config: { maxFrames: Math.max(1, left) },
        onFrame: (f) => mounted.current && setAdded((a) => [...a, f].sort((x, y) => x.meta.seq - y.meta.seq)),
        onDropped: (id) => mounted.current && setAdded((a) => a.filter((f) => f.meta.id !== id)),
        onSample: (d) => mounted.current && setHint(d.keep ? '' : (HINTS[d.reason] ?? '')),
        onStateChange: (s) => {
          if (!mounted.current) return;
          if (s === 'running') setStatus('running');
          else if (s === 'paused') setStatus('paused');
          else setStatus('idle');
        },
        onError: (e) => {
          if (!mounted.current) return;
          setProblem(e);
          if (e.code === 'stream-ended') setStatus('idle');
        },
      });
      lcRef.current = lc;
      await lc.start();
    } catch (e) {
      lcRef.current = null;
      if (!mounted.current) return;
      setStatus('idle');
      setProblem(e instanceof CaptureError ? e : new CaptureError('capture-failed', 'Could not start the camera'));
    }
  };

  const togglePause = () => {
    const lc = lcRef.current;
    if (!lc) return;
    if (status === 'running') lc.pause();
    else lc.resume();
  };

  /** Stops the camera and returns this room's frames. */
  const harvest = useCallback(async (): Promise<Keyframe[]> => {
    const lc = lcRef.current;
    lcRef.current = null;
    const merge = (live: readonly Keyframe[]) => {
      // Photos from "Use photos instead" live only in `added`; live frames are in both. Dedupe by id.
      const seen = new Set(existing.map((f) => f.meta.id));
      const out = [...existing];
      for (const f of [...added, ...live]) {
        if (!seen.has(f.meta.id)) {
          seen.add(f.meta.id);
          out.push(f);
        }
      }
      return out;
    };
    if (!lc) return merge([]);
    try {
      const res = await lc.stop();
      return merge(res.frames);
    } catch {
      return merge([]);
    }
  }, [existing, added]);

  const finish = async (go: (f: Keyframe[]) => void) => {
    setBusy(true);
    go(await harvest());
  };

  const onFiles = async (files: FileList | null) => {
    const list = files ? Array.from(files) : [];
    if (fileRef.current) fileRef.current.value = '';
    if (list.length === 0 || full) return;
    setBusy(true);
    setNote('');
    try {
      const res = await captureFromFiles(list, { room, config: { maxFrames: Math.max(1, left) } });
      if (!mounted.current) return;
      setAdded((a) => [...a, ...res.frames]);
      const skipped = res.rejected?.length ?? 0;
      setNote(
        skipped > 0
          ? `${res.frames.length} photo${res.frames.length === 1 ? '' : 's'} added, ${skipped} skipped (blurry, too dark or unreadable).`
          : `${res.frames.length} photo${res.frames.length === 1 ? '' : 's'} added.`,
      );
    } catch {
      if (mounted.current) setNote('Those photos could not be read. Try different ones.');
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  const live = status === 'running' || status === 'paused';
  const frames = [...existing, ...added];
  const copy = problem ? problemCopy(problem) : null;
  const fatal = problem?.code === 'unsupported' || problem?.code === 'insecure-context' || problem?.code === 'in-app-browser';

  return (
    <section aria-labelledby="cam" className="stack">
      <div className="recorder__head">
        <h2 id="cam">{room}</h2>
        <p className="recorder__counter" role="status" aria-live="polite">
          <strong className="num">{kept}</strong> {kept === 1 ? 'frame' : 'frames'} kept here
          <span className="muted"> · {totalKept + added.length} of {maxFrames} in total</span>
        </p>
      </div>

      <div className={`camera-view${live ? ' camera-view--live' : ''}`}>
        <video ref={videoRef} className="camera-view__video" muted playsInline aria-label={`Live camera preview for ${room}`} />
        {!live && (
          <div className="camera-view__idle">
            <Camera size={32} strokeWidth={1.5} aria-hidden="true" />
            <p>{status === 'starting' ? 'Opening the camera…' : 'Point the rear camera at the room, then press Start.'}</p>
          </div>
        )}
        {status === 'running' && <span className="camera-view__rec" aria-hidden="true">Capturing</span>}
        {status === 'running' && hint && <span className="camera-view__hint">{hint}</span>}
        {status === 'paused' && <span className="camera-view__hint">Paused</span>}
      </div>

      {copy && (
        <div className="state state--error recorder__problem" role="alert">
          <TriangleAlert size={24} strokeWidth={1.75} aria-hidden="true" />
          <h3>{copy.title}</h3>
          <p>{copy.body}</p>
        </div>
      )}
      {full && <p className="notice" role="status">This inspection has reached {maxFrames} frames. Remove some in the review step to add more.</p>}
      {note && <p className="notice" role="status">{note}</p>}

      <div className="btn-row">
        {!live ? (
          <button type="button" className="btn" onClick={start} disabled={status === 'starting' || busy || full || fatal}>
            <Play size={16} strokeWidth={1.75} aria-hidden="true" /> {problem && problem.code !== 'stream-ended' ? 'Try again' : 'Start'}
          </button>
        ) : (
          <button type="button" className="btn btn--secondary" onClick={togglePause}>
            {status === 'running' ? <Pause size={16} strokeWidth={1.75} aria-hidden="true" /> : <Play size={16} strokeWidth={1.75} aria-hidden="true" />}
            {status === 'running' ? 'Pause' : 'Resume'}
          </button>
        )}
        <button type="button" className="btn btn--secondary" onClick={() => fileRef.current?.click()} disabled={busy || full}>
          <ImagePlus size={16} strokeWidth={1.75} aria-hidden="true" /> Use photos instead
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          capture="environment"
          multiple
          hidden
          aria-label="Choose photos"
          onChange={(e) => void onFiles(e.target.files)}
        />
        <button type="button" className="btn recorder__next" onClick={() => void finish(onDone)} disabled={busy}>
          Next room <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
        </button>
        <button type="button" className="btn btn--quiet" onClick={() => void finish(onChangeRoom)} disabled={busy}>
          Change room
        </button>
      </div>

      <FrameStrip room={room} frames={frames} />
    </section>
  );
}
