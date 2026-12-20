import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SELECTOR_CONFIG as C, FrameSelector, enforceBudget, shouldKeep, type FrameSample, type PolicyState,
} from '../../../src/capture/selector';
import { flat, noise } from './helpers';

const thumbA = noise(32, 18, 1);
const thumbB = noise(32, 18, 2); // very different from A
const sample = (t: number, over: Partial<FrameSample> = {}): FrameSample => ({
  t, sharpness: 100, luma: 120, thumb: thumbA, ...over,
});
const empty: PolicyState = { history: [], lastKept: null, forceNext: false };

describe('shouldKeep', () => {
  it('keeps the first good frame', () => {
    const d = shouldKeep(empty, sample(0));
    expect(d).toMatchObject({ keep: true, reason: 'first' });
  });
  it('rejects exposure extremes (boundaries inclusive)', () => {
    expect(shouldKeep(empty, sample(0, { luma: 24.9 })).reason).toBe('exposure');
    expect(shouldKeep(empty, sample(0, { luma: 235.1 })).reason).toBe('exposure');
    expect(shouldKeep(empty, sample(0, { luma: 25 })).keep).toBe(true);
    expect(shouldKeep(empty, sample(0, { luma: 235 })).keep).toBe(true);
  });
  it('rejects lens-blocked frames below the floor', () => {
    expect(shouldKeep(empty, sample(0, { sharpness: C.sharpFloor - 0.1 })).reason).toBe('lens-blocked');
  });
  it('rejects frames below 0.7x the rolling median', () => {
    const st: PolicyState = { history: Array(12).fill(100), lastKept: { t: 0, thumb: thumbA }, forceNext: false };
    expect(shouldKeep(st, sample(2000, { sharpness: 69, thumb: thumbB })).reason).toBe('blurry');
    expect(shouldKeep(st, sample(2000, { sharpness: 71, thumb: thumbB })).keep).toBe(true);
  });
  const last: PolicyState = { history: [100], lastKept: { t: 1000, thumb: thumbA }, forceNext: false };
  it('rejects identical frames (no change)', () => {
    expect(shouldKeep(last, sample(3000)).reason).toBe('no-change');
  });
  it('keeps on scene change after the minimum interval, not before', () => {
    expect(shouldKeep(last, sample(1000 + C.minIntervalMs - 1, { thumb: thumbB })).reason).toBe('too-soon');
    expect(shouldKeep(last, sample(1000 + C.minIntervalMs, { thumb: thumbB }))).toMatchObject({ keep: true, reason: 'scene-change' });
  });
  it('threshold is exclusive: diff equal to threshold is not a change', () => {
    const flatA = flat(32, 18, 100);
    const st: PolicyState = { history: [100], lastKept: { t: 0, thumb: flatA }, forceNext: false };
    expect(shouldKeep(st, sample(2000, { thumb: flat(32, 18, 112) })).reason).toBe('no-change');
    expect(shouldKeep(st, sample(2000, { thumb: flat(32, 18, 113) })).keep).toBe(true);
  });
  it('forces a keep after the stale timeout even with no change', () => {
    expect(shouldKeep(last, sample(1000 + C.staleMs - 1)).keep).toBe(false);
    expect(shouldKeep(last, sample(1000 + C.staleMs))).toMatchObject({ keep: true, reason: 'stale' });
  });
  it('stale keep still needs a sharp, exposed frame', () => {
    const st: PolicyState = { history: Array(12).fill(100), lastKept: { t: 0, thumb: thumbA }, forceNext: false };
    expect(shouldKeep(st, sample(9000, { sharpness: 10 })).keep).toBe(false);
    expect(shouldKeep(st, sample(9000, { luma: 5 })).keep).toBe(false);
  });
  it('room change forces a keep ignoring interval and novelty', () => {
    const st: PolicyState = { ...last, forceNext: true };
    expect(shouldKeep(st, sample(1001))).toMatchObject({ keep: true, reason: 'room-change' });
  });
  it('treats a thumbnail size change (rotation) as novel', () => {
    const d = shouldKeep(last, sample(3000, { thumb: noise(18, 32) }));
    expect(d.keep).toBe(true);
    expect(d.novelty).toBe(255);
  });
});

describe('enforceBudget', () => {
  const mk = (room: string, n: number, base = 0) =>
    Array.from({ length: n }, (_, i) => ({ id: `${room}${i}`, room, score: base + i }));
  it('does nothing under the cap', () => {
    expect(enforceBudget(mk('a', 3), 5, 3)).toEqual([]);
  });
  it('drops the lowest score in the most represented room', () => {
    const e = [...mk('a', 5, 10), ...mk('b', 2, 0)];
    expect(enforceBudget(e, 6, 3)).toEqual(['a0']);
  });
  it('never takes a room below the minimum while another can give', () => {
    const e = [...mk('a', 4), ...mk('b', 3)];
    const dropped = enforceBudget(e, 6, 3);
    expect(dropped).toEqual(['a0']);
    expect(dropped.every((id) => id.startsWith('a'))).toBe(true);
  });
  it('falls back to the global cap when all rooms are at the minimum', () => {
    const e = [...mk('a', 3, 5), ...mk('b', 3, 0)];
    expect(enforceBudget(e, 5, 3)).toEqual(['b0']);
  });
  it('handles max 0 and empty input', () => {
    expect(enforceBudget([], 0, 3)).toEqual([]);
    expect(enforceBudget(mk('a', 2), 0, 3).length).toBe(2);
  });
});

