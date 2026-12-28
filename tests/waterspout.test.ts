import { expect, it } from 'vitest';
import { FOAM_LIFE, SpoutTrail } from '../src/game/waterspout';

it('leaves foam where the waterspout went, newest first, for long enough to fade', () => {
  const trail = new SpoutTrail();
  for (let t = 0; t <= 20; t += 1 / 60) trail.update(t, { x: t * 16, z: 5 });
  const [head, ...past] = trail.points;
  expect(head.x).toBeCloseTo(320, 0);
  expect(head.z).toBe(0);
  let age = 0;
  for (const p of past) {
    expect(p.z).toBeGreaterThanOrEqual(age);
    age = p.z;
    // Each point carries the age of the place it marks.
    expect(p.x).toBeCloseTo(head.x - p.z * 16, 0);
  }
  // At top speed the foam at the end of the trail has all but gone, so its end never shows.
  expect(age).toBeGreaterThan(FOAM_LIFE * 0.75);
});
it('starts clean after a restart, and leaves none while it stands still', () => {
  const trail = new SpoutTrail();
  for (let t = 0; t <= 5; t += 0.1) trail.update(t, { x: t * 10, z: 0 });
  trail.update(0, { x: 200, z: 200 });
  expect(trail.points.every((p) => p.x === 200 && p.y === 200 && p.z === 0)).toBe(true);
  for (let t = 0; t <= 30; t += 0.1) trail.update(t, { x: 200, z: 200 });
  expect(trail.points.every((p) => p.x === 200)).toBe(true);
});
