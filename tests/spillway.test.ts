import { existsSync } from 'node:fs';
import { expect, it } from 'vitest';
import type { ShaderMaterial } from 'three';
import { COURSE_SHOTS } from '../scripts/course-shots';
import { courseStyle, PICKUP_COUNTS } from '../src/game/course-style';
import { createDam, damLamps, damWater } from '../src/game/dam';
import { polygonContact } from '../src/game/hull-contact';
import { Pickups } from '../src/game/pickups';
import { waterHeight } from '../src/game/water';
import { TRACKS } from '../src/game/tracks';

const track = TRACKS.find((t) => t.id === 'spillway')!;

it('keeps ramps away from the last bend, where riders cross the channel', () => {
  const bend = track.gates.filter((gate) => /Powerhouse|Home wall/.test(gate.name!));
  expect(bend).toHaveLength(2);
  for (const ramp of track.ramps)
    for (const gate of bend)
      expect(Math.hypot(ramp.x - gate.x, ramp.z - gate.z)).toBeGreaterThan(100);
});

it('stirs the water up below the falls and leaves the steps alone', () => {
  const roughness = (x: number, z: number) => {
    let sum = 0;
    for (let i = 0; i < 200; i++) sum += waterHeight(x, z, i * 0.17, track) ** 2;
    return Math.sqrt(sum / 200);
  };
  const riding = roughness(75, -456);
  expect(roughness(75, -478)).toBeGreaterThan(riding);
  expect(riding).toBeGreaterThan(roughness(0, -200) * 2);
});

it('gives every course a complete style, a song and both card pictures', () => {
  const songs = new Set<string>();
  for (const { id } of TRACKS) {
    const style = courseStyle(id);
    expect(existsSync(`public${style.song.url}`), id).toBe(true);
    expect(style.showpieces.length, id).toBeGreaterThan(0);
    expect(style.pickups.rows.length, id).toBeGreaterThanOrEqual(5);
    songs.add(style.song.url);
    expect(COURSE_SHOTS, 'scripts/course-shots.ts').toHaveProperty(id);
    for (const picture of [id, `${id}-lines`])
      expect(existsSync(`public/courses/${picture}.webp`), `${picture}, run pnpm pictures`).toBe(
        true,
      );
  }
  expect(songs.size).toBe(TRACKS.length);
  expect(PICKUP_COUNTS).toContain(new Pickups(track, true).boxes.length);
});

it('stands every lamp on a wall, lighting water', () => {
  const lamps = damLamps(track),
    field = track.shore!,
    cells = damWater(track, field);
  const water = (x: number, z: number) => {
    const column = Math.round((x - field.x) / field.spacing),
      row = Math.round((z - field.z) / field.spacing),
      at = (row * field.width + column) * 2;
    return { light: cells[at], froth: cells[at + 1] };
  };
  expect(lamps.length).toBeGreaterThan(20);
  for (const lamp of lamps) {
    const spot = (distance: number) => {
      const x = lamp.x + lamp.nx * distance,
        z = lamp.z + lamp.nz * distance;
      return track.land.some((land) =>
        polygonContact(
          [
            { x: x - 0.1, z: z - 0.1 },
            { x: x + 0.1, z: z - 0.1 },
            { x: x + 0.1, z: z + 0.1 },
            { x: x - 0.1, z: z + 0.1 },
          ],
          land.outline,
        ),
      );
    };
    expect(spot(-0.8)).toBe(true);
    expect(spot(3)).toBe(false);
    expect(water(lamp.x + lamp.nx * 5, lamp.z + lamp.nz * 5).light).toBeGreaterThan(0.9);
  }
  expect(water(62, -480).froth).toBeGreaterThan(0.7);
  expect(water(0, 0).froth).toBeLessThan(0.05);
});

it('slows the falls down for reduced motion', () => {
  const dam = createDam(track),
    falls = dam.group.getObjectByName('falls') as unknown as { material: ShaderMaterial };
  dam.update(10, false);
  const usual = falls.material.uniforms.uTime.value;
  dam.update(10, true);
  expect(falls.material.uniforms.uTime.value).toBeLessThan(usual / 2);
});
