import { expect, it } from 'vitest';
import { createShoreField, shoreDistance, shoreWall, coastalHeight } from '../src/game/shore';
import { TRACKS } from '../src/game/tracks';
import { vertexHeight, waterHeight } from '../src/game/water';
import { Pickups } from '../src/game/pickups';
import { PRACTICE } from '../src/multiplayer/practice';

it('samples a signed shoreline field and leaves the offshore sea unchanged', () => {
  const field = createShoreField([
    {
      name: 'test',
      kind: 'island',
      x: 0,
      z: 0,
      height: 3,
      outline: [
        { x: -20, z: -20 },
        { x: 20, z: -20 },
        { x: 20, z: 20 },
        { x: -20, z: 20 },
      ],
    },
  ])!;
  expect(shoreDistance(0, 0, field)).toBe(-20);
  expect(shoreDistance(20, 0, field)).toBe(0);
  expect(shoreDistance(25, 0, field)).toBe(5);
  expect(shoreDistance(400, 0, field)).toBe(32);
  for (let t = 0; t < 10; t += 0.13) {
    expect(coastalHeight(8, 0, t)).toBeLessThanOrEqual(0);
    expect(coastalHeight(8, 2, t)).toBeLessThan(0.33);
    expect(coastalHeight(8, 32, t)).toBe(8);
  }
});

it.each(TRACKS)('keeps water beneath the dry bank through changing swell on $name', (track) => {
  for (const land of track.land)
    for (let i = 0; i < land.outline.length; i++) {
      const a = land.outline[i],
        b = land.outline[(i + 1) % land.outline.length];
      for (const fraction of [0, 0.25, 0.5, 0.75]) {
        const x = a.x + (b.x - a.x) * fraction,
          z = a.z + (b.z - a.z) * fraction;
        for (let time = 0; time < 12; time += 0.31)
          expect(waterHeight(x, z, time, track)).toBeLessThan(0.45);
      }
    }
});

it('carries the coast into item physics but removes it from open-water practice', () => {
  expect(new Pickups(TRACKS[0], true).surface.shore).toBe(TRACKS[0].shore);
  expect(PRACTICE.shore).toBeUndefined();
  const shore = TRACKS[0].land[0];
  const surface = { ...TRACKS[0], pulses: [{ kind: 4, x: shore.x, z: shore.z, yaw: 0, age: 0.1 }] };
  expect(vertexHeight(shore.x, shore.z, 0, surface)).toBeLessThanOrEqual(0);
});

it('gives beaches breakers that differ along the shore, and dock walls none that travel', () => {
  const at = (x: number, distance: number, time: number, wall: number) =>
    coastalHeight(0, distance, time, 1, { x, z: 0, wall });
  // Along one stretch of beach the crests arrive at different times and in different strengths.
  const arrivals = [0, 25, 50, 75].map((x) => {
    let best = 0,
      height = -1;
    for (let t = 0; t < 3; t += 0.05)
      if (at(x, 8, t, 0) > height) {
        height = at(x, 8, t, 0);
        best = t;
      }
    return best;
  });
  expect(new Set(arrivals.map((t) => t.toFixed(1))).size).toBeGreaterThan(2);
  // A travelling wave looks the same a moment later and closer in. Slop at a wall does not.
  const follows = (wall: number) => {
    let error = 0;
    for (let t = 0; t < 6; t += 0.1)
      error += Math.abs(at(5, 9, t, wall) - at(5, 7, t + (2 * 0.52) / 2.1, wall));
    return error;
  };
  let slop = 0;
  for (let t = 0; t < 6; t += 0.1) slop = Math.max(slop, Math.abs(at(5, 3, t, 1)));
  expect(follows(0)).toBeLessThan(2);
  expect(slop).toBeGreaterThan(0.05);
  expect(slop).toBeLessThan(0.21);
});

it('knows which shores are docks', () => {
  const port = TRACKS[1];
  const beside = (kind: string) => {
    const land = port.land.find((l) => l.kind === kind)!;
    return shoreWall(land.x, land.z, port.shore);
  };
  expect(beside('dock')).toBeGreaterThan(0.9);
  const palm = TRACKS[0].land.find((l) => l.kind === 'island')!;
  expect(shoreWall(palm.x, palm.z, TRACKS[0].shore)).toBeLessThan(0.1);
});
