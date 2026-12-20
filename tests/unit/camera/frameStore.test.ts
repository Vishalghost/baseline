import { beforeEach, describe, expect, it } from 'vitest';
import { clear, groupByRoom, listFrames, saveFrame, saveRoom } from '../../../src/lib/frameStore';

const blob = (s: string) => new Blob([s], { type: 'image/jpeg' });

beforeEach(async () => {
  await clear('i-a');
  await clear('i-b');
});

describe('frameStore (in-memory fallback)', () => {
  it('lists saved frames by room in walkthrough order, then index', async () => {
    await saveFrame('i-a', 'Kitchen', 1, blob('k1'));
    await saveFrame('i-a', 'Kitchen', 0, blob('k0'));
    await saveFrame('i-a', 'Bedroom', 0, blob('b0'));
    const list = await listFrames('i-a');
    expect(list.map((f) => f.room)).toEqual(['Kitchen', 'Kitchen', 'Bedroom']);
    expect(await list[0]!.blob.text()).toBe('k0');
    expect(await list[1]!.blob.text()).toBe('k1');
  });

  it('keeps inspections apart and clears only the one asked for', async () => {
    await saveFrame('i-a', 'Kitchen', 0, blob('a'));
    await saveFrame('i-b', 'Kitchen', 0, blob('b'));
    await clear('i-a');
    expect(await listFrames('i-a')).toEqual([]);
    expect(await listFrames('i-b')).toHaveLength(1);
  });

  it('saveRoom replaces the room and groups by room', async () => {
    await saveRoom('i-a', 'Kitchen', [blob('1'), blob('2'), blob('3')]);
    await saveRoom('i-a', 'Kitchen', [blob('x')]);
    const list = await listFrames('i-a');
    expect(list).toHaveLength(1);
    expect([...groupByRoom(list).keys()]).toEqual(['Kitchen']);
  });
});
