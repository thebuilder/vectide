import { expect, it } from 'vitest';
import { createRacer, stepRacer } from '../src/game/physics';
import { TRACKS } from '../src/game/tracks';

const open = {
  ...TRACKS[0],
  wave: 0,
  waveZones: [],
  shore: undefined,
  land: [],
  ramps: [],
  obstacles: [],
};
const drive = { throttle: 1, brake: 0, steer: 0, lean: 0 };

/** Thrown up at 9 m/s, which gives close to two seconds in the air. */
function thrown(input: Partial<typeof drive>, state = {}) {
  const r = createRacer(open, 0);
  Object.assign(r, { x: 0, z: 0, y: 1.5, vx: 0, vz: 20, vy: 9, yaw: 0, wet: 0 }, state);
  let time = 0;
  for (; time < 5; time += 1 / 120) {
    stepRacer(r, { ...drive, ...input }, open, time, 1 / 120);
    if (r.wet > 0) break;
  }
  return { r, time };
}

it('steers a flight to one side or the other without adding speed', () => {
  const [right, straight, left] = [-1, 0, 1].map((steer) => thrown({ steer }).r);
  expect(straight.x).toBeCloseTo(0);
  expect(left.x).toBeGreaterThan(4);
  expect(left.x).toBeLessThan(11);
  expect(right.x).toBeCloseTo(-left.x);
  // The bow follows, so the craft lands along its path and keeps its speed.
  expect(Math.atan2(left.vx, left.vz)).toBeCloseTo(left.yaw, 1);
  expect(Math.hypot(left.vx, left.vz)).toBeLessThanOrEqual(20.01);
  expect(left.recovery.crashes).toBe(0);
});

it('hardly turns on the short hops between waves', () => {
  const { r, time } = thrown({ steer: 1 }, { y: 0.75, vy: 1 });
  expect(time).toBeLessThan(0.5);
  expect(Math.abs(r.yaw)).toBeLessThan(0.08);
});

it('steering against the spin from an explosion catches it', () => {
  const free = thrown({}, { yawVelocity: 1.9 }).r,
    caught = thrown({ steer: -1 }, { yawVelocity: 1.9 }).r;
  expect(free.yaw).toBeGreaterThan(1.2);
  expect(Math.abs(caught.yaw)).toBeLessThan(0.7);
});

it('leaning forward brings a long flight down sooner', () => {
  const start = { y: 20, vy: 9 };
  expect(thrown({ lean: -1 }, start).time).toBeLessThan(thrown({}, start).time - 0.4);
});

it('leaves the path alone in a stunt, where steering spins the craft', () => {
  const r = createRacer(open, 0);
  Object.assign(r, { x: 0, z: 0, y: 40, vx: 0, vz: 20, yaw: 0, wet: 0 });
  r.air.armed = true;
  for (let i = 0; i < 120; i++) stepRacer(r, { ...drive, steer: 1 }, open, i / 120, 1 / 120);
  expect(r.vx).toBe(0);
  expect(r.air.yaw).toBeGreaterThan(3);
});
