import { expect, it } from 'vitest';
import { createRacer, stepRacer } from '../src/game/physics';
import { stepAerial, landAerial } from '../src/game/aerial';
import { TRACKS } from '../src/game/tracks';

const neutral = { throttle: 1, brake: 0, steer: 0, lean: 0, trick: 0 };
function prepared() {
  const r = createRacer(TRACKS[0], 0);
  r.pitch = r.yaw = 0;
  r.wet = 1;
  for (let i = 0; i < 30; i++) stepAerial(r, { ...neutral, trick: 1 }, 0.5, 1 / 120);
  r.wet = 0;
  r.vy = 5;
  r.body.airtime = 0.1;
  stepAerial(r, neutral, 4, 1 / 120);
  expect(r.air.armed).toBe(true);
  return r;
}
function hold(r: ReturnType<typeof prepared>, lean: number, steer: number, seconds: number) {
  for (let i = 0; i < seconds * 120; i++) stepAerial(r, { ...neutral, lean, steer }, 4, 1 / 120);
}
it('does one backflip and levels out when the rider pushes no direction', () => {
  const r = prepared();
  hold(r, 0, 0, 2);
  expect(r.air.pitch).toBeCloseTo(2 * Math.PI, 2);
  expect(r.air.yaw).toBe(0);
  expect(r.air.armed).toBe(true);
});
it('leaves flips out of a low hop, so leaning back for height is safe', () => {
  const r = prepared();
  r.air.low = true;
  hold(r, 1, 0, 0.5);
  expect(r.air.pitch).toBe(0);
  expect(r.air.yaw).toBeGreaterThan(2.5);
});
it('hands the rotation over the moment the rider pushes a direction', () => {
  const r = prepared();
  hold(r, 0, 0, 0.1);
  hold(r, 0, -1, 1);
  expect(r.air.auto).toBe(false);
  expect(r.air.yaw).toBeLessThan(-4);
});
it.each(['pitch', 'yaw'] as const)(
  'holding controls %s continuously through multiple rotations',
  (axis) => {
    const r = prepared();
    hold(r, Number(axis === 'pitch'), Number(axis === 'yaw'), 0.5);
    const first = r.air[axis];
    hold(r, Number(axis === 'pitch'), Number(axis === 'yaw'), 2);
    expect(first).toBeGreaterThan(1.8);
    expect(r.air[axis]).toBeGreaterThan(4 * Math.PI);
    expect(r.air.armed).toBe(true);
  },
);
it.each([60, 120, 144, 240])('countersteering brakes momentum before reversing at %i Hz', (hz) => {
  for (const axis of ['pitch', 'yaw'] as const) {
    for (const direction of [-1, 1]) {
      const r = prepared();
      hold(r, axis === 'pitch' ? direction : 0, axis === 'yaw' ? direction : 0, 0.5);
      const start = r.air[axis];
      const velocity = axis === 'pitch' ? 'pitchVelocity' : 'yawVelocity';
      const input = {
        ...neutral,
        lean: axis === 'pitch' ? -direction : 0,
        steer: axis === 'yaw' ? -direction : 0,
      };
      let stoppedAt = 0;
      for (let frame = 1; frame <= hz; frame++) {
        stepAerial(r, input, 4, 1 / hz);
        if (frame / hz <= 0.2) {
          expect(r.air[velocity] * direction).toBeGreaterThan(0);
          expect((r.air[axis] - start) * direction).toBeGreaterThan(0);
        }
        if (!stoppedAt && r.air[velocity] * direction <= 0) stoppedAt = frame / hz;
      }
      expect(stoppedAt).toBeGreaterThan(0.28);
      expect(stoppedAt).toBeLessThan(0.35);
      expect(r.air[velocity] * direction).toBeLessThan(-6);
    }
  }
});
it('combined flip and spin share the same braking budget', () => {
  const r = prepared();
  hold(r, 1, 1, 0.5);
  expect(Math.hypot(r.air.pitchVelocity, r.air.yawVelocity)).toBeCloseTo(6.8);
  hold(r, -1, -1, 0.25);
  expect(r.air.pitchVelocity).toBeGreaterThan(0);
  expect(r.air.yawVelocity).toBeGreaterThan(0);
  hold(r, -1, -1, 0.1);
  expect(r.air.pitchVelocity).toBeLessThan(0);
  expect(r.air.yawVelocity).toBeLessThan(0);
});
it.each([1, -1])('finishes the turn that is under way after letting go, direction %i', (way) => {
  for (const axis of ['pitch', 'yaw'] as const) {
    const r = prepared();
    hold(r, axis === 'pitch' ? way : 0, axis === 'yaw' ? way : 0, 0.5);
    hold(r, 0, 0, 1.2);
    expect(r.air[axis]).toBeCloseTo(way * 2 * Math.PI, 2);
  }
});
it('lets the spin fade when there is no time to finish it', () => {
  const r = prepared();
  hold(r, 1, 0, 0.5);
  r.vy = -12;
  for (let i = 0; i < 60; i++) stepAerial(r, neutral, 1.5, 1 / 120);
  expect(r.air.pitch).toBeLessThan(Math.PI);
  expect(Math.abs(r.air.pitchVelocity)).toBeLessThan(0.3);
});
it('puts a quick spin in a low hop, and keeps the heading if a wave cuts it short', () => {
  const r = prepared();
  Object.assign(r.air, { auto: true, low: true, yaw: 3 });
  r.yaw = 0.4;
  landAerial(r, -2);
  expect(r.yaw).toBeCloseTo(0.4);
});
it('counts multiple completed turns on landing and rewards a flip only once', () => {
  const r = prepared();
  r.air.pitch = 4 * Math.PI;
  r.air.auto = false;
  r.vx = 12;
  r.vz = 16;
  r.yaw = Math.atan2(12, 16);
  landAerial(r, -5);
  expect(r.air.message).toBe('DOUBLE BACKFLIP LANDED');
  expect(r.boost).toBeCloseTo(1.5);
  expect(r.air.armed).toBe(false);
  r.boost = 0;
  landAerial(r, -5);
  expect(r.boost).toBe(0);
});
it('pays half the boost when the craft did the flip by itself', () => {
  const pay = (auto: boolean) => {
    const r = prepared();
    Object.assign(r, { vx: 0, vz: 20, yaw: 0 });
    Object.assign(r.air, { pitch: 2 * Math.PI, auto });
    landAerial(r, -5);
    return r.boost;
  };
  expect(pay(true)).toBeCloseTo(pay(false) / 2);
});
it('does not rotate or consume controls while dt is zero', () => {
  const r = prepared();
  hold(r, 1, 0, 0.3);
  const before = structuredClone(r);
  stepAerial(r, neutral, 4, 0);
  expect(r).toEqual(before);
});

it('clears a prepared jump on touchdown even before 120ms of airtime', () => {
  const track = {
    ...TRACKS[0],
    wave: 0,
    waveZones: [],
    shore: undefined,
    land: [],
    obstacles: [],
    ramps: [],
  };
  const r = createRacer(track, 0);
  Object.assign(r, { x: 0, z: 0, y: 0.55, vy: -2, wet: 0 });
  r.body.airtime = 0.05;
  r.air.armed = true;
  stepRacer(r, neutral, track, 0, 1 / 120);
  expect(r.wet).toBeGreaterThan(0);
  expect(r.air.armed).toBe(false);
});
