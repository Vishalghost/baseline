import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ChevronLeft, Columns2, Gavel, TriangleAlert } from 'lucide-react';
import { AsyncView } from '../../components/AsyncView';
import { EmptyState } from '../../components/EmptyState';
import { SceneImage } from '../../components/SceneImage';
import { api, type Finding, type Inspection, type Scene, type Tenancy } from '../../lib/api';
import { groupByRoom, listFrames } from '../../lib/frameStore';
import { formatDateTime, formatMoney } from '../../lib/format';
import { useRole } from '../../lib/role';
import { useAsync } from '../../lib/useAsync';
import { useObjectUrls } from '../inspection/useObjectUrls';
import { RevealSlider } from './RevealSlider';

type Item = { kind: 'real'; blob: Blob } | { kind: 'sample'; scene: Scene; damaged: boolean };

const SAMPLE_SCENES: Record<string, Scene[]> = {
  'Living room': ['wall', 'window'],
  Kitchen: ['counter', 'wall'],
  Bedroom: ['floor', 'window'],
  Bathroom: ['wall', 'floor'],
};
const VERDICT: Record<Finding['verdict'], { label: string; tone: string }> = {
  DAMAGE: { label: 'Damage', tone: 'badge--danger' },
  NORMAL_WEAR: { label: 'Wear', tone: 'badge--warn' },
  NOT_COMPARABLE: { label: 'Not comparable', tone: 'badge--neutral' },
};
const STATUS: Record<Finding['status'], string> = { PENDING: 'Pending', CONFIRMED: 'Confirmed', REJECTED: 'Rejected' };
const DEFAULT_SCENES: Scene[] = ['wall', 'floor'];

export function Compare() {
  const { id = '' } = useParams();
  const { actor } = useRole();
  const { state, retry } = useAsync(() => api.getTenancy(actor, id), `${id}:${actor.userId}`);
  return (
    <AsyncView state={state} retry={retry}>
      {(t) => <CompareBody tenancy={t} />}
    </AsyncView>
  );
}

interface Loaded {
  moveIn: Map<string, Blob[]>;
  moveOut: Map<string, Blob[]>;
  findings: Finding[];
}

async function loadAll(actor: Parameters<typeof api.listFindings>[0], t: Tenancy, mIn?: Inspection, mOut?: Inspection): Promise<Loaded> {
  const frames = async (i?: Inspection) => {
    // Mock inspection ids restart after a reload, so IndexedDB may hold another tenancy's frames under this id.
    if (!i?.capturedAt) return new Map<string, Blob[]>();
    try {
      return groupByRoom(await listFrames(i.id));
    } catch {
      return new Map<string, Blob[]>();
    }
  };
  const [moveIn, moveOut, findings] = await Promise.all([
    frames(mIn),
    frames(mOut),
    api.listFindings(actor, t.id).catch(() => [] as Finding[]),
  ]);
  return { moveIn, moveOut, findings };
}

