import { it, expect } from 'vitest';
import { VoxelSpray } from '../src/game/spray';
import { createRacer } from '../src/game/physics';
import { TRACKS } from '../src/game/tracks';

it('emits translucent water droplets under power and clears them on restart', () => {
  const spray = new VoxelSpray(),
    racer = createRacer(TRACKS[0], 0);
  racer.vx = 25;
  spray.update(1 / 60, [racer], TRACKS[0], 0);
  expect(spray.activeCount).toBeGreaterThan(0);
  expect(spray.object.isInstancedMesh).toBe(true);
  expect(spray.object.material.transparent).toBe(true);
  expect(spray.object.material.depthWrite).toBe(false);
  spray.clear();
  expect(spray.activeCount).toBe(0);
});

it('creates a larger burst on landing and lets it settle and expire', () => {
  const spray = new VoxelSpray(),
    racer = createRacer(TRACKS[0], 0);
  racer.wet = 0;
  racer.vy = -8;
  spray.update(1 / 60, [racer], TRACKS[0], 0);
  expect(spray.activeCount).toBe(0);
  racer.wet = 1;
  spray.update(1 / 60, [racer], TRACKS[0], 1 / 60);
  expect(spray.activeCount).toBeGreaterThan(50);
  for (let i = 0; i < 180; i++) spray.update(1 / 60, [], TRACKS[0], i / 60);
  expect(spray.activeCount).toBe(0);
});

it('builds a substantially denser wake at speed instead of full spray when pulling away', () => {
  const slow = new VoxelSpray(),
    fast = new VoxelSpray(),
    track = TRACKS[0];
  const a = createRacer(track, 0),
    b = createRacer(track, 0);
  a.vx = 3;
  b.vx = 22;
  for (let i = 0; i < 30; i++) {
    slow.update(1 / 60, [a], track, i / 60);
    fast.update(1 / 60, [b], track, i / 60);
  }
  expect(slow.activeCount).toBeGreaterThan(0);
  expect(fast.activeCount).toBeGreaterThan(slow.activeCount * 5);
});
it('does not create a landing burst for a gentle surface contact', () => {
  const spray = new VoxelSpray(),
    r = createRacer(TRACKS[0], 0);
  r.wet = 0;
  r.vy = -0.2;
  spray.update(1 / 60, [r], TRACKS[0], 0);
  r.wet = 1;
  spray.update(1 / 60, [r], TRACKS[0], 1 / 60);
  expect(spray.activeCount).toBe(0);
});

it('sustains two spray fans through a hard entry and cues it just once', () => {
  const spray = new VoxelSpray();
  const track = TRACKS[0];
  const r = createRacer(track, 3);
  const entries: number[] = [];
  spray.onLanding = (id, strength) => {
    expect(id).toBe(r.id);
    entries.push(strength);
  };
  // Falling with the wave and hitting its rising face have different closing speeds.
  Object.assign(r, { wet: 0, vy: -5, yaw: 0 });
  spray.update(1 / 60, [r], track, 0, track, r.id);
  r.body.impact = 12;
  r.wet = 0.5;
  spray.update(1 / 60, [r], track, 1 / 60, track, r.id);
  const initial = spray.activeCount;
  for (let frame = 2; frame <= 12; frame++)
    spray.update(1 / 60, [r], track, frame / 60, track, r.id);
  expect(entries).toEqual([1]);
  expect(initial).toBeGreaterThan(100);
  expect(spray.activeCount).toBeGreaterThan(initial * 2);
  const matrices = spray.object.instanceMatrix.array;
  const offsets = Array.from({ length: initial }, (_, i) => matrices[16 * i + 12] - r.x);
  expect(Math.min(...offsets)).toBeLessThan(-0.9);
  expect(Math.max(...offsets)).toBeGreaterThan(0.9);
  spray.clear();
  spray.update(1 / 60, [r], track, 0);
  expect(spray.activeCount).toBe(0);
});

it('explosions spray outward and upward, settle into foam and expire within the shared pool', () => {
  const spray = new VoxelSpray(),
    track = TRACKS[0];
  spray.burst(-100, 2, -150);
  spray.update(0.1, [], track, 0);
  expect(spray.activeCount).toBe(140);
  for (let i = 0; i < 180; i++) spray.update(1 / 60, [], track, i / 60);
  expect(spray.activeCount).toBe(0);
  for (let i = 0; i < 50; i++) spray.burst(-100, 2, -150);
  spray.update(1 / 60, [], track, 0);
  expect(spray.activeCount).toBeLessThanOrEqual(4200);
  spray.clear();
  expect(spray.activeCount).toBe(0);
});

it('keeps small swimmer trails in a bounded pool and expires them without hull input', () => {
  const spray = new VoxelSpray(32),
    track = TRACKS[0];
  for (let i = 0; i < 40; i++) spray.foamTrail(-100, -150 + i, 0, 20);
  spray.update(1 / 60, [], track, 0);
  expect(spray.activeCount).toBe(32);
  expect(spray.object.instanceMatrix.count).toBe(32);
  for (let i = 0; i < 30; i++) spray.update(1 / 60, [], track, i / 60);
  expect(spray.activeCount).toBe(0);
});

it('suppresses a landing burst on dry ramps and while the rider is detached', () => {
  for (const onRamp of [true, false]) {
    const spray = new VoxelSpray();
    const racer = createRacer(TRACKS[0], 0);
    Object.assign(racer, { wet: 0, vy: -9, vx: 23 });
    spray.update(1 / 60, [racer], TRACKS[0], 0);
    racer.wet = 1;
    racer.onRamp = onRamp;
    if (!onRamp) racer.recovery.phase = 'falling';
    spray.update(1 / 60, [racer], TRACKS[0], 1 / 60);
    expect(spray.activeCount).toBe(0);
  }
});
