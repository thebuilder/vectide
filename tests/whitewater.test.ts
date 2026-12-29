import { expect, it } from 'vitest';
import { MAX_SPLASHES, SPLASH_LIFE, Whitewater } from '../src/game/whitewater';

it('keeps the newest splashes, lets them fade and starts every race with clean water', () => {
  const water = new Whitewater();
  expect(water.swimmers.every((s) => s.w === 0)).toBe(true);
  water.update(10);
  for (let i = 0; i < MAX_SPLASHES + 5; i++) water.add(i, 0, 1);
  water.update(11);
  expect(water.count.value).toBe(MAX_SPLASHES);
  expect(water.points[0].toArray()).toEqual([MAX_SPLASHES + 4, 0, 1, 1]);
  water.add(50, 0, 3);
  water.update(10 + SPLASH_LIFE);
  expect(water.count.value).toBe(1);
  expect(water.points[0].x).toBe(50);
  water.update(0);
  expect(water.count.value).toBe(0);
});
