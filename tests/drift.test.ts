import { expect, it } from 'vitest';
import { DRIFT_STEPS, driftStep } from '../src/game/drift';
import { createRacer, stepRacer, type Input, type Racer } from '../src/game/physics';
import { TRACKS } from '../src/game/tracks';

const flat = {
  ...TRACKS[0],
  wave: 0,
  waveZones: [],
  shore: undefined,
  land: [],
  obstacles: [],
  ramps: [],
  currents: [],
};
const dt = 1 / 120,
  ahead = { throttle: 1, brake: 0, steer: 0, lean: 0 };
function rider() {
  const r = createRacer(flat, 0);
  Object.assign(r, { x: 0, z: 0, y: 0.4, vx: 0, vz: 26, yaw: 0 });
  return r;
}
const ride = (r: Racer, input: Partial<Input>, seconds: number) => {
  for (let i = 0; i < seconds * 120; i++) stepRacer(r, { ...ahead, ...input }, flat, 0, dt);
};
/** Turns this far, in radians, and rides on along the new heading until six seconds are over. */
function bend(turn: number, drift: boolean) {
  const r = rider();
  for (let i = 0; i < 720; i++) {
    const left = turn - r.yaw,
      sliding = drift && r.boost === 0 && i < 360 && left > 0.15;
    const steer = Math.max(sliding ? 0.4 : -1, Math.min(1, left * 3));
    stepRacer(r, { ...ahead, steer, brake: Number(sliding) }, flat, 0, dt);
  }
  return r.x * Math.sin(turn) + r.z * Math.cos(turn);
}

it('builds up a boost in steps and fires it when the brake is let go', () => {
  const r = rider();
  ride(r, { brake: 1, steer: 1 }, 0.35);
  expect(driftStep(r.drift)).toBe(0);
  ride(r, { brake: 1, steer: 1 }, 1);
  expect(driftStep(r.drift)).toBe(2);
  // The slide carries its speed through the bend.
  expect(Math.hypot(r.vx, r.vz)).toBeGreaterThan(18);
  ride(r, {}, dt);
  expect(r.boost).toBeCloseTo(DRIFT_STEPS[1].boost);
  expect(r.drift).toBe(0);
});
it('earns nothing for braking, for steering, or for a slide the other way', () => {
  for (const input of [{ brake: 1 }, { steer: 1 }]) {
    const r = rider();
    ride(r, input, 1);
    ride(r, {}, dt);
    expect(r.boost).toBe(0);
  }
  const r = rider();
  ride(r, { brake: 1, steer: 1 }, 0.9);
  expect(r.drift).toBeGreaterThan(0.4);
  ride(r, { brake: 1, steer: -1 }, dt);
  expect(Math.abs(r.drift)).toBeLessThan(0.02);
});
it('pays in a hairpin and hardly in an ordinary bend', () => {
  const gain = (turn: number) => bend(turn, true) - bend(turn, false);
  expect(gain(Math.PI)).toBeGreaterThan(8);
  expect(gain(Math.PI)).toBeLessThan(20);
  expect(Math.abs(gain(Math.PI / 2))).toBeLessThan(5);
});
it('is slower than riding straight when used to weave along', () => {
  const weave = rider(),
    straight = rider();
  let way = 1,
    sliding = false;
  for (let i = 0; i < 2400; i++) {
    if (!sliding && weave.boost === 0 && Math.abs(weave.yaw) < 0.15) sliding = true;
    else if (sliding && driftStep(weave.drift)) {
      sliding = false;
      way = -way;
    }
    const steer = sliding ? way : Math.max(-1, Math.min(1, -weave.yaw * 3));
    stepRacer(weave, { ...ahead, steer, brake: Number(sliding) }, flat, 0, dt);
    stepRacer(straight, ahead, flat, 0, dt);
  }
  expect(weave.z).toBeLessThan(straight.z * 0.9);
});

it('never brakes, steering or not', () => {
  const speed = (input: Partial<Input>) => {
    const r = rider();
    ride(r, { brake: 1, ...input }, 2);
    return Math.hypot(r.vx, r.vz);
  };
  expect(speed({})).toBeGreaterThan(23);
  expect(speed({ steer: 0.25 })).toBeGreaterThan(23);
  // Still a little slower than letting go, so there is no reason to hold it all the time.
  expect(speed({})).toBeLessThan(speed({ brake: 0 }) - 1);
  // Without throttle the water slows the craft, and holding the button hardly adds to that.
  const coasting = speed({ throttle: 0, brake: 0 });
  expect(coasting).toBeLessThan(20);
  expect(coasting - speed({ throttle: 0 })).toBeLessThan(5);
});