function CompareBody({ tenancy: t }: { tenancy: Tenancy }) {
  const { actor } = useRole();
  const mIn = t.inspections.find((i) => i.kind === 'MOVE_IN');
  const mOut = t.inspections.find((i) => i.kind === 'MOVE_OUT');
  const [data, setData] = useState<Loaded | null>(null);
  const [room, setRoom] = useState<string | null>(null);
  const [pair, setPair] = useState(0);
  const [sideBySide, setSideBySide] = useState(false);

  useEffect(() => {
    let live = true;
    void loadAll(actor, t, mIn, mOut).then((d) => live && setData(d));
    return () => {
      live = false;
    };
  }, [actor, t, mIn, mOut]);

  const rooms = useMemo(() => {
    if (!data) return [];
    const out: string[] = [];
    const add = (r: string) => out.includes(r) || out.push(r);
    mIn?.rooms.forEach(add);
    mOut?.rooms.forEach(add);
    data.moveIn.forEach((_, r) => add(r));
    data.moveOut.forEach((_, r) => add(r));
    return out;
  }, [data, mIn, mOut]);

  const selected = room && rooms.includes(room) ? room : (rooms[0] ?? null);

  const items = useMemo(() => {
    if (!data || !selected) return { before: [] as Item[], after: [] as Item[], mixed: null as 'in' | 'out' | null };
    const side = (insp: Inspection | undefined, real: Map<string, Blob[]>, kind: 'in' | 'out'): Item[] => {
      const blobs = real.get(selected);
      if (blobs?.length) return blobs.map((blob) => ({ kind: 'real', blob }));
      // Seeded inspections have no stored frames: show illustrated samples for the rooms they list.
      if (real.size === 0 && insp?.capturedAt && insp.rooms.includes(selected)) {
        const scenes = SAMPLE_SCENES[selected] ?? DEFAULT_SCENES;
        return scenes.map((scene) => ({
          kind: 'sample',
          scene,
          damaged: kind === 'out' && data.findings.some((f) => f.room === selected && f.scene === scene && f.verdict === 'DAMAGE'),
        }));
      }
      return [];
    };
    let before = side(mIn, data.moveIn, 'in');
    let after = side(mOut, data.moveOut, 'out');
    // Never put an illustration next to a real photo as if it were the other inspection's evidence.
    const real = (l: Item[]) => l.some((i) => i.kind === 'real');
    const sample = (l: Item[]) => l.some((i) => i.kind === 'sample');
    let mixed: 'in' | 'out' | null = null;
    if (real(after) && sample(before)) {
      before = [];
      mixed = 'in';
    } else if (real(before) && sample(after)) {
      after = [];
      mixed = 'out';
    }
    return { before, after, mixed };
  }, [data, selected, mIn, mOut]);

  const beforeBlobs = useMemo(() => items.before.flatMap((i) => (i.kind === 'real' ? [i.blob] : [])), [items]);
  const afterBlobs = useMemo(() => items.after.flatMap((i) => (i.kind === 'real' ? [i.blob] : [])), [items]);
  const beforeUrls = useObjectUrls(beforeBlobs);
  const afterUrls = useObjectUrls(afterBlobs);

  const roomFindings = data?.findings.filter((f) => f.room === selected) ?? [];
  const realFrameCount = beforeBlobs.length + afterBlobs.length;
  const jumpTo = (f: Finding) => {
    setRoom(f.room);
    const scenes = SAMPLE_SCENES[f.room] ?? DEFAULT_SCENES;
    setPair(Math.max(0, scenes.indexOf(f.scene)));
  };

  const pairs = Math.max(items.before.length, items.after.length);
  const idx = Math.min(pair, Math.max(0, pairs - 1));
  const noBaseline = items.before.length === 0;
  const noMoveOut = items.after.length === 0;

  const urlFor = (list: Item[], urls: string[], i: number) => {
    const at = Math.min(i, list.length - 1);
    const item = list[at];
    if (!item) return undefined;
    return item.kind === 'sample' ? item : { ...item, url: urls[at] ?? '' };
  };

  const mini = (list: Item[], urls: string[], i: number, which: 'moveIn' | 'moveOut') => {
    const at = Math.min(i, list.length - 1);
    const item = list[at];
    if (!item) return <span className="pair-thumb__blank" />;
    if (item.kind === 'sample') return <SceneImage scene={item.scene} kind={which} damaged={item.damaged} alt="" />;
    return urls[at] ? <img src={urls[at]} alt="" className="pair-thumb__img" /> : <span className="pair-thumb__blank" />;
  };

  const render = (list: Item[], urls: string[], i: number, which: 'moveIn' | 'moveOut') => {
    const it = urlFor(list, urls, i);
    const label = `${selected ?? 'Room'}, ${which === 'moveIn' ? 'move-in' : 'move-out'} frame ${Math.min(i, list.length - 1) + 1}`;
    if (!it) return <div className="reveal__empty">{which === 'moveIn' ? 'No baseline' : 'Not recorded'}</div>;
    if (it.kind === 'sample') return <SceneImage scene={it.scene} kind={which} damaged={it.damaged} sample alt={label} />;
    return (
      <div className="scene">
        {it.url ? <img className="evidence__img" src={it.url} alt={label} /> : <span className="evidence__img" role="img" aria-label={label} />}
      </div>
    );
  };

  if (!mIn && !mOut) {
    return (
      <div className="stack">
        <Head id={t.id} />
        <EmptyState title="Nothing to compare yet" description="Record a move-in and a move-out walkthrough first." />
      </div>
    );
  }

  return (
    <div className="stack">
      <Head id={t.id} />
      {!data ? (
        <div className="skeleton skeleton--card" role="status" aria-label="Loading frames" />
      ) : rooms.length === 0 ? (
        <EmptyState title="No frames recorded yet" description="Record a walkthrough to compare it with the other inspection." />
      ) : (
        <>
          <section aria-labelledby="rooms" className="stack stack--tight">
            <h2 id="rooms" className="sr-only">Rooms</h2>
            <ul className="chips">
              {rooms.map((r) => (
                <li key={r}>
                  <button
                    type="button"
                    className={`chip${r === selected ? ' chip--active' : ''}`}
                    aria-current={r === selected ? 'true' : undefined}
                    onClick={() => {
                      setRoom(r);
                      setPair(0);
                    }}
                  >
                    {r}
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <div className="compare__grid">
          <section aria-labelledby="viewer" className="card stack">
            <div className="compare__bar">
              <h2 id="viewer" className="card__title">{selected}</h2>
              <button type="button" className="btn btn--secondary" aria-pressed={sideBySide} onClick={() => setSideBySide((v) => !v)} disabled={noBaseline && noMoveOut}>
                <Columns2 size={16} strokeWidth={1.75} aria-hidden="true" /> Side by side
              </button>
            </div>

            {items.mixed ? (
              <>
                <div className="notice notice--warn compare__empty" role="status">
                  <TriangleAlert size={18} strokeWidth={1.75} aria-hidden="true" />
                  <p>
                    No real {items.mixed === 'in' ? 'move-in' : 'move-out'} photos for this room: nothing can be charged from this pair
                  </p>
                </div>
                <div className="evidence__pair">
                  {(items.mixed === 'in' ? items.after : items.before).map((_, i) => (
                    <figure key={i} className="evidence__frame">
                      {render(items.mixed === 'in' ? items.after : items.before, items.mixed === 'in' ? afterUrls : beforeUrls, i, items.mixed === 'in' ? 'moveOut' : 'moveIn')}
                      <figcaption>
                        <span className="evidence__label">{items.mixed === 'in' ? 'Move-out' : 'Move-in'}</span>
                      </figcaption>
                    </figure>
                  ))}
                </div>
              </>
            ) : noBaseline ? (
              <div className="notice notice--warn compare__empty" role="status">
                <TriangleAlert size={18} strokeWidth={1.75} aria-hidden="true" />
                <p>No baseline: nothing can be charged here</p>
              </div>
            ) : noMoveOut ? (
              <p className="notice" role="status">Move-out has not been recorded for this room yet.</p>
            ) : sideBySide ? (
              <div className="evidence__pair">
                <figure className="evidence__frame">
                  {render(items.before, beforeUrls, idx, 'moveIn')}
                  <figcaption>
                    <span className="evidence__label">Move-in</span>
                    {mIn?.capturedAt && <time dateTime={mIn.capturedAt}>{formatDateTime(mIn.capturedAt, t.country)}</time>}
                  </figcaption>
                </figure>
                <figure className="evidence__frame">
                  {render(items.after, afterUrls, idx, 'moveOut')}
                  <figcaption>
                    <span className="evidence__label evidence__label--out">Move-out</span>
                    {mOut?.capturedAt && <time dateTime={mOut.capturedAt}>{formatDateTime(mOut.capturedAt, t.country)}</time>}
                  </figcaption>
                </figure>
              </div>
            ) : (
              <RevealSlider
                key={`${selected}:${idx}`}
                before={render(items.before, beforeUrls, idx, 'moveIn')}
                after={render(items.after, afterUrls, idx, 'moveOut')}
              />
            )}

            {pairs > 1 && !noBaseline && !noMoveOut && (
              <ul className="thumbs thumbs--pairs" aria-label="Frame pairs">
                {Array.from({ length: pairs }, (_, i) => (
                  <li key={i}>
                    <button
                      type="button"
                      className={`pair-thumb${i === idx ? ' pair-thumb--active' : ''}`}
                      aria-label={`Compare pair ${i + 1} of ${pairs}`}
                      aria-current={i === idx ? 'true' : undefined}
                      onClick={() => setPair(i)}
                    >
                      <span className="pair-thumb__half" aria-hidden="true">{mini(items.before, beforeUrls, i, 'moveIn')}</span>
                      <span className="pair-thumb__half" aria-hidden="true">{mini(items.after, afterUrls, i, 'moveOut')}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <aside aria-labelledby="ai" className="card stack compare__ai">
            <h2 id="ai" className="card__title">AI assessment</h2>
            {data.findings.length > 0 ? (
              <ul className="findings">
                {data.findings.map((f) => (
                  <li key={f.id} className={`finding${f.room === selected ? ' finding--here' : ''}`}>
                    <button type="button" className="finding__jump" onClick={() => jumpTo(f)} aria-label={`Show ${f.room}: ${f.feature} in the slider`}>
                      {f.room}: {f.feature}
                    </button>
                    <p className="finding__row">
                      <span className={`badge ${VERDICT[f.verdict].tone}`}>{VERDICT[f.verdict].label}</span>
                      <span className="badge badge--neutral">{STATUS[f.status]}</span>
                      <span className="muted num">{Math.round(f.confidence * 100)}% confident</span>
                    </p>
                    <p className="finding__reason">{f.reason}</p>
                    <p className="finding__quote">
                      <span className="muted">Suggested quote</span>{' '}
                      <strong className="num">{f.priceItemId ? formatMoney(f.amountCents, t.currency) : 'No price item chosen'}</strong>
                    </p>
                  </li>
                ))}
              </ul>
            ) : null}
            {roomFindings.length === 0 && realFrameCount > 0 && (
              <p className="notice" role="status">
                Analysis runs after the backend is connected. {realFrameCount} {realFrameCount === 1 ? 'frame' : 'frames'} recorded for this room are waiting.
              </p>
            )}
            {data.findings.length === 0 && realFrameCount === 0 && <p className="muted">No findings for this tenancy yet.</p>}
          </aside>
          </div>

          <div className="btn-row">
            <Link className="btn" to={`/tenancies/${t.id}/review`}>
              <Gavel size={16} strokeWidth={1.75} aria-hidden="true" /> Review and charge
            </Link>
          </div>
        </>
      )}
    </div>
  );
}

function Head({ id }: { id: string }) {
  return (
    <div className="page-head">
      <div>
        <p className="eyebrow">Move-in vs move-out</p>
        <h1>Before and after</h1>
      </div>
      <Link className="back-link" to={`/tenancies/${id}`}><ChevronLeft size={16} strokeWidth={1.75} aria-hidden="true" /> Back to tenancy</Link>
    </div>
  );
}
