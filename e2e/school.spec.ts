import { test, expect } from '@playwright/test';
import { openGame } from './open';

test('the riding school starts from the menu, skips step by step, and leads to a course', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openGame(page);
  await page.getByRole('button', { name: 'LEARN TO RIDE' }).click();
  const card = page.getByRole('region', { name: 'Riding school' });
  await expect(card.getByRole('heading', { name: 'Steer' })).toBeVisible();
  await expect(card.locator('kbd').first()).toHaveText('W');
  await expect(page.locator('.race-top')).toBeHidden();
  await page.waitForFunction(() => (window as any).__vectide.state === 'racing');
  await page.locator('#school-skip').click();
  await expect(card.getByRole('heading', { name: 'Drift' })).toBeVisible();
  // The pause menu offers the same skip, then carries on riding.
  await page.locator('#pause').click();
  await expect(card).toBeHidden();
  await page.getByRole('button', { name: 'SKIP THIS STEP' }).click();
  await expect(card.getByRole('heading', { name: 'Big air' })).toBeVisible();
  for (const name of ['Backflip', 'Dive', 'Slipstream', 'Pickups', 'Start boost']) {
    await page.locator('#school-skip').click();
    await expect(card.getByRole('heading', { name })).toBeVisible();
  }
  await expect(page.locator('#countdown')).toBeVisible();
  await page.locator('#school-skip').click();
  await expect(page.getByRole('heading', { name: 'Ready to race' })).toBeVisible();
  await page.getByRole('button', { name: 'PICK A COURSE' }).click();
  await expect(page.locator('#race-setup')).toBeVisible();
  await page.locator('#start').click();
  await expect(page.locator('#countdown')).toBeVisible();
  await expect(card).toBeHidden();
  expect(await page.evaluate(() => (window as any).__vectide.track.id)).toBe('palms');
  expect(await page.evaluate(() => (window as any).__vectide.racers.length)).toBe(6);
  await page.locator('#pause').click();
  await expect(page.locator('#restart')).toHaveText('RESTART RACE');
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 375, height: 553 }, isMobile: true, hasTouch: true });
  test('the school names the buttons on screen and leaves them in reach', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openGame(page);
    await page.locator('#learn').tap();
    await expect(page.locator('#school-cue')).toContainText('STICK');
    await expect(page.locator('#school-card')).toBeInViewport({ ratio: 1 });
    const card = (await page.locator('#school-card').boundingBox())!;
    for (const id of ['#pause', '[data-touch-key="stick"]', '[data-touch-key="brake"]']) {
      const box = (await page.locator(id).boundingBox())!;
      expect(box.y + box.height <= card.y || box.y >= card.y + card.height).toBe(true);
    }
    await page.locator('#pause').tap();
    await page.getByRole('button', { name: 'BACK TO MENU' }).tap();
    await expect(page.locator('#learn')).toBeVisible();
  });
});
