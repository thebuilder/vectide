import { test, expect, type Page } from '@playwright/test';
import { openGame } from './open';

async function openSetup(page: Page) {
  await page.route('**/src/main.ts*', async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      body: (await response.text()) + '\nwindow.__testEngine = engine;',
    });
  });
  await openGame(page);
  await page.locator('#open-setup').click();
}
const course = (page: Page) => page.evaluate(() => (window as any).__testEngine.track.id);

test('a prepared course draws itself in without compiling a shader', async ({ page }) => {
  test.setTimeout(90000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await openSetup(page);
  await page.waitForFunction(() => (window as any).__testEngine.courses.drawings.size === 6, null, {
    timeout: 60000,
  });
  const programs = () =>
    page.evaluate(() =>
      (window as any).__testEngine.renderer.info.programs.map((p: { id: number }) => p.id),
    );
  const before = await programs();
  for (const [index, id] of [
    [1, 'harbor'],
    [2, 'storm'],
    [3, 'spillway'],
    [4, 'floes'],
    [5, 'estuary'],
    [0, 'palms'],
  ] as const) {
    await page.locator(`#course [value="${index}"]`).click();
    await page.waitForFunction(
      (id) => {
        const e = (window as any).__testEngine;
        return e.track.id === id && e.scan?.active;
      },
      id,
      { timeout: 15000 },
    );
    await expect(page.locator('.setup-scroll')).toBeVisible();
    await page.waitForFunction(() => !(window as any).__testEngine.scan.active, null, {
      timeout: 15000,
    });
  }
  expect(await programs()).toEqual(before);
  expect(errors).toEqual([]);
});

test('START does not wait for the course to be prepared', async ({ page }) => {
  await openSetup(page);
  await page.evaluate(() => ((window as any).__testEngine.courses.step = () => {}));
  await page.locator('#course [value="2"]').click();
  await page.locator('#start').click();
  await expect(page.locator('#countdown')).toBeVisible();
  expect(await course(page)).toBe('storm');
});

test('reduced motion changes the course without the drawing', async ({ page }) => {
  test.setTimeout(60000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openSetup(page);
  await page.locator('#course [value="1"]').click();
  await expect.poll(() => course(page), { timeout: 40000 }).toBe('harbor');
  expect(await page.evaluate(() => (window as any).__testEngine.scan.active)).toBe(false);
});
