import { expect, it } from 'vitest';
import { Vector3 } from 'three';
import { Float } from '../src/game/floats';
import { createRacer } from '../src/game/physics';
import { TRACKS, type Track } from '../src/game/tracks';
import { createWorld } from '../src/game/visuals';
import { waterHeight } from '../src/game/water';

const flat: Track = { ...TRACKS[0], wave: 0, waveZones: [], shore: undefined };
const lean = (f: Float) => Math.hypot(f.leanX, f.leanZ);
/** A craft riding north past x = `side` at 25 m/s, starting 20 m short of the float. */
const pass = (side: number, t: number) => [{ x: side, y: 0, z: -20 + t * 25, vx: 0, vz: 25 }];

it('rides the storm swell with its own weight instead of being glued to the surface', () => {
  const track = TRACKS[2],
    gate = track.gates[2],
    float = new Float(gate.x, gate.z);
  let off = 0,
    tipped = 0,
    upright = 1;
  for (let i = 0; i < 1800; i++) {
    float.update(i / 60, track, []);
    const sea = waterHeight(float.x + float.dx, float.z + float.dz, i / 60, track);
    off = Math.max(off, Math.abs(float.y - sea));
    tipped = Math.max(tipped, lean(float));
    if (i > 120) upright = Math.min(upright, lean(float));
  }
  expect(off).toBeGreaterThan(0.02);
  expect(off).toBeLessThan(0.7);
  expect(tipped).toBeGreaterThan(0.15);
  expect(tipped).toBeLessThan(0.4);
  expect(upright).toBeLessThan(0.05);
});
it('gives way to a craft that hits it, swings back past upright and comes to rest', () => {
  const float = new Float(0, 0);
  let out = 0,
    forward = 0,
    backward = 0,
    slap = 0;
  for (let i = 0; i < 60 * 25; i++) {
    float.update(i / 60, flat, pass(1.2, i / 60));
    out = Math.max(out, Math.hypot(float.dx, float.dz));
    forward = Math.max(forward, float.leanZ);
    backward = Math.min(backward, float.leanZ);
    slap = Math.max(slap, float.slap);
  }
  expect(out).toBeGreaterThan(0.5);
  expect(out).toBeLessThan(2);
  expect(forward).toBeGreaterThan(0.1);
  expect(backward).toBeLessThan(-0.03);
  expect(slap).toBeGreaterThan(0);
  expect(lean(float)).toBeLessThan(0.02);
  expect(Math.hypot(float.dx, float.dz)).toBeLessThan(0.05);
  expect(float.stir).toBeLessThan(0.05);
});
it('barely notices a craft down the middle of the gate', () => {
  const float = new Float(0, 0);
  for (let i = 0; i < 180; i++) float.update(i / 60, flat, pass(18, i / 60));
  expect(lean(float)).toBe(0);
});
it('moves the same at 30 and 144 frames a second', () => {
  const track = TRACKS[2],
    at = (fps: number) => {
      const float = new Float(track.gates[2].x, track.gates[2].z);
      for (let i = 0; i <= 8 * fps; i++) float.update(i / fps, track, []);
      return float;
    },
    slow = at(30),
    fast = at(144);
  expect(Math.abs(slow.y - fast.y)).toBeLessThan(0.12);
  expect(Math.hypot(slow.leanX - fast.leanX, slow.leanZ - fast.leanZ)).toBeLessThan(0.08);
});
it('holds still while time stands still and settles after a restart', () => {
  const float = new Float(0, 0);
  for (let i = 0; i < 60; i++) float.update(i / 60, flat, pass(1.2, i / 60 + 0.4));
  const before = structuredClone({ ...float });
  float.update(59 / 60, flat, pass(1.2, 1));
  expect({ ...float, slap: 0 }).toEqual({ ...before, slap: 0 });
  float.update(0, flat, []);
  expect([lean(float), float.dx, float.stir, float.y]).toEqual([0, 0, 0, 0]);
});
it('carries the finish arch on both floats and keeps every mast upright with reduced motion', () => {
  const track = TRACKS[2],
    world = createWorld(track),
    player = createRacer(track, 0),
    [gate] = world.gates,
    up = new Vector3();
  const buoys = gate.children.filter((child) => child.name === 'buoy'),
    arch = gate.getObjectByName('arch')!;
  let rolled = 0;
  for (let i = 0; i < 240; i++) {
    world.update(i / 60, player, undefined, track, false);
    rolled = Math.max(rolled, 1 - up.set(0, 1, 0).applyQuaternion(arch.quaternion).y);
    // The legs meet the floats: each end of the arch sits at the height of its buoy.
    for (const buoy of buoys) {
      const foot = buoy.position
        .clone()
        .sub(arch.position)
        .applyQuaternion(arch.quaternion.clone().invert());
      expect(Math.abs(foot.y)).toBeLessThan(0.15);
    }
  }
  expect(rolled).toBeGreaterThan(0.0001);
  world.update(4.1, player, undefined, track, true);
  for (const buoy of world.gates[1].children.filter((child) => child.name === 'buoy'))
    expect(up.set(0, 1, 0).applyQuaternion(buoy.quaternion).y).toBeCloseTo(1);
  world.dispose();
});
