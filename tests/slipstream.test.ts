import { expect, it } from 'vitest';
import { aiInput, createRacer, stepRacer, type Racer } from '../src/game/physics';
import { stepTows, towFrom } from '../src/game/slipstream';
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
const full = { throttle: 1, brake: 0, steer: 0, lean: 0 };
const dt = 1 / 120;
const rider = (x: number, z: number, speed = 26, yaw = 0): Racer =>
  Object.assign(createRacer(flat, 0), {
    x,
    z,
    yaw,
    vx: Math.sin(yaw) * speed,
    vz: Math.cos(yaw) * speed,
  });

it('pulls only inside the wake of a craft that is moving the same way', () => {
  const me = rider(0, 0);
  expect(towFrom(me, rider(0, 12))).toBe(1);
  expect(towFrom(me, rider(5, 12))).toBe(0);
  expect(towFrom(me, rider(0, 30))).toBe(0);
  expect(towFrom(me, rider(0, -12))).toBe(0);
  expect(towFrom(me, rider(0, 12, 26, Math.PI))).toBe(0);
  expect(towFrom(me, rider(0, 12, 8))).toBe(0);
  const fallen = rider(0, 12);
  fallen.recovery.phase = 'swimming';
  expect(towFrom(me, fallen)).toBe(0);
});

it('holds through a bend when both craft follow the same arc', () => {
  const radius = 40,
    apart = 14 / radius;
  const at = (angle: number) =>
    rider(radius * (1 - Math.cos(angle)), radius * Math.sin(angle), 24, angle);
  expect(towFrom(at(0), at(apart))).toBe(1);
  expect(towFrom(at(0), at(-apart))).toBe(0);
});

it('builds, carries the rider past top speed, then lets go', () => {
  const me = rider(0, 0),
    ahead = rider(0, 14);
  for (let t = 0; t < 3; t += dt) {
    stepTows([me, ahead], dt);
    stepRacer(me, full, flat, t, dt);
    ahead.z = me.z + 14;
  }
  expect(me.tow).toBe(1);
  expect(Math.hypot(me.vx, me.vz)).toBeGreaterThan(29.5);
  ahead.x = 50;
  stepTows([me, ahead], 0.5);
  expect(me.tow).toBeGreaterThan(0.4);
  stepTows([me, ahead], 1);
  expect(me.tow).toBe(0);
});

it('does not add to a boost', () => {
  const speeds = [0, 1].map((tow) => {
    const me = Object.assign(rider(0, 0), { boost: 3, boostPower: 1.6, tow });
    for (let t = 0; t < 2; t += dt) stepRacer(me, full, flat, t, dt);
    return Math.hypot(me.vx, me.vz);
  });
  expect(speeds[1]).toBe(speeds[0]);
});

it('lets normal and expert rivals use the extra speed, and leaves easy rivals alone', () => {
  const track = TRACKS[0],
    // Past the start line, so the next gate lies ahead.
    r = Object.assign(createRacer(track, 1), { passed: 1, nextGate: 1 });
  const point = track.points[0],
    next = track.points[4];
  const yaw = Math.atan2(next.x - point.x, next.z - point.z);
  for (const difficulty of ['easy', 'normal', 'expert'] as const) {
    // Sum the throttle over a range of speeds, because it is fully open or shut at most of them.
    const throttle = [0, 1].map((tow) => {
      let sum = 0;
      for (let speed = 12; speed < 34; speed += 0.5) {
        Object.assign(r, { ...point, yaw, vx: Math.sin(yaw) * speed, vz: Math.cos(yaw) * speed });
        sum += aiInput(Object.assign(r, { tow }), track, [r], difficulty).throttle;
      }
      return sum;
    });
    if (difficulty === 'easy') expect(throttle[1]).toBe(throttle[0]);
    else expect(throttle[1]).toBeGreaterThan(throttle[0] + 0.5);
  }
});
