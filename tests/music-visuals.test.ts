import { expect, it } from 'vitest';
import { TRACKS } from '../src/game/tracks';
import { createWorld } from '../src/game/visuals';
import { createRacer } from '../src/game/physics';
import { Mesh, ShaderMaterial, LineSegments, LineBasicMaterial } from 'three';
import { MusicSpectrum } from '../src/game/spectrum';

it.each(TRACKS)(
  'keeps the continuous spectrum beyond the skyline and responsive on $name',
  (track) => {
    const world = createWorld(track);
    const trace = world.group.getObjectByName('Music spectrum') as Mesh;
    expect(trace.material).toBeInstanceOf(ShaderMaterial);
    const vertices = trace.geometry.getAttribute('position');
    let radius = Infinity;
    for (let i = 0; i < vertices.count; i++) {
      radius = Math.min(radius, Math.hypot(vertices.getX(i), vertices.getZ(i)));
    }
    // Even the furthest skyline center (220 + 1000) plus the widest mountain (250) fits inside.
    expect(radius).toBeGreaterThan(1470);
    expect(track.points.every((p) => Math.hypot(p.x, p.z) + 80 < radius)).toBe(true);
    const rider = createRacer(track, 0),
      music = new MusicSpectrum();
    const uniforms = (trace.material as ShaderMaterial).uniforms;
    music.waveform[4] = 0.75;
    music.beatStrength = 0.6;
    music.bands.low = 1;
    world.update(1, rider, music.bands, track, false, music);
    const samples = uniforms.uWave.value;
    expect(samples[4]).toBeGreaterThan(0);
    expect(samples[4]).toBeLessThan(0.75);
    expect(uniforms.uBeat.value).toBe(0.6);
    expect(uniforms.uBands.value.x).toBe(1);
    world.update(2, rider);
    expect(samples[4]).toBe(0);
    expect(uniforms.uTime.value).toBe(2);
    world.update(3, rider, music.bands, track, true, music);
    expect(uniforms.uTime.value).toBe(0);
    expect(uniforms.uBeat.value).toBe(0);
    expect(uniforms.uBands.value.length()).toBe(0);
    expect(samples[4]).toBe(0);
    world.dispose();
  },
);

it('pulses the authored rock outlines after batching', () => {
  const world = createWorld(TRACKS[2]),
    rider = createRacer(TRACKS[2], 0);
  const materials: LineBasicMaterial[] = [];
  world.group.traverse((o) => {
    if (
      o instanceof LineSegments &&
      o.material instanceof LineBasicMaterial &&
      !o.material.toneMapped
    )
      materials.push(o.material);
  });
  expect(materials.length).toBeGreaterThan(0);
  world.update(0, rider, { low: 0, mid: 0, high: 0 });
  const quiet = materials.map((m) => m.opacity);
  world.update(1, rider, { low: 1, mid: 1, high: 1 });
  materials.forEach((m, i) => {
    expect(m.opacity).toBeGreaterThan(quiet[i]);
  });
  world.dispose();
});
