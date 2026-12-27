import { expect, it } from 'vitest';
import { submerged } from '../src/game/dive';
import { Pickups } from '../src/game/pickups';
import { createRacer, stepRacer, type Racer } from '../src/game/physics';
import { TRACKS, type Track } from '../src/game/tracks';
import { waterHeight } from '../src/game/water';

const dt = 1 / 120;
const flat: Track = {
  ...TRACKS[0],
  wave: 0,
  waveZones: [],
  shore: undefined,
  land: [],
  obstacles: [],
  ramps: [],
};
function rider(speed = 26) {
  const r = createRacer(flat, 0);
  return Object.assign(r, { x: 0, z: 0, vx: 0, vz: speed, yaw: 0 });
}
/** Hold the given lean for each stretch of seconds, and note how low and high the craft went. */
function ride(plan: [seconds: number, lean: number, steer?: number][], r = rider()) {
  let low = r.y,
    high = r.y,
    air = 0,
    dives = 0,
    step = 0;
  for (const [seconds, lean, steer = 0] of plan)
    for (let i = 0; i < seconds * 120; i++) {
      const was = r.air.diving;
      stepRacer(r, { throttle: 1, brake: 0, steer, lean }, flat, step++ * dt, dt);
      if (r.air.diving && !was) dives++;
      low = Math.min(low, r.y);
      high = Math.max(high, r.y);
      if (r.wet === 0) air += dt;
    }
  return { r, low, high, air, dives };
}

it('goes right under while forward is held, and leaps out when it is let go', () => {
  const { r, low, high, air } = ride([
    [1.2, -1],
    [3, 0],
  ]);
  expect(low).toBeLessThan(-2);
  expect(high).toBeGreaterThan(1.8);
  expect(air).toBeGreaterThan(0.6);
  expect(r.recovery.crashes).toBe(0);
  expect(r.y).toBeGreaterThan(0);
});
it('jumps higher when the rider pulls back on the way up', () => {
  const plain = ride([
      [1.2, -1],
      [3, 0],
    ]),
    pulled = ride([
      [1.2, -1],
      [3, 1],
    ]);
  expect(pulled.high).toBeGreaterThan(plain.high + 0.6);
});
it('ignores a quick tap, a hard turn and a slow craft', () => {
  expect(
    ride([
      [0.1, -1],
      [1, 0],
    ]).dives,
  ).toBe(0);
  expect(ride([[1, -1, 1]]).dives).toBe(0);
  expect(ride([[0.4, -1]], rider(8)).dives).toBe(0);
});
it('comes up on its own and waits for a fresh push before going down again', () => {
  expect(ride([[6, -1]]).dives).toBe(1);
  expect(
    ride([
      [3.5, -1],
      [0.5, 0],
      [1, -1],
    ]).dives,
  ).toBe(2);
});
it('costs a little speed, so diving over and over is never the fast way round', () => {
  const lap = (every: number) =>
    ride(
      Array.from({ length: Math.round(16 / every) }, () => [
        [1, -1],
        [every - 1, 0],
      ]).flat() as [number, number][],
    ).r.z;
  const steady = ride([[16, 0]]).r.z;
  for (const every of [2, 4]) {
    expect(lap(every)).toBeLessThan(steady - 10);
    expect(lap(every)).toBeGreaterThan(steady * 0.7);
  }
});

const under = (r: Racer, items: Pickups) =>
  Object.assign(r, { y: waterHeight(r.x, r.z, dt, items.surface) - 2.2, wet: 1 });
it('passes beneath a mine that would have hit it on the surface', () => {
  for (const deep of [false, true]) {
    const items = new Pickups(TRACKS[0], true),
      r = createRacer(TRACKS[0], 1);
    Object.assign(r, { x: -100, z: -150, vz: 20 });
    if (deep) under(r, items);
    items.state.effects = [{ id: 1, kind: 3, owner: 0, x: r.x, z: r.z, yaw: 0, age: 1, hit: 0 }];
    items.step(dt, dt, [r]);
    // On the surface it goes off, which halves the speed and leaves a shockwave.
    expect(r.vz).toBe(deep ? 20 : 10);
    expect(items.state.effects[0].kind).toBe(deep ? 3 : 4);
  }
});
it('only counts as submerged while the craft is well below the waterline', () => {
  const r = rider();
  r.wet = 1;
  r.y = -0.5;
  expect(submerged(r, 0)).toBe(false);
  r.y = -1.5;
  expect(submerged(r, 0)).toBe(true);
  r.wet = 0;
  expect(submerged(r, 0)).toBe(false);
});
