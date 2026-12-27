import { expect, it } from 'vitest';
import { aiUsesItem } from '../src/game/ai-items';
import { aiStunt } from '../src/game/ai-stunts';
import { createRacer } from '../src/game/physics';
import { TRACKS } from '../src/game/tracks';

const DT = 1 / 120;
function pair(item: number, ahead: number, across = 0) {
  const [r, other] = [createRacer(TRACKS[0], 1), createRacer(TRACKS[0], 2)];
  Object.assign(r, { x: 0, z: 0, yaw: 0, vx: 0, vz: 22, steer: 0, wet: 1, item });
  Object.assign(other, { x: across, z: ahead });
  return { r, racers: [r, other] };
}
/** Seconds until the first use, starting just after the fallback for racer 1. */
function firstUse({ r, racers }: ReturnType<typeof pair>, limit = 11) {
  const start = 10 - 1.9 + 2 * DT;
  for (let t = 0; t < limit; t += DT) if (aiUsesItem(r, racers, start + t, DT)) return t;
  return Infinity;
}
it.each([
  ['straight torpedo', 1, 30],
  ['seeker', 2, 60],
  ['mine', 3, -12],
  ['wake', 6, -15],
])('uses a %s soon after a target is in range', (_, item, ahead) => {
  expect(firstUse(pair(item, ahead))).toBeLessThan(0.6);
});
it.each([
  ['straight torpedo', 1, 30, 8],
  ['seeker', 2, -30, 0],
  ['mine', 3, 20, 0],
])('holds a %s without a target, then uses it anyway', (_, item, ahead, across) => {
  const wait = firstUse(pair(item, ahead, across));
  expect(wait).toBeGreaterThan(8);
  expect(wait).toBeLessThan(10.1);
});
it('saves a boost for a straight', () => {
  const race = pair(4, 30);
  race.r.steer = 0.8;
  expect(firstUse(race, 5)).toBe(Infinity);
  race.r.steer = 0;
  expect(firstUse(race)).toBeLessThan(0.6);
});
it('only flips off some ramps, with enough speed, and never on Easy', () => {
  const asked = (difficulty: 'easy' | 'normal' | 'expert', change = {}) =>
    [0, 1, 2, 3, 4, 5].filter((id) => {
      const r = Object.assign(createRacer(TRACKS[0], id), { onRamp: true, vz: 25 }, change);
      return aiStunt(r, difficulty, 0.45).trick === 1;
    }).length;
  expect(asked('easy')).toBe(0);
  expect(asked('normal')).toBe(2);
  expect(asked('expert')).toBe(3);
  expect(asked('expert', { vz: 12 })).toBe(0);
  expect(asked('expert', { onRamp: false })).toBe(0);
});
