import { expect, it } from 'vitest';
import { GLIDE_RELIEF } from '../src/game/glide';
import { createRacer, recoverRacer, stepRacer, type Input } from '../src/game/physics';
import { TRACKS, type Track } from '../src/game/tracks';

const flat: Track = {
  ...TRACKS[0],
  wave: 0,
  waveZones: [],
  ramps: [],
  land: [],
  shore: undefined,
  obstacles: [],
};
const dt = 1 / 120,
  full: Input = { throttle: 1, brake: 0, steer: 0, lean: 0 };
const kmh = (r: { vx: number; vz: number }) => Math.hypot(r.vx, r.vz) * 3.6;
const rider = (glide = 0) =>
  Object.assign(createRacer(flat, 0), { x: 0, z: 0, yaw: 0, vx: 0, vz: 26, glide });
function ride(r = rider(), seconds: number, input: (t: number) => Partial<Input> = () => ({})) {
  for (let t = 0; t < seconds; t += dt) stepRacer(r, { ...full, ...input(t) }, flat, t, dt);
  return r;
}

it('raises top speed slowly, from 95 to 103 km/h', () => {
  expect(kmh(ride(rider(), 1))).toBeLessThan(97);
  const r = ride(rider(), 9);
  expect(r.glide).toBe(1);
  expect(kmh(r)).toBeCloseTo((95.25 / Math.sqrt(1 - GLIDE_RELIEF)) * 1, 0);
});
it('forgives small corrections, and goes in a real bend or under the brake', () => {
  // A tap on the keyboard every second to stay on line.
  const tapping = ride(rider(), 9, (t) => ({
    steer: t % 1 < 0.08 ? (Math.floor(t) % 2 ? 1 : -1) : 0,
  }));
  expect(tapping.glide).toBeGreaterThan(0.6);
  expect(ride(rider(1), 1.8, () => ({ steer: 1 })).glide).toBe(0);
  expect(ride(rider(1), 1.8, () => ({ throttle: 0.4, brake: 0.5 })).glide).toBe(0);
});
it('carries through a jump, and ends with a fall or a reset', () => {
  const flying = Object.assign(rider(0.8), { y: 40 });
  ride(flying, 0.5, () => ({ steer: 1 }));
  expect(flying.glide).toBe(0.8);
  const fallen = rider(1);
  fallen.recovery.phase = 'falling';
  ride(fallen, dt);
  expect(fallen.glide).toBe(0);
  const reset = rider(1);
  recoverRacer(reset, flat, 0);
  expect(reset.glide).toBe(0);
});
it('leaves a tow worth having, and does not add to a boost', () => {
  const run = (extra: object) => kmh(ride(Object.assign(rider(1), extra), 3));
  expect(run({ tow: 1 })).toBeGreaterThan(run({}) + 12);
  const boosted = [0, 1].map((glide) =>
    kmh(ride(Object.assign(rider(), { boost: 4, boostPower: 1.6, glide }), 2)),
  );
  expect(boosted[1]).toBe(boosted[0]);
});
