/** Pure, stateful keyframe selection policy. No DOM. Spec section 8.2. */
import { frameDiff, median } from './scoring';
import type { CaptureSummary, Decision, GrayImage } from './types';

export interface SelectorConfig {
  /** Sharp enough if sharpness > ratio * rolling median. */
  sharpRatio: number;
  /** Absolute Laplacian-variance floor (160x90 analysis); rejects lens-covered frames. */
  sharpFloor: number;
  /** Number of recent samples in the rolling median. */
  medianWindow: number;
  /** Mean abs diff (0 to 255, 32x18 thumb) vs last kept frame that counts as a new scene. */
  diffThreshold: number;
  minLuma: number;
  maxLuma: number;
  /** Minimum ms between keeps (except room-change). */
  minIntervalMs: number;
  /** Force a keep when this long has passed since the last keep ("stale" timeout). */
  staleMs: number;
  /** Hard cap on kept frames. */
  maxFrames: number;
  /** Budget enforcement never drops a room below this. */
  minPerRoom: number;
  /** Summary warns when total is below this. */
  warnTotalBelow: number;
}

export const DEFAULT_SELECTOR_CONFIG: Readonly<SelectorConfig> = Object.freeze({
  sharpRatio: 0.7,
  sharpFloor: 4,
  medianWindow: 12,
  diffThreshold: 12,
  minLuma: 25,
  maxLuma: 235,
  minIntervalMs: 700,
  staleMs: 6000,
  maxFrames: 60,
  minPerRoom: 3,
  warnTotalBelow: 20,
});

export interface FrameSample {
  /** Monotonic time in ms. */
  t: number;
  sharpness: number;
  luma: number;
  thumb: GrayImage;
}

export interface KeptRef {
  t: number;
  thumb: GrayImage;
}

export interface PolicyState {
  /** Sharpness values of recent valid samples (oldest first). */
  history: readonly number[];
  lastKept: KeptRef | null;
  /** True right after a room change: keep the next sharp, well-exposed frame. */
  forceNext: boolean;
}

/** Pure keep/reject decision for one sample. */
export function shouldKeep(
  state: PolicyState,
  s: FrameSample,
  cfg: SelectorConfig = DEFAULT_SELECTOR_CONFIG,
): Decision {
  const med = median(state.history.slice(-cfg.medianWindow));
  const sharpRatio = state.history.length > 0 && med > 0 ? s.sharpness / med : Infinity;
  const last = state.lastKept;
  let novelty = 255;
  if (last && last.thumb.width === s.thumb.width && last.thumb.height === s.thumb.height) {
    novelty = frameDiff(last.thumb, s.thumb);
  }
  const reject = (reason: Decision['reason']): Decision => ({ keep: false, reason, novelty, sharpRatio });
  const keep = (reason: Decision['reason']): Decision => ({ keep: true, reason, novelty, sharpRatio });

  if (s.luma < cfg.minLuma || s.luma > cfg.maxLuma) return reject('exposure');
  if (s.sharpness < cfg.sharpFloor) return reject('lens-blocked');
  const sharp = sharpRatio > cfg.sharpRatio;
  if (!sharp) return reject('blurry');
  if (!last) return keep('first');
  if (state.forceNext) return keep('room-change');
  const since = s.t - last.t;
  if (since >= cfg.staleMs) return keep('stale');
  if (since < cfg.minIntervalMs) return reject('too-soon');
  if (novelty <= cfg.diffThreshold) return reject('no-change');
  return keep('scene-change');
}

export interface BudgetEntry {
  id: string;
  room: string;
  score: number;
}

/**
 * Returns ids to drop so that at most `max` remain. Drops the lowest-scoring frame in the
 * most-represented room first, never taking a room below `minPerRoom` while another room
 * can give. If every room is at its minimum the cap still wins (lowest score overall).
 */
export function enforceBudget(
  entries: readonly BudgetEntry[],
  max: number,
  minPerRoom: number,
): string[] {
  const remaining = [...entries];
  const dropped: string[] = [];
  while (remaining.length > max && remaining.length > 0) {
    const counts = new Map<string, number>();
    for (const e of remaining) counts.set(e.room, (counts.get(e.room) ?? 0) + 1);
    let room: string | null = null;
    let best = -1;
    for (const [r, c] of counts) {
      if (c > minPerRoom && c > best) {
        best = c;
        room = r;
      }
    }
    let victim: BudgetEntry | undefined;
    let victimIdx = -1;
    for (let i = 0; i < remaining.length; i++) {
      const e = remaining[i];
      if (!e || (room !== null && e.room !== room)) continue;
      if (!victim || e.score < victim.score) {
        victim = e;
        victimIdx = i;
      }
    }
    if (!victim) break; // unreachable: remaining is non-empty
    dropped.push(victim.id);
    remaining.splice(victimIdx, 1);
  }
  return dropped;
}

