import { expect, it } from 'vitest';
import { createRacer, stepRacer, updateProgress, recoverRacer } from '../src/game/physics';
import {
  landAerial,
  stepAerial,
  cancelTrickSetup,
  stuntBoost,
  STUNT_BOOST_POWER,
} from '../src/game/aerial';
import { beginRecovery } from '../src/game/recovery';
import { TRACKS } from '../src/game/tracks';
const track = { ...TRACKS[0], wave: 0, waveZones: [], land: [], obstacles: [], ramps: [] };
function jump(height: number, velocity: number, trick: number, inverted = false) {
  const r = createRacer(track, 0);
  for (let i = 0; i < 24; i++)
    stepAerial(r, { throttle: 1, steer: 0, brake: 0, lean: 0, trick: 1 }, 0.5, 1 / 120);
  r.wet = 0;
  Object.assign(r, { x: 0, z: 0, y: height, vy: velocity, vx: 0, vz: 20, yaw: 0 });
  r.body.airtime = 0.2;
  if (inverted) Object.assign(r.air, { armed: true, pitch: Math.PI });
  const phases = new Set<string>();
  let rotated = false,
    landed = false;
  for (let f = 0; f < 120 * 9; f++) {
    const rotating =
      !inverted && Math.max(Math.abs(r.air.pitch), Math.abs(r.air.yaw)) < 2 * Math.PI - 0.6;
    stepRacer(
      r,
      {
        throttle: 1,
        brake: 0,
        steer: rotating && Math.abs(trick) === 2 ? Math.sign(trick) : 0,
        lean: rotating && Math.abs(trick) === 1 ? Math.sign(trick) : 0,
        trick: 0,
      },
      track,
      f / 120,
      1 / 120,
    );
    phases.add(r.recovery.phase);
    rotated ||= Math.abs(r.air.pitch) + Math.abs(r.air.yaw) > 2;
    landed ||= r.air.message.endsWith('LANDED');
  }
  return { r, phases, rotated, landed };
}
it.each([1, -1, 2, -2])('completes an airborne trick %s when there is enough height', (trick) => {
  const { r, phases, rotated, landed } = jump(8, 5, trick);
  expect(rotated).toBe(true);
  expect(landed).toBe(true);
  expect([...phases]).toEqual(['riding']);
  expect(r.recovery.crashes).toBe(0);
  expect(r.air.pitch).toBe(0);
  expect(r.air.yaw).toBe(0);
});
it('an inverted flip throws the rider off and remounts beside the craft', () => {
  const { r, phases, landed } = jump(0.9, -6, 1, true);
  expect(landed).toBe(false);
  expect(phases.has('falling')).toBe(true);
  expect(phases.has('swimming')).toBe(true);
  expect(phases.has('remounting')).toBe(true);
  expect(r.recovery.phase).toBe('riding');
  expect(r.recovery.crashes).toBe(1);
  expect(r.passed).toBe(0);
  expect(r.laps).toEqual([]);
  expect(r.recovered).toBe(false);
});
it('does not advance a gate while the rider is separated, and Reset clears the sequence', () => {
  const r = createRacer(track, 0),
    g = track.gates[0];
  beginRecovery(r);
  const previous = { x: g.x - g.tx, z: g.z - g.tz };
  Object.assign(r, { x: g.x + g.tx, z: g.z + g.tz });
  expect(updateProgress(r, previous, track, 10, 3)).toBe(false);
  expect(r.passed).toBe(0);
  recoverRacer(r, track, 10);
  expect(r.recovery.phase).toBe('riding');
  expect(r.air.armed).toBe(false);
  expect(r.recovered).toBe(true);
});
it('ignores trick input on the water', () => {
  const r = createRacer(track, 0);
  for (let f = 0; f < 120; f++)
    stepRacer(r, { throttle: 1, brake: 0, steer: 0, lean: 0, trick: 1 }, track, f / 120, 1 / 120);
  expect(r.air.armed).toBe(false);
  expect(r.recovery.crashes).toBe(0);
});

