import { readFileSync } from 'node:fs';
import { afterAll, beforeEach, expect, it, vi } from 'vitest';
import { parseGhost, type Ghost } from '../src/game/ghost';
import { TRACKS } from '../src/game/tracks';
import { beaten, ghostTime, nextGhost, readMine, saveMine } from '../src/ghosts';
import { courseVersion } from '../src/records';

const store = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, value: string) => store.set(key, value),
});
beforeEach(() => store.clear());
afterAll(() => vi.unstubAllGlobals());

const lap = (seconds: number): Ghost => ({
  poses: Array.from({ length: 20 }, () => 0),
  splits: [1, seconds],
});
const set = { easy: lap(50), fast: lap(46), expert: lap(44) };

it.each(TRACKS)('has three clean laps to chase on $name, each faster than the last', (track) => {
  const file = JSON.parse(readFileSync(`public/ghosts/${track.id}.json`, 'utf8'));
  // Run `pnpm ghosts` after a change that starts new records.
  expect(file.course).toBe(courseVersion(track.id));
  const [easy, fast, expert] = ['easy', 'fast', 'expert'].map((name) =>
    parseGhost(JSON.stringify(file[name]))!,
  );
  for (const ghost of [easy, fast, expert])
    expect(ghost.splits).toHaveLength(track.gates.length + 1);
  expect(ghostTime(fast)).toBeGreaterThan(ghostTime(expert) * 1.02);
  expect(ghostTime(easy)).toBeGreaterThan(ghostTime(fast) * 1.03);
});
it('moves on to the next ghost once one is beaten, and to your own lap at the end', () => {
  expect(nextGhost(set)).toBe('easy');
  expect(nextGhost({ ...set, mine: lap(48) })).toBe('fast');
  expect(beaten({ ...set, mine: lap(48) }, 'easy')).toBe(true);
  expect(nextGhost({ ...set, mine: lap(43) })).toBe('mine');
  // Without the files there is only the rider's own lap.
  expect(nextGhost({})).toBe('mine');
});
it('keeps only the fastest lap of each course', () => {
  saveMine('palms', lap(48));
  saveMine('palms', lap(49));
  saveMine('storm', lap(60));
  expect(ghostTime(readMine('palms'))).toBe(48);
  saveMine('palms', lap(47));
  expect(ghostTime(readMine('palms'))).toBe(47);
  expect(readMine('harbor')).toBeUndefined();
});
