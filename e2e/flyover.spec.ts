import { expect, test, type Page } from '@playwright/test';
import { openGame } from './open';

const state = (page: Page) => page.evaluate(() => (window as any).__vectide.state);
test('a race opens with the course, and a key goes straight to the countdown', async ({ page }) => {
  test.setTimeout(120_000);
  await openGame(page, { flyover: true });
  await page.locator('#open-setup').click();
  await page.locator('#start').click();
  await expect(page.locator('#course-intro-name')).toBeVisible();
  await expect(page.locator('#course-intro-name')).toHaveText('PALM CIRCUIT');
  await expect(page.locator('#hud')).toBeHidden();
  await expect(page.locator('#pause')).toBeHidden();
  await expect(page.locator('#countdown')).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(page.locator('#countdown')).toBeVisible();
  await expect(page.locator('#course-intro')).toBeHidden();
  await expect(page.locator('#hud')).toBeVisible();
  // The key that skipped it must not open the pause menu as well.
  await expect(page.locator('#pause-dialog')).toBeHidden();
  await page.waitForFunction(() => (window as any).__vectide.state === 'racing');
  await page.keyboard.press('Escape');
  await page.locator('#restart').click();
  await page.waitForFunction(() => (window as any).__vectide.state !== 'paused');
  expect(['countdown', 'racing']).toContain(await state(page));
});
test('left alone, it ends behind the riders and counts down by itself', async ({ page }) => {
  test.setTimeout(120_000);
  await openGame(page, { flyover: true });
  await page.locator('#open-setup').click();
  await page.locator('#start').click();
  await page.waitForFunction(() => (window as any).__vectide.state === 'flyover');
  await page.waitForFunction(() => (window as any).__vectide.state === 'countdown', undefined, {
    timeout: 60_000,
  });
  await expect(page.locator('#countdown')).toHaveText('3');
});
