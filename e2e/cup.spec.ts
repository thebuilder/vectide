import { test, expect } from '@playwright/test';
import { openGame } from './open';

test('a cup rides every course in turn and ends on the final standings', async ({ page }) => {
  test.setTimeout(120000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/src/main.ts*', async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      body: (await response.text()) + '\nwindow.__testEngine = engine;',
    });
  });
  await openGame(page);
  await page.locator('#open-setup').click();
  await page.locator('#mode [value="cup"]').click();
  await expect(page.locator('#start')).toHaveAccessibleName('START CUP');
  await page.locator('#start').click();
  for (const [round, id] of [
    'palms',
    'harbor',
    'storm',
    'spillway',
    'floes',
    'estuary',
  ].entries()) {
    await page.waitForFunction((id) => {
      const s = (window as any).__vectide;
      return s.track.id === id && s.state === 'racing';
    }, id);
    // Everyone is over the line, with the player first.
    await page.evaluate(() => {
      const e = (window as any).__testEngine;
      for (const r of e.racers)
        Object.assign(r, { laps: [50, 50, 50], finished: true, finishTime: 150 + r.id });
    });
    await expect(page.locator('#results')).toBeVisible();
    await expect(page.locator('#race-results li').first()).toContainText('10');
    if (round < 5) await expect(page.locator('#again')).toContainText('NEXT');
    await page.locator('#again').click();
  }
  await expect(page.locator('#race-results li')).toHaveCount(6);
  await expect(page.locator('#race-results li').first()).toContainText('60');
});
