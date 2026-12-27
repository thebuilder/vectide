import { test, expect } from '@playwright/test';
import { openGame } from './open';
import type { Snapshot } from '../src/game/engine';
test('intro stages the interface and releases the race', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  // Watched from inside the page, since a slow first frame can outlast the reveal.
  await page.addInitScript(() => {
    new MutationObserver(() => {
      const hero = document.querySelector('.hero.intro-stage:not(.intro-visible)');
      if (hero && document.querySelector<HTMLElement>('.home-actions')?.inert)
        (window as any).__staged = true;
    }).observe(document, { subtree: true, childList: true, attributes: true });
  });
  await openGame(page);
  expect(await page.evaluate(() => (window as any).__staged)).toBe(true);
  await expect(page.locator('.home-actions')).toHaveJSProperty('inert', false);
  await expect(page.locator('.hero')).toHaveClass(/intro-visible/);
  await page.locator('#open-setup').click();
  await page.locator('#start').click();
  await expect(page.locator('#countdown')).toBeVisible();
  // Leaving the offshore title scene must restore the actual race grid.
  const grid = await page.evaluate(() => {
    const { player, track } = (window as unknown as { __vectide: Snapshot }).__vectide;
    const gate = track.gates[0];
    return {
      distance: Math.hypot(player.x - gate.x, player.z - gate.z),
      alignment: Math.sin(player.yaw) * gate.tx + Math.cos(player.yaw) * gate.tz,
    };
  });
  // The player starts from the back of the grid, 40 m behind the line.
  expect(grid.distance).toBeLessThan(45);
  expect(grid.alignment).toBeGreaterThan(0.99);
  expect(
    await page.evaluate(
      () =>
        (window as unknown as { __vectide: { intro: { active: boolean; cages: number } } })
          .__vectide.intro,
    ),
  ).toMatchObject({ active: false, cages: 0 });
  expect(errors).toEqual([]);
});
test('reduced motion shows the complete menu immediately', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openGame(page);
  await expect(page.locator('.home-actions')).toHaveJSProperty('inert', false);
  expect(
    await page.evaluate(
      () =>
        (window as unknown as { __vectide: { intro: { active: boolean; cages: number } } })
          .__vectide.intro,
    ),
  ).toMatchObject({ active: false, cages: 0 });
});
