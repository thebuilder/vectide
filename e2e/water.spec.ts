import { expect, test } from './game';

/** Riders float on heights the physics calculates. The graphics card has to draw the same sea. */
test('the drawn water is as high as the physics says it is', async ({ page }) => {
  await page.goto('/e2e/fixtures/water.html');
  await expect
    .poll(() => page.evaluate(() => typeof (window as any).compareHeights))
    .toBe('function');
  const worst = await page.evaluate(() => {
    const w = window as any,
      land = w.demo.track.land[0],
      difference = (samples: { cpu: number; gpu: number }[]) =>
        Math.max(...samples.map((s) => Math.abs(s.cpu - s.gpu)));
    const shore: number[][] = [];
    for (const p of land.outline)
      for (const scale of [0.8, 1, 1.08, 1.3, 1.8])
        shore.push([land.x + (p.x - land.x) * scale, land.z + (p.z - land.z) * scale]);
    return {
      shore: [0, 1.3, 3.7, 7.2].map((time) => difference(w.compareHeights(shore, time))),
      weapons: [1, 2, 3, 4, 5, 6].map((kind) => {
        w.showPulse(kind);
        return difference(w.compareHeights());
      }),
    };
  });
  for (const difference of [...worst.shore, ...worst.weapons])
    expect(difference).toBeLessThan(0.002);
});