it('rewards a completed flip once with a short engine boost', () => {
  const r = createRacer(track, 0);
  Object.assign(r, { vx: 12, vz: 16, yaw: Math.atan2(12, 16) });
  r.air.pitch = Math.PI * 2;
  landAerial(r, -5);
  expect(Math.hypot(r.vx, r.vz)).toBeCloseTo(20);
  expect(r.boost).toBeCloseTo(0.8);
  expect(r.boostPower).toBe(STUNT_BOOST_POWER);
  r.boost = 0;
  landAerial(r, -5);
  expect(r.boost).toBe(0);
});
it.each(['ordinary', 'half spin', 'failed', 'finished'])('does not reward a %s landing', (kind) => {
  const r = createRacer(track, 0);
  r.vz = 20;
  if (kind === 'half spin') r.air.yaw = Math.PI;
  if (kind === 'failed') {
    r.air.armed = true;
    r.air.pitch = Math.PI;
  }
  if (kind === 'finished') {
    r.air.pitch = Math.PI * 2;
    r.finished = true;
  }
  landAerial(r, -5);
  expect(Math.hypot(r.vx, r.vz)).toBeLessThanOrEqual(20);
  expect(r.boost).toBe(0);
});
it('pays more for each extra turn, half for a clean landing, and caps the total', () => {
  const [one, two, three] = [1, 2, 3].map((turns) => stuntBoost(turns, 'perfect'));
  expect(two - one).toBeGreaterThan(one);
  expect(three).toBe(3);
  expect(stuntBoost(9, 'perfect')).toBe(3);
  expect(stuntBoost(1, 'clean')).toBeCloseTo(one / 2);
  expect(stuntBoost(2, 'sloppy')).toBe(0);
});
it.each([
  [0, 'PERFECT BACKFLIP', 0.8],
  [-12, 'PERFECT BACKFLIP', 0.8],
  [30, 'BACKFLIP', 0.4],
  [-50, 'SLOPPY BACKFLIP', 0],
  [75, 'WIPEOUT', 0],
])('grades a flip of the rider that lands %i degrees off', (off, name, boost) => {
  for (const axis of ['pitch', 'yaw'] as const) {
    const r = createRacer(track, 0);
    Object.assign(r, { vx: 0, vz: 20, yaw: 0, pitch: 0, roll: 0 });
    Object.assign(r.air, { armed: true, [axis]: Math.PI * 2 + (off * Math.PI) / 180 });
    landAerial(r, -5);
    if (name === 'WIPEOUT') expect(r.recovery.phase).toBe('falling');
    else
      expect(r.air.message).toBe(
        `${axis === 'yaw' ? name.replace('BACKFLIP', '360 SPIN') : name} LANDED`,
      );
    expect(r.boost).toBeCloseTo(boost);
  }
});
it('extends a stronger pickup boost without lowering its power', () => {
  const r = createRacer(track, 0);
  Object.assign(r, { vx: 0, vz: 20, yaw: 0, boost: 1, boostPower: 2 });
  r.air.pitch = Math.PI * 2;
  landAerial(r, -5);
  expect(r.boostPower).toBe(2);
  expect(r.boost).toBeCloseTo(1.4);
});

const input = (trick: number) => ({ throttle: 1, steer: 0, brake: 0, lean: 0, trick });
function loaded() {
  const r = createRacer(track, 0);
  r.wet = 1;
  for (let i = 0; i < 30; i++) stepAerial(r, input(1), 0.5, 1 / 120);
  return r;
}
/** Leaves the water at this speed, with the button down from a moment or not at all. */
function fly(r: ReturnType<typeof createRacer>, vy: number, clearance = 1) {
  Object.assign(r, { wet: 0, onRamp: false, vy });
  r.body.airtime = 0.04;
  return (trick: number) => {
    stepAerial(r, input(trick), clearance, 0.01);
    return r.air.armed;
  };
}
it('counts a release just before takeoff without rotating on the ramp', () => {
  const r = loaded();
  r.onRamp = true;
  stepAerial(r, input(0), 0.5, 0.1);
  expect(r.air.armed).toBe(false);
  expect(fly(r, 5)(0)).toBe(true);
});
it('cancels a release well before takeoff', () => {
  const r = loaded();
  for (let i = 0; i < 70; i++) stepAerial(r, input(0), 0.5, 0.01);
  expect(fly(r, 5)(0)).toBe(false);
});
it('starts a stunt with the button still down, and keeps it after letting go', () => {
  const step = fly(loaded(), 5);
  expect(step(1)).toBe(true);
  expect(step(0)).toBe(true);
});
it('starts a stunt from a press in midair, however late, if a flip still fits', () => {
  const r = createRacer(track, 0),
    step = fly(r, 1, 5);
  r.body.airtime = 0.9;
  expect(step(0)).toBe(false);
  expect(step(1)).toBe(true);
});
it('leaves ripples and the end of a jump alone while the button is down', () => {
  expect(fly(loaded(), 1)(1)).toBe(false);
  expect(fly(loaded(), -6, 3)(1)).toBe(false);
});
it('cancellation clears held and buffered intent without starting a trick', () => {
  const r = loaded();
  cancelTrickSetup(r);
  r.wet = 0;
  r.body.airtime = 0.1;
  stepAerial(r, input(0), 2, 0.01);
  expect(r.air.armed).toBe(false);
  expect(r.air.charge).toBe(0);
});

