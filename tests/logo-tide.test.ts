import { expect, it } from 'vitest';
import { tide, waterline } from '../src/logo-tide';

it('fills every letter from empty to full, and ends on the straight lines of the logo', () => {
  for (let x = 0; x <= 570; x += 5)
    for (const back of [false, true]) {
      // The logo is 99 high, and down is up in a picture.
      expect(tide(x, 0, back)).toBeGreaterThan(99);
      expect(tide(x, 3.5, back)).toBeLessThan(0);
    }
  expect(Math.max(...[0, 20, 40, 60].map((x) => Math.abs(waterline(x, 1))))).toBeGreaterThan(3);
  for (let x = 0; x <= 102; x += 6) expect(waterline(x, 3.5)).toBeCloseTo(0);
});
