import { expect, test, type Page } from '@playwright/test';
import { openGame } from './open';

const exposeAudio = (page: Page) =>
  page.route('**/src/main.ts*', async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      body: (await response.text()) + '\nwindow.__testEngine = engine;',
    });
  });
const running = (page: Page) =>
  page.evaluate(() => (window as any).__testEngine.audio.context?.state === 'running');

test('any key passes the title and starts sound', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await exposeAudio(page);
  await page.goto('/');
  await expect(page.locator('.title-prompt')).toHaveText('PRESS ANY KEY');
  await expect(page.locator('#open-setup')).toBeHidden();
  // Browser keys stay with the browser.
  await page.keyboard.press('Escape');
  await expect(page.locator('#title-gate')).toBeVisible();
  expect(await running(page)).toBe(false);
  await page.keyboard.press('k');
  await expect(page.locator('#title-gate')).toBeHidden();
  await expect(page.locator('#open-setup')).toBeFocused();
  await expect.poll(() => running(page)).toBe(true);
  // The recordings arrive after the first press and replace the synthesized motor.
  await expect
    .poll(() => page.evaluate(() => (window as any).__testEngine.audio.status.samples), {
      timeout: 15000,
    })
    .toBe(12);
});

test('Enter on the title does not also press the menu button behind it', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.keyboard.press('Enter');
  await expect(page.locator('#menu-home')).toBeVisible();
  await expect(page.locator('#race-setup')).toBeHidden();
});

test('a muted game stays muted after a reload', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await exposeAudio(page);
  await openGame(page);
  const sound = page.getByRole('button', { name: 'Sound', exact: true });
  await expect(sound).toHaveAttribute('aria-pressed', 'true');
  await sound.click();
  await expect(sound).toHaveAttribute('aria-pressed', 'false');
  await page.reload();
  await page.locator('#title-gate').click();
  await expect(sound).toHaveAttribute('aria-pressed', 'false');
  expect(await running(page)).toBe(false);
});

test('color and rivals are remembered, and the craft wears the color', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await exposeAudio(page);
  await openGame(page);
  await page.locator('#open-setup').click();
  await page.locator('#rider-color [value="3"]').click();
  await page.locator('#difficulty [value="easy"]').click();
  await page.reload();
  await page.locator('#title-gate').click();
  await page.locator('#open-setup').click();
  await expect(page.locator('#rider-color [value="3"]')).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('#difficulty [value="easy"]')).toHaveAttribute('aria-checked', 'true');
  await page.locator('#start').click();
  const { player, difficulty } = await page.evaluate(() => {
    const e = (window as any).__testEngine;
    return { player: e.riderColor, difficulty: e.difficulty };
  });
  expect(player).toBe(3);
  expect(difficulty).toBe('easy');
});
