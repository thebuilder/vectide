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
/** At the top of a jump, this many meters above the water. */
function falling(height: number, speed = 24) {
  const r = Object.assign(rider(speed), { y: height, wet: 0 });
  r.body.airtime = 0.3;
  return r;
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
  const { r, low, high } = ride(
    [
      [1.5, -1],
      [3, 0],
    ],
    falling(3),
  );
  expect(low).toBeLessThan(-2);
  expect(high).toBe(3);
  expect(r.recovery.crashes).toBe(0);
  expect(r.y).toBeGreaterThan(0);
});
it('jumps higher when the rider pulls back on the way up', () => {
  const leap = (lean: number) => {
    const under = ride([[1.5, -1]], falling(3)).r;
    expect(under.air.under).toBeGreaterThan(0.9);
    return ride([[2.5, lean]], under).high;
  };
  expect(leap(0)).toBeGreaterThan(1.5);
  expect(leap(1)).toBeGreaterThan(leap(0) + 0.6);
});
it('needs a jump with some height, and never starts from the surface', () => {
  for (const speed of [15, 20, 26])
    for (const steer of [0, 1]) expect(ride([[4, -1, steer]], rider(speed)).dives).toBe(0);
  expect(ride([[2, -1]], falling(1.2)).dives).toBe(0);
  expect(ride([[2, -1]], falling(2.6)).dives).toBe(1);
});
it('needs the rider to lean forward, and some speed', () => {
  expect(ride([[2, 0]], falling(3)).dives).toBe(0);
  expect(ride([[2, -0.4]], falling(3)).dives).toBe(0);
  expect(ride([[2, -1]], falling(3, 7)).dives).toBe(0);
});
it('comes up on its own when held too long', () => {
  const { r, low } = ride([[4, -1]], falling(3));
  expect(low).toBeLessThan(-2);
  expect(r.air.under).toBeLessThan(0.1);
  expect(r.y).toBeGreaterThan(-0.5);
});
it('costs a little speed, so diving over and over is never the fast way round', () => {
  // Leap out with the bow up, then push it down again on the way back in.
  const r = falling(3);
  let dives = 0;
  for (let i = 0; i < 16 * 120; i++) {
    const was = r.air.diving,
      lean = was ? (r.air.diveClock < 0.7 ? -1 : 1) : r.wet === 0 && r.vy < 0 ? -1 : 1;
    stepRacer(r, { throttle: 1, brake: 0, steer: 0, lean }, flat, i * dt, dt);
    if (r.air.diving && !was) dives++;
  }
  const steady = ride([[16, 0]], falling(3)).r.z;
  expect(dives).toBeGreaterThan(3);
  expect(r.z).toBeLessThan(steady - 10);
  expect(r.z).toBeGreaterThan(steady * 0.7);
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