export interface SelectResult extends Decision {
  /** Id assigned to the kept frame (only when keep is true). */
  id?: string;
  /** Score of the kept frame (higher is better). */
  score?: number;
  /** Previously kept ids evicted by the budget as a result of this keep. */
  dropped: string[];
}

interface KeptEntry extends BudgetEntry {
  t: number;
}

/** Stateful wrapper around shouldKeep + enforceBudget. */
let sessionCounter = 0;
/** Unique per selector instance, so ids never collide across sessions (or reloads). */
function sessionPrefix(): string {
  const uuid = globalThis.crypto?.randomUUID?.();
  const rand = uuid ? uuid.slice(0, 8) : Math.random().toString(36).slice(2, 10);
  return `${rand}${(sessionCounter++).toString(36)}`;
}

export class FrameSelector {
  readonly config: SelectorConfig;
  private history: number[] = [];
  private lastKept: KeptRef | null = null;
  private forceNext = false;
  private room: string;
  private readonly visited: string[] = [];
  private kept: KeptEntry[] = [];
  private nextId = 0;
  private readonly prefix = sessionPrefix();

  constructor(room: string, config: Partial<SelectorConfig> = {}) {
    this.config = { ...DEFAULT_SELECTOR_CONFIG, ...config };
    this.room = room;
    this.visited.push(room);
  }

  get currentRoom(): string {
    return this.room;
  }

  /** Change the room. The next sharp, well-exposed frame is kept regardless of novelty. */
  setRoom(room: string): void {
    if (room === this.room) return;
    this.room = room;
    if (!this.visited.includes(room)) this.visited.push(room);
    this.forceNext = true;
  }

  /** Forget a kept id (e.g. its encode failed) so counts and the summary only reflect emitted frames. */
  forget(id: string): void {
    this.kept = this.kept.filter((k) => k.id !== id);
  }

  /**
   * `picked: true` is for user-chosen files: sharpness and novelty gating are skipped and only
   * exposure can reject. Picked samples do not feed the rolling sharpness median.
   */
  consider(s: FrameSample, opts: { picked?: boolean } = {}): SelectResult {
    const picked = opts.picked === true;
    let d: Decision;
    if (picked) {
      const last = this.lastKept;
      const novelty =
        last && last.thumb.width === s.thumb.width && last.thumb.height === s.thumb.height
          ? frameDiff(last.thumb, s.thumb)
          : 255;
      d =
        s.luma < this.config.minLuma || s.luma > this.config.maxLuma
          ? { keep: false, reason: 'exposure', novelty, sharpRatio: Infinity }
          : { keep: true, reason: last ? 'scene-change' : 'first', novelty, sharpRatio: Infinity };
    } else {
      d = shouldKeep(
        { history: this.history, lastKept: this.lastKept, forceNext: this.forceNext },
        s,
        this.config,
      );
    }
    // Only valid-looking samples feed the median so a covered lens cannot drag it down.
    if (!picked && s.luma >= this.config.minLuma && s.luma <= this.config.maxLuma && s.sharpness >= this.config.sharpFloor) {
      this.history.push(s.sharpness);
      if (this.history.length > this.config.medianWindow) this.history.shift();
    }
    if (!d.keep) return { ...d, dropped: [] };

    const id = `f${this.prefix}-${this.nextId++}`;
    const ratio = Number.isFinite(d.sharpRatio) ? Math.min(d.sharpRatio, 3) : 1;
    const score = ratio + Math.min(d.novelty, 255) / this.config.diffThreshold / 4;
    this.kept.push({ id, room: this.room, score, t: s.t });
    this.lastKept = { t: s.t, thumb: s.thumb };
    this.forceNext = false;
    const dropped = enforceBudget(this.kept, this.config.maxFrames, this.config.minPerRoom);
    if (dropped.length) {
      const gone = new Set(dropped);
      this.kept = this.kept.filter((k) => !gone.has(k.id));
    }
    if (dropped.includes(id)) {
      // The budget evicted the frame we just accepted: it must not be reported as kept.
      return { ...d, keep: false, id, score, dropped };
    }
    return { ...d, id, score, dropped };
  }

  get count(): number {
    return this.kept.length;
  }

  keptIds(): string[] {
    return this.kept.map((k) => k.id);
  }

  summary(): CaptureSummary {
    const perRoom: Record<string, number> = {};
    for (const r of this.visited) perRoom[r] = 0;
    for (const k of this.kept) perRoom[k.room] = (perRoom[k.room] ?? 0) + 1;
    const warnings: string[] = [];
    for (const [room, n] of Object.entries(perRoom)) {
      if (n < this.config.minPerRoom) {
        warnings.push(`Room "${room}" has only ${n} frame(s); at least ${this.config.minPerRoom} recommended.`);
      }
    }
    const total = this.kept.length;
    if (total < this.config.warnTotalBelow) {
      warnings.push(`Only ${total} frame(s) captured; at least ${this.config.warnTotalBelow} recommended.`);
    }
    return { total, perRoom, warnings };
  }
}
