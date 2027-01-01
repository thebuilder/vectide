import { expect, it } from 'vitest';
import { createRacer, stepRacer } from '../src/game/physics';
import { landAerial, landingAhead, stepAerial } from '../src/game/aerial';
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
it.each([
  ['the direction first', 0],
  ['the button first', 0.2],
])('turns while a direction is held and stops where it is let go: %s', (_, from) => {
  for (const [lean, steer] of [
    [1, 0],
    [-1, 0],
    [0, 1],
  ])
    for (const seconds of [0.35, 0.5, 1.2]) {
      const r = createRacer(TRACKS[0], 0);
      Object.assign(r, { pitch: 0, yaw: 0, vx: 0, vz: 20, wet: 0 });
      r.body.airtime = 0.1;
      const angle = () => (lean ? r.air.pitch : r.air.yaw) * (lean || steer);
      let released = 0;
      // A push the other way first has to turn round the backflip that the craft began.
      if (from && lean < 0 && seconds < 0.6) continue;
      for (let t = 0; t < 2.5; t += 1 / 120) {
        const on = t >= from && t < from + seconds;
        if (on) released = angle();
        const input = { ...neutral, lean: on ? lean : 0, steer: on ? steer : 0 };
        stepAerial(r, { ...input, trick: Number(t < 0.1) }, 2, 1 / 120, () => 2.5 - t);
      }
      expect(released).toBeGreaterThan(1.5);
      // It takes a moment to stop, and nothing brings it round to level.
      expect(angle() - released).toBeGreaterThan(0.3);
      expect(angle() - released).toBeLessThan(0.7);
      expect(Math.abs(Math.sin(angle() / 2))).toBeGreaterThan(0.3);
    }
});
it.each([
  [0.79, 1],
  [1.53, 2],
])('holding for %f s and letting go just before level lands %i turns', (seconds, turns) => {
  for (const [lean, steer] of [
    [1, 0],
    [-1, 0],
    [0, 1],
  ]) {
    const r = prepared();
    hold(r, lean, steer, seconds);
    hold(r, 0, 0, 0.5);
    expect(r.air.pitch).toBeCloseTo(lean * turns * 2 * Math.PI, 1);
    expect(r.air.yaw).toBeCloseTo(steer * turns * 2 * Math.PI, 1);
  }
});
it('leaves the landing to the rider: too early or too late throws them off', () => {
  const land = (seconds: number) => {
    const r = prepared();
    Object.assign(r, { vx: 0, vz: 20, yaw: 0, pitch: 0, roll: 0 });
    hold(r, 1, 0, seconds);
    hold(r, 0, 0, 0.3);
    landAerial(r, -5);
    return r;
  };
  expect(land(0.79).air.message).toBe('PERFECT BACKFLIP LANDED');
  expect(land(0.55).recovery.phase).toBe('falling');
  expect(land(1.05).recovery.phase).toBe('falling');
});
it.each([0.05, 0.1])('takes a touch of %f s as no direction at all', (seconds) => {
  for (const input of [{ steer: 1 }, { lean: -1 }]) {
    const r = prepared();
    hold(r, input.lean ?? 0, input.steer ?? 0, seconds);
    hold(r, 0, 0, 2);
    expect(r.air.pitch).toBeCloseTo(2 * Math.PI, 1);
    expect(r.air.yaw).toBeCloseTo(0, 1);
    expect(r.air.auto).toBe(true);
  }
});
it('makes a whip of a touch when the jump is too short for a flip', () => {
  const r = createRacer(TRACKS[0], 0);
  Object.assign(r, { pitch: 0, yaw: 0, vx: 0, vz: 20, wet: 0 });
  r.body.airtime = 0.1;
  let jump = 0;
  for (let t = 0; t < 0.8; t += 1 / 120) {
    const before = r.air.yaw,
      input = { ...neutral, steer: Number(t < 0.1), trick: Number(t < 0.1) };
    stepAerial(r, input, 2, 1 / 120, () => 0.8 - t);
    jump = Math.max(jump, Math.abs(r.air.yaw - before));
  }
  expect(jump).toBeLessThan(0.08);
  expect(Math.abs(r.air.yaw)).toBeLessThan(0.1);
  landAerial(r, -2);
  expect(r.air.message).toBe('WHIP LANDED');
});
it('levels out the backflip it had begun when the rider picks a spin', () => {
  const r = prepared();
  hold(r, 0, 0, 0.25);
  expect(r.air.pitch).toBeGreaterThan(0.4);
  hold(r, 0, 1, 0.79);
  hold(r, 0, 0, 0.3);
  expect(r.air.pitch).toBeCloseTo(0, 1);
  expect(r.air.yaw).toBeCloseTo(2 * Math.PI, 1);
});
it('can be corrected with a push the other way', () => {
  const r = prepared();
  Object.assign(r, { vx: 0, vz: 20, yaw: 0, pitch: 0, roll: 0 });
  hold(r, 1, 0, 0.95);
  hold(r, 0, 0, 0.15);
  expect(r.air.pitch - 2 * Math.PI).toBeGreaterThan(1);
  hold(r, -1, 0, 0.18);
  hold(r, 0, 0, 0.3);
  landAerial(r, -5);
  expect(r.air.message).toMatch(/BACKFLIP LANDED$/);
  expect(r.boost).toBeGreaterThan(0);
});
it('tells ahead of time how letting go would land', () => {
  const r = prepared();
  // Nothing while the craft does it by itself.
  expect(landingAhead(r)).toBeUndefined();
  r.pitch = 0;
  const seen: string[] = [];
  for (let i = 0; i < 130; i++) {
    hold(r, 1, 0, 1 / 120);
    const grade = landingAhead(r)!;
    if (seen.at(-1) !== grade) seen.push(grade);
  }
  expect(seen.join(' ')).toContain('crash sloppy clean perfect clean sloppy crash');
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
  expect(r.air.message).toBe('PERFECT DOUBLE BACKFLIP LANDED');
  expect(r.boost).toBeCloseTo(2);
  expect(r.air.armed).toBe(false);
  r.boost = 0;
  landAerial(r, -5);
  expect(r.boost).toBe(0);
});
it('pays a third of the boost when the craft did the flip by itself', () => {
  const pay = (auto: boolean) => {
    const r = prepared();
    Object.assign(r, { vx: 0, vz: 20, yaw: 0 });
    Object.assign(r.air, { pitch: 2 * Math.PI, auto });
    landAerial(r, -5);
    return r.boost;
  };
  expect(pay(true)).toBeCloseTo(pay(false) / 3);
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
