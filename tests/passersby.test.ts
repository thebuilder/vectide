import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { Passersby } from '../src/game/passersby';
import { TRACKS } from '../src/game/tracks';
import { seededRandom } from '../src/game/math';

beforeAll(() => {
  const context = new Proxy({}, { get: () => () => ({ addColorStop: () => {} }), set: () => true });
  vi.stubGlobal('document', {
    createElement: () => ({ width: 0, height: 0, getContext: () => context }),
  });
});
afterAll(() => vi.unstubAllGlobals());

const stage = { x: -320, z: -250 };

it('sends dolphins and riders by in turn, beyond the waiting rider, with quiet in between', () => {
  const track = TRACKS[0],
    life = new Passersby(seededRandom(3)),
    acts: string[] = [];
  let quiet = 0,
    time = 0,
    last: string | undefined;
  for (let i = 0; i < 60 * 100; i++, time += 1 / 60) {
    life.update(1 / 60, time, stage, 1.7, track, track, ['dolphins', 'riders']);
    if (life.passing && life.passing !== last) acts.push(life.passing);
    if (!life.passing) quiet++;
    last = life.passing;
    for (const { x, y, z } of life.passing ? [life.attention].filter((a) => !!a) : []) {
      expect(Number.isFinite(y)).toBe(true);
      const beyond = (x - stage.x) * Math.sin(1.7) + (z - stage.z) * Math.cos(1.7);
      expect(beyond).toBeGreaterThan(11);
      expect(beyond).toBeLessThan(60);
    }
  }
  expect(acts.length).toBeGreaterThanOrEqual(4);
  acts.slice(1).forEach((act, i) => expect(act).not.toBe(acts[i]));
  expect(quiet / 6000).toBeGreaterThan(0.35);
});

it('carries nothing into a race', () => {
  const track = TRACKS[1],
    life = new Passersby(seededRandom(8));
  life.send('riders', stage, 0, track, 0);
  life.update(1 / 60, 0, stage, 0, track, track);
  expect(life.racers).toHaveLength(2);
  life.clear();
  expect(life.racers).toHaveLength(0);
  expect(life.attention).toBeUndefined();
  expect(life.group.children.every((child) => !child.visible)).toBe(true);
});
