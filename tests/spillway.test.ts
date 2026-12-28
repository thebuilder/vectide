import { existsSync } from 'node:fs';
import { expect, it } from 'vitest';
import type { ShaderMaterial } from 'three';
import { COURSE_SHOTS } from '../scripts/course-shots';
import { courseStyle, PICKUP_COUNTS } from '../src/game/course-style';
import { createDam, damLamps, damWater } from '../src/game/dam';
import { polygonContact } from '../src/game/hull-contact';
import { Pickups, type ItemEffect } from '../src/game/pickups';
import {
  aiInput,
  angle,
  createRacer,
  stepRacer,
  updateProgress,
  type Racer,
} from '../src/game/physics';
import { sluiceOutline } from '../src/game/sluice';
import { TRACKS } from '../src/game/tracks';
import { waterHeight } from '../src/game/water';

const track = TRACKS.find((t) => t.id === 'spillway')!,
  sluice = track.sluices![0],
  dt = 1 / 120;

/** Straight at the gate and the jump before it, 80 m out, at racing speed. */
function approach(side = 0) {
  const r = createRacer(track, 0);
  Object.assign(r, {
    x: sluice.x - sluice.tx * 80,
    z: sluice.z - sluice.tz * 80 + side,
    yaw: Math.atan2(sluice.tx, sluice.tz),
    vx: sluice.tx * 26,
    vz: sluice.tz * 26,
  });
  r.y = waterHeight(r.x, r.z, 0, track);
  return r;
}
const past = (r: Racer) => (r.x - sluice.x) * sluice.tx + (r.z - sluice.z) * sluice.tz;
function rideAtGate(lean: number, seconds: number, side = 0, start = 0) {
  const r = approach(side);
  let furthest = -Infinity;
  for (let i = 0; i < seconds * 120; i++) {
    const under = lean && past(r) > -38 && past(r) < 6;
    stepRacer(
      r,
      { throttle: 1, brake: 0, steer: 0, lean: under ? lean : 0 },
      track,
      start + i * dt,
      dt,
    );
    furthest = Math.max(furthest, past(r));
  }
  return { r, furthest };
}

it('stops a craft that rides at the sluice on the surface', () => {
  for (const start of [0, 3, 11]) {
    const { furthest, r } = rideAtGate(0, 6, 0, start);
    expect(furthest).toBeLessThan(0);
    expect([r.x, r.y, r.z, r.vx, r.vz].every(Number.isFinite)).toBe(true);
  }
});

it('lets a craft that dives pass below the sluice', () => {
  for (const start of [0, 3, 11])
    for (const side of [-4, 0, 4]) {
      const { furthest, r } = rideAtGate(-1, 5, side, start);
      expect(furthest, `from ${start} s, ${side} m off center`).toBeGreaterThan(12);
      expect(r.recovery.crashes).toBe(0);
    }
});

it('leaves no gap between the sluice and the walls it hangs in', () => {
  const outline = sluiceOutline({ ...sluice, width: sluice.width + 0.2 });
  const touching = track.land.filter((land) => polygonContact(outline, land.outline));
  expect(touching.map((land) => land.name).sort()).toEqual([
    'Training wall north',
    'Training wall south',
  ]);
});

it('stops torpedoes at the sluice', () => {
  const items = new Pickups(track, true);
  const effect: ItemEffect = {
    id: 1,
    kind: 1,
    owner: 0,
    x: sluice.x - sluice.tx * 12,
    z: sluice.z,
    yaw: Math.atan2(sluice.tx, sluice.tz),
    age: 0,
    hit: 0,
  };
  items.state.effects.push(effect);
  items.step(0.7, 0.7, []);
  expect(effect.kind).toBe(4);
  expect((effect.x - sluice.x) * sluice.tx).toBeLessThan(0);
});

/** Seconds from the Outflow gate to the finish, by one way or the other. */
function lastSector(dive: boolean) {
  const r = createRacer(track, 0),
    path = [
      [153, 20],
      [156, 60],
      [150, 86],
      [136, 102],
      [116, 106],
      [70, 106],
      [44, 104],
      [18, 88],
      [4, 60],
      [0, 20],
      [0, -20],
    ];
  let point = 0,
    from = 0;
  for (let time = 0; time < 120; time += dt) {
    const before = { x: r.x, z: r.z },
      gate = r.nextGate;
    let input = aiInput(r, track, [r], 'expert');
    if (dive && r.passed > 4) {
      while (point < path.length - 1 && Math.hypot(path[point][0] - r.x, path[point][1] - r.z) < 10)
        point++;
      const turn = angle(Math.atan2(path[point][0] - r.x, path[point][1] - r.z) - r.yaw),
        under = r.x < 113 && r.x > 68;
      input = {
        throttle: 1,
        brake: !under && Math.abs(turn) > 1 ? 0.5 : 0,
        steer: Math.max(-1, Math.min(1, turn * 2.4)),
        lean: under ? -1 : 0,
      };
    }
    stepRacer(r, input, track, time, dt);
    updateProgress(r, before, track, time, 1);
    if (gate === 4 && r.nextGate === 5) from = time;
    if (r.finished) return { seconds: time - from, r };
  }
  throw new Error('never finished');
}

it('counts the lap through the sluice, and makes it worth a second or two', () => {
  const around = lastSector(false),
    under = lastSector(true);
  expect(under.r.laps).toHaveLength(1);
  expect(under.r.recovery.crashes).toBe(0);
  const saved = around.seconds - under.seconds;
  expect(saved).toBeGreaterThan(0.8);
  expect(saved).toBeLessThan(3);
});

it('gives every course a complete style, a song and both card pictures', () => {
  const songs = new Set<string>();
  for (const { id } of TRACKS) {
    const style = courseStyle(id);
    expect(existsSync(`public${style.song.url}`), id).toBe(true);
    expect(style.showpieces.length, id).toBeGreaterThan(0);
    expect(style.pickups.rows, id).toHaveLength(5);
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