describe('FrameSelector', () => {
  const frames = (i: number) => noise(32, 18, i + 10);
  it('exposes defaults as one config object and merges overrides', () => {
    expect(new FrameSelector('r').config).toEqual(C);
    expect(new FrameSelector('r', { maxFrames: 5 }).config.maxFrames).toBe(5);
  });
  it('keeps varied frames and ignores repeated ones', () => {
    const s = new FrameSelector('kitchen');
    expect(s.consider(sample(0, { thumb: frames(0) })).keep).toBe(true);
    expect(s.consider(sample(250, { thumb: frames(0) })).keep).toBe(false);
    expect(s.consider(sample(1000, { thumb: frames(1) })).keep).toBe(true);
    expect(s.count).toBe(2);
  });
  it('identical frames are only kept via the stale timeout', () => {
    const s = new FrameSelector('r');
    const kept: number[] = [];
    for (let t = 0; t <= 20000; t += 250) if (s.consider(sample(t)).keep) kept.push(t);
    expect(kept).toEqual([0, 6000, 12000, 18000]);
  });
  it('forces a keep on room change and tags the room', () => {
    const s = new FrameSelector('a');
    s.consider(sample(0));
    s.setRoom('b');
    const r = s.consider(sample(100));
    expect(r).toMatchObject({ keep: true, reason: 'room-change' });
    expect(s.summary().perRoom).toEqual({ a: 1, b: 1 });
  });
  it('setRoom to the same room does not force', () => {
    const s = new FrameSelector('a');
    s.consider(sample(0));
    s.setRoom('a');
    expect(s.consider(sample(100)).keep).toBe(false);
  });
  it('reaching max frames evicts the lowest-scoring and reports it', () => {
    const s = new FrameSelector('a', { maxFrames: 3, minPerRoom: 1 });
    const ids: string[] = [];
    let droppedAll: string[] = [];
    for (let i = 0; i < 6; i++) {
      // Sharpness 100 each; novelty differs only through thumbs, scores are ordered by sharpRatio.
      const r = s.consider(sample(i * 1000, { thumb: frames(i), sharpness: 100 + i }));
      // A frame the budget evicts immediately is reported as keep:false (and listed in dropped).
      expect(r.keep || r.dropped.includes(r.id!)).toBe(true);
      ids.push(r.id!);
      droppedAll = droppedAll.concat(r.dropped);
      expect(s.count).toBeLessThanOrEqual(3);
    }
    expect(s.count).toBe(3);
    expect(droppedAll.length).toBe(3);
    expect(new Set(droppedAll).size).toBe(3);
    expect(s.keptIds().sort()).toEqual(ids.filter((i) => !droppedAll.includes(i)).sort());
  });
  it('budget protects small rooms', () => {
    const s = new FrameSelector('big', { maxFrames: 6, minPerRoom: 2 });
    let t = 0;
    for (let i = 0; i < 3; i++) s.consider(sample((t += 1000), { thumb: frames(i) }));
    s.setRoom('small');
    for (let i = 0; i < 2; i++) s.consider(sample((t += 1000), { thumb: frames(10 + i) }));
    for (let i = 0; i < 20; i++) { s.setRoom(i % 2 ? 'big' : 'big2'); s.consider(sample((t += 1000), { thumb: frames(20 + i) })); }
    expect(s.count).toBe(6);
    expect(s.summary().perRoom['small']).toBeGreaterThanOrEqual(2);
  });
  it('real default cap of 60 holds over a long session', () => {
    const s = new FrameSelector('a');
    for (let i = 0; i < 200; i++) s.consider(sample(i * 1000, { thumb: frames(i) }));
    expect(s.count).toBe(60);
  });
  it('a covered lens does not poison the rolling median', () => {
    const s = new FrameSelector('a');
    s.consider(sample(0, { sharpness: 100 }));
    for (let i = 1; i < 30; i++) s.consider(sample(i * 100, { sharpness: 0.5, luma: 3 }));
    // median still 100: a sharpness of 50 is blurry, not "sharp vs a median of 0.5"
    expect(s.consider(sample(5000, { sharpness: 50, thumb: frames(5) })).reason).toBe('blurry');
  });
  it('summary warns on small rooms and low totals', () => {
    const s = new FrameSelector('a');
    s.consider(sample(0));
    s.setRoom('b');
    const w = s.summary().warnings.join('\n');
    expect(w).toContain('Room "a" has only 1');
    expect(w).toContain('Room "b" has only 0');
    expect(w).toContain('Only 1 frame');
  });
  it('summary has no warnings when healthy', () => {
    const s = new FrameSelector('a');
    for (let i = 0; i < 25; i++) s.consider(sample(i * 1000, { thumb: frames(i) }));
    expect(s.summary().warnings).toEqual([]);
  });
});

describe('FrameSelector review fixes', () => {
  it('picked samples skip sharpness and novelty gating but still reject bad exposure', () => {
    const s = new FrameSelector('a');
    expect(s.consider(sample(0), { picked: true }).keep).toBe(true);
    expect(s.consider(sample(1, { sharpness: 0 }), { picked: true }).keep).toBe(true);
    expect(s.consider(sample(2, { luma: 2 }), { picked: true })).toMatchObject({ keep: false, reason: 'exposure' });
  });
  it('forget() removes an id from counts', () => {
    const s = new FrameSelector('a');
    const r = s.consider(sample(0));
    s.forget(r.id!);
    expect(s.count).toBe(0);
  });
});
