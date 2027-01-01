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
/** Flies out of a hop that leaves this many seconds well above the water. */
function hop(seconds: number, input: Partial<typeof neutral> = {}) {
  const r = createRacer(TRACKS[0], 0);
  Object.assign(r, { pitch: 0, yaw: 0, vx: 0, vz: 20, wet: 0 });
  r.body.airtime = 0.1;
  let fastest = 0,
    farthest = 0;
  for (let t = 0; t < seconds; t += 1 / 120) {
    stepAerial(r, { ...neutral, ...input, trick: Number(t < 0.1) }, 2, 1 / 120, () => seconds - t);
    fastest = Math.max(fastest, Math.abs(r.air.pitchVelocity), Math.abs(r.air.yawVelocity));
    farthest = Math.max(farthest, Math.abs(r.air.yaw));
  }
  return { r, fastest, farthest };
}
it.each([0, 1, -1])('puts a whip, not a rushed turn, in a low hop: leaning %i', (lean) => {
  const { r, fastest, farthest } = hop(0.6, { lean });
  expect(r.air.pitch).toBe(0);
  expect(farthest).toBeGreaterThan(0.6);
  expect(Math.abs(r.air.yaw)).toBeLessThan(0.1);
  expect(fastest).toBeLessThan(8);
  landAerial(r, -2);
  expect(r.air.message).toBe('WHIP LANDED');
});
it('never rushes the stunt it does by itself, and lands it level', () => {
  for (let seconds = 0.5; seconds < 3; seconds += 0.1) {
    const { r, fastest } = hop(seconds);
    // Online, a craft that turns at more than 10 radians per second is refused.
    expect(fastest).toBeLessThan(9.6);
    for (const angle of [r.air.pitch, r.air.yaw])
      expect(Math.abs(Math.sin(angle / 2)), `${seconds}`).toBeLessThan(0.2);
  }
});
it('does one turn the way the rider was already steering or leaning', () => {
  expect(hop(2.5, { steer: -1 }).r.air.yaw).toBeCloseTo(-2 * Math.PI, 1);
  expect(hop(2.5, { steer: -1 }).r.air.pitch).toBe(0);
  expect(hop(2.5, { lean: -1 }).r.air.pitch).toBeCloseTo(-2 * Math.PI, 1);
});
it.each([
  [0.72, 1],
  [1.45, 2],
])('holding for %f s and letting go near upright lands %i turns', (seconds, turns) => {
  for (const [lean, steer] of [
    [1, 0],
    [-1, 0],
    [0, 1],
  ]) {
    const r = prepared();
    // Also when the backflip has begun.
    hold(r, 0, 0, 0.15);
    hold(r, lean, steer, lean > 0 ? seconds - 0.1 : seconds);
    hold(r, 0, 0, 0.5);
    expect(r.air.pitch).toBeCloseTo(lean * turns * 2 * Math.PI, 1);
    expect(r.air.yaw).toBeCloseTo(steer * turns * 2 * Math.PI, 1);
  }
});
it('leaves the landing to the rider: nothing stops a turn that is held too long', () => {
  const land = (seconds: number) => {
    const r = prepared();
    Object.assign(r, { vx: 0, vz: 20, yaw: 0 });
    hold(r, 1, 0, seconds);
    landAerial(r, -5);
    return r;
  };
  expect(land(0.8).air.message).toBe('BACKFLIP LANDED');
  expect(land(1.15).recovery.phase).toBe('falling');
});
it('coasts on slowly when the rider lets go upside down, and goes back from a short push', () => {
  const r = prepared();
  hold(r, 1, 0, 0.42);
  const from = r.air.pitch;
  expect(from).toBeGreaterThan(2);
  hold(r, 0, 0, 0.3);
  expect(r.air.pitch - from).toBeLessThan(1.8);
  expect(r.air.pitch).toBeGreaterThan(from);
  hold(r, 0, 0, 1.5);
  expect(r.air.pitch).toBeCloseTo(2 * Math.PI, 1);
  const flick = prepared();
  hold(flick, 0, 1, 0.12);
  hold(flick, 0, 0, 0.6);
  expect(flick.air.yaw).toBeCloseTo(0, 1);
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
  for (const axis of ['pitch', 'yaw'] as const)
    for (const direction of [-1, 1]) {
      const r = prepared(),
        velocity = axis === 'pitch' ? 'pitchVelocity' : 'yawVelocity';
      const push = (way: number, seconds: number) => {
        for (let frame = 0; frame < seconds * hz; frame++)
          stepAerial(
            r,
            { ...neutral, lean: axis === 'pitch' ? way : 0, steer: axis === 'yaw' ? way : 0 },
            4,
            1 / hz,
          );
      };
      push(direction, 0.5);
      const start = r.air[axis];
      push(-direction, 0.2);
      expect(r.air[velocity] * direction).toBeGreaterThan(0);
      expect((r.air[axis] - start) * direction).toBeGreaterThan(0);
      push(-direction, 0.3);
      expect(r.air[velocity] * direction).toBeLessThan(-6);
    }
});
it('flips and spins at once, each a little slower', () => {
  const r = prepared();
  hold(r, 1, 1, 0.4);
  expect(r.air.pitchVelocity).toBeCloseTo(r.air.yawVelocity);
  expect(r.air.pitchVelocity).toBeGreaterThan(5);
  expect(r.air.pitchVelocity).toBeLessThan(7.2);
});
it('keeps the heading if a wave cuts the stunt of the craft short', () => {
  const r = prepared();
  Object.assign(r.air, { auto: true, yaw: 3 });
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