it.each([0, 2])('loads on a real ramp and releases %s meters before the lip', (lead) => {
  const course = TRACKS[0],
    ramp = course.ramps[0],
    r = createRacer(course, 0);
  Object.assign(r, {
    x: ramp.x - ramp.tx * 25,
    z: ramp.z - ramp.tz * 25,
    yaw: Math.atan2(ramp.tx, ramp.tz),
    vx: ramp.tx * 22,
    vz: ramp.tz * 22,
  });
  let released = false,
    wasOnRamp = false,
    started = false,
    landed = false,
    maxCompression = 0;
  for (let frame = 0; frame < 120 * 8; frame++) {
    const along = (r.x - ramp.x) * ramp.tx + (r.z - ramp.z) * ramp.tz;
    wasOnRamp ||= r.onRamp;
    if (wasOnRamp && along >= ramp.length / 2 - lead) released = true;
    stepRacer(
      r,
      { ...input(released ? 0 : 1), lean: released && r.air.pitch < 2 * Math.PI - 0.6 ? 1 : 0 },
      course,
      frame / 120,
      1 / 120,
    );
    started ||= r.air.armed && r.air.pitch > 1;
    landed ||= / ?BACKFLIP LANDED$/.test(r.air.message);
    maxCompression = Math.max(maxCompression, r.body.compression);
  }
  expect(started).toBe(true);
  expect(landed).toBe(true);
  expect(maxCompression).toBeGreaterThan(0.25);
  expect(r.recovery.crashes).toBe(0);
});

it.each([10, 25, 45])('saves a flip landing %i degrees short with a speed penalty', (degrees) => {
  const r = createRacer(track, 0);
  r.vz = 20;
  Object.assign(r.air, {
    armed: true,
    pitch: 2 * Math.PI - (degrees * Math.PI) / 180,
  });
  landAerial(r, -6);
  expect(r.recovery.phase).toBe('riding');
  expect(r.pitch).toBeCloseTo((-degrees * Math.PI) / 180);
  expect(r.vz).toBeLessThan(20);
  expect(r.vz).toBeGreaterThan(16);
});

it.each([-1, 1])(
  'keeps an unfinished spin heading in direction %i without throwing the rider',
  (direction) => {
    const r = createRacer(track, 0);
    r.vz = 20;
    r.yaw = 0;
    Object.assign(r.air, { armed: true, yaw: direction * (2 * Math.PI - 0.4) });
    landAerial(r, -6);
    expect(r.recovery.phase).toBe('riding');
    expect(r.yaw).toBeCloseTo(-direction * 0.4);
    expect(r.vx).toBe(0);
    expect(r.vz).toBeGreaterThan(16);
  },
);

it('still ejects an upside-down landing', () => {
  const r = createRacer(track, 0);
  Object.assign(r.air, { armed: true, pitch: Math.PI });
  landAerial(r, -4);
  expect(r.recovery.phase).toBe('falling');
});

it('judges pitch against the slope being landed on', () => {
  const r = createRacer(track, 0);
  Object.assign(r, { yaw: 0, pitch: 1.2, vz: 0 });
  landAerial(r, -12, { slopeX: 0, slopeZ: Math.tan(1.2), velocity: 0 });
  expect(r.recovery.phase).toBe('riding');
});

it('keeps a shallow late flip attached instead of failing its incomplete animation', () => {
  const { r, phases } = jump(1.8, -4, 1);
  expect([...phases]).toEqual(['riding']);
  expect(r.recovery.crashes).toBe(0);
});
