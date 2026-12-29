import { expect, it } from 'vitest';
import { steerDolphin, type DolphinAgent } from '../src/game/dolphin-ai';
import { createRacer } from '../src/game/physics';
import { TRACKS } from '../src/game/tracks';

const swimmer = (x = 0): DolphinAgent => ({
  x,
  z: 16,
  vx: 0,
  vz: 20,
  yaw: 0,
  turnRate: 0,
  mode: 'escort',
  side: 5,
  lead: 16,
  targetId: null,
  interestUntil: 10,
  departAt: Infinity,
});
const rider = (id: number, x: number) =>
  Object.assign(createRacer(TRACKS[0], id), {
    x,
    z: 0,
    vx: 0,
    vz: 20,
  });

it('lets different dolphins choose nearby riders and change companions when one stops', () => {
  const a = swimmer(-20),
    b = swimmer(20),
    left = rider(0, -20),
    right = rider(1, 20);
  steerDolphin(a, [a, b], [left, right], () => true, 1, 0.1);
  steerDolphin(b, [a, b], [left, right], () => true, 1, 0.1);
  expect(a.targetId).toBe(left.id);
  expect(b.targetId).toBe(right.id);
  left.vz = 0;
  steerDolphin(a, [a, b], [left, right], () => true, 2, 0.1);
  expect(a.targetId).toBe(right.id);
  expect(a.departAt).toBe(Infinity);
});

it('steers toward the rider actual position instead of replaying the same path', () => {
  const a = swimmer(),
    b = swimmer();
  steerDolphin(a, [a], [rider(0, -15)], () => true, 1, 0.1);
  steerDolphin(b, [b], [rider(0, 15)], () => true, 1, 0.1);
  expect(a.vx).toBeLessThan(0);
  expect(b.vx).toBeGreaterThan(0);
});

it.each([
  ['in time without slowing down', -5, 15],
  ['even when it notices far too late', 16, 0],
])('swims around what lies in its way, %s', (_, start, slowest) => {
  const a = Object.assign(swimmer(), { z: start }),
    r = Object.assign(rider(0, 12), { z: start - 16 }),
    // An island ahead that leaves open water only on the rider's side.
    clear = (x: number, z: number, spare = 0) => z < 25 - spare || z > 40 + spare || x > 5 + spare;
  for (let frame = 0; frame < 420; frame++) {
    r.z += r.vz / 60;
    steerDolphin(a, [a], [r], clear, frame / 60, 1 / 60);
    a.x += a.vx / 60;
    a.z += a.vz / 60;
    expect(clear(a.x, a.z)).toBe(true);
    expect(Math.hypot(a.vx, a.vz)).toBeGreaterThan(slowest);
  }
  expect(a.z).toBeGreaterThan(80);
});

it('keeps some distance from nearby swimmers', () => {
  const a = swimmer(),
    neighbor = swimmer(-2);
  steerDolphin(a, [a, neighbor], [rider(0, 0)], () => true, 1, 0.1);
  const alone = swimmer();
  steerDolphin(alone, [alone], [rider(0, 0)], () => true, 1, 0.1);
  expect(a.vx).toBeGreaterThan(alone.vx);
});

it('keeps takeoff velocity fixed in the air and leaves when no rider remains nearby', () => {
  const a = swimmer();
  steerDolphin(a, [a], [rider(0, 15)], () => true, 1, 0);
  expect([a.vx, a.vz]).toEqual([0, 20]);
  steerDolphin(a, [a], [rider(0, 200)], () => true, 2, 0.1);
  expect(a.targetId).toBeNull();
  expect(a.departAt).toBe(2);
});
