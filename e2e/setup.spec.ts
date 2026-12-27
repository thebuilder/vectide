import { test, expect } from '@playwright/test';
import { openGame } from './open';
test('metadata, fixed soundtrack, difficulty toggle, and GO countdown', async ({ page }) => {
  await openGame(page);
  await page.locator('#open-setup').click();
  await expect(page.locator('link[rel=canonical]')).toHaveAttribute(
    'href',
    'https://vectide.thebuilder.dk/',
  );
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
    'content',
    'https://vectide.thebuilder.dk/og.png',
  );
  const image = await page.request.get('/og.png');
  expect(image.ok()).toBe(true);
  const data = await image.body();
  expect(data.readUInt32BE(16)).toBe(1672);
  expect(data.readUInt32BE(20)).toBe(940);
  await page.getByRole('radio', { name: 'Expert', exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Expert', exact: true })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await expect(page.locator('.song-picker')).toHaveCount(0);
  await page.locator('#start').click();
  await expect(page.locator('#countdown')).toHaveText('3');
  await expect(page.locator('#countdown')).toHaveText('2');
  await expect(page.locator('#countdown')).toHaveText('1');
  await expect(page.locator('#countdown')).toHaveText('GO!');
  await expect(page.locator('#countdown')).toBeHidden();
});

test('menu replaces the title in place and retains selections through back navigation', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openGame(page);
  await expect(page.locator('#menu-home')).toBeVisible();
  await expect(page.locator('#race-setup')).toBeHidden();
  await expect(page.locator('#race-setup')).toHaveJSProperty('inert', true);
  await page.locator('#open-setup').click();
  await expect(page.locator('#menu-home')).toBeHidden();
  await expect(page.locator('#race-setup')).toBeVisible();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await expect(page.locator('#race-setup #course [data-checked]')).toBeFocused();
  await page.locator('#course [value="2"]').click();
  await page.locator('#mode [value="trial"]').click();
  await page.locator('#difficulty [value="expert"]').click();
  await page.locator('#setup-back').click();
  await expect(page.locator('#open-setup')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#course [value="2"]')).toBeFocused();
  await expect(page.locator('#mode [value="trial"]')).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('#difficulty [value="expert"]')).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await expect(page.locator('#start')).toHaveText('START TIME TRIAL');
  await page.keyboard.press('Escape');
  await expect(page.locator('#open-setup')).toBeFocused();
  expect(
    await page
      .locator('.menu-screen')
      .first()
      .evaluate((el) => getComputedStyle(el).transitionDuration),
  ).toBe('0s');
});

test('pointer transitions fade and slide, reverse cleanly, and fit phones', async ({ page }) => {
  await openGame(page);
  await page.locator('#open-setup').click();
  await expect(page.locator('#menu')).toHaveAttribute('data-instant', 'false');
  const motion = await page.locator('#race-setup').evaluate((el) => ({
    properties: getComputedStyle(el).transitionProperty,
    duration: getComputedStyle(el).transitionDuration,
  }));
  expect(motion.properties).toContain('opacity');
  expect(motion.properties).toContain('transform');
  expect(motion.duration).toContain('0.28s');
  // Reverse before the first transition finishes, then enter again once the button has blinked.
  await page.locator('#setup-back').dispatchEvent('click', { detail: 1 });
  await expect(page.locator('#menu-home')).toHaveJSProperty('inert', false);
  await page.locator('#open-setup').dispatchEvent('click', { detail: 1 });
  await expect(page.locator('#menu-home')).toBeHidden();
  await expect(page.locator('#race-setup')).toHaveJSProperty('inert', false);
  await page.locator('#setup-back').click();
  await expect(page.locator('#open-setup svg')).toHaveAttribute('aria-hidden', 'true');
  for (const size of [
    { width: 320, height: 568 },
    { width: 390, height: 844 },
    { width: 844, height: 390 },
  ]) {
    await page.setViewportSize(size);
    for (const id of ['open-setup', 'host-online', 'join-online']) {
      const box = await page.locator(`#${id}`).boundingBox();
      expect(box!.y).toBeGreaterThanOrEqual(0);
      expect(box!.y + box!.height).toBeLessThanOrEqual(size.height);
      expect(box!.x + box!.width).toBeLessThanOrEqual(size.width);
    }
    expect(await page.locator('#menu-home').evaluate((el) => el.scrollTop)).toBe(0);
  }
});

test('setup keeps the start action visible on a compact phone', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openGame(page);
  await page.locator('#open-setup').click();
  const start = await page.locator('#start').boundingBox();
  const panel = await page.locator('#race-setup').boundingBox();
  expect(start!.y + start!.height).toBeLessThanOrEqual(panel!.y + panel!.height);
});

for (const size of [
  { width: 360, height: 640 },
  { width: 390, height: 844 },
  { width: 667, height: 375 },
  { width: 844, height: 390 },
])
  test(`the course stays in view above the ${size.width}px setup`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openGame(page);
    await page.locator('#open-setup').click();
    const name = page.locator('#chosen-course');
    await expect(name).toContainText('PALM CIRCUIT');
    await page.locator('#course [value="4"]').click();
    await expect(name).toContainText('ICE FLOES');
    const top = (await name.boundingBox())!.y;
    expect(top / size.height).toBeGreaterThan(0.3);
    // Nothing is cut off and nothing scrolls.
    for (const id of ['#course [value="4"]', '#rider-color button', '#mode', '#start']) {
      const box = (await page.locator(id).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(size.width);
      expect(box.y + box.height).toBeLessThanOrEqual(size.height);
    }
    await page.locator('#mode [value="cup"]').click();
    await expect(name).toHaveText('Every course');
    await page.locator('#rider-color button').click();
    const grid = (await page.locator('#rider-color .color-grid').boundingBox())!;
    expect(grid.x).toBeGreaterThanOrEqual(0);
    expect(grid.y).toBeGreaterThanOrEqual(0);
    expect(grid.x + grid.width).toBeLessThanOrEqual(size.width);
  });

test('the title carries the logo and the corner mark returns on desktop screens after it', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openGame(page);
  const logo = page.locator('.wordmark');
  await expect(page.getByRole('heading', { name: 'Vectide' })).toBeVisible();
  await expect(logo).toBeHidden();
  const artwork = logo.locator('img');
  await artwork.evaluate((image: HTMLImageElement) => image.decode());
  const size = await artwork.evaluate((image) => getComputedStyle(image).width);
  await expect(artwork).toHaveCSS('width', size);
  await expect(artwork).toHaveCSS('height', '28px');
  await page.locator('#open-setup').click();
  await expect(logo).toBeVisible();
  await expect(artwork).toHaveCSS('width', size);
  await page.locator('#start').click();
  await expect(artwork).toHaveCSS('width', size);
  await page.keyboard.press('Escape');
  await page.locator('#exit').click();
  await page.setViewportSize({ width: 375, height: 667 });
  await expect(logo).toBeHidden();
  await page.locator('#setup-back').click();
  await expect(page.getByRole('heading', { name: 'Vectide' })).toBeVisible();
  await expect(logo).toBeHidden();
  await page.locator('#open-setup').click();
  await expect(logo).toBeHidden();
  await page.locator('#start').click();
  await expect(logo).toBeHidden();
});

test('the main menu keeps its sound switch with the other buttons', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openGame(page);
  const menuSound = page.locator('#menu-sound');
  await expect(page.locator('#sound')).toBeHidden();
  await expect(menuSound).toHaveText('SOUND ON');
  await page.locator('#join-online').focus();
  await page.keyboard.press('ArrowDown');
  await expect(menuSound).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(menuSound).toHaveText('SOUND OFF');
  await page.keyboard.press('ArrowUp');
  await expect(page.locator('#join-online')).toBeFocused();
  await page.locator('#open-setup').click();
  await expect(menuSound).toBeHidden();
  await expect(page.locator('#sound')).toHaveAttribute('aria-pressed', 'false');
  await page.locator('#sound').click();
  await page.locator('#setup-back').click();
  await expect(menuSound).toHaveText('SOUND ON');
});

test('course cards show the best lap for the chosen mode and pickups', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    localStorage.setItem('vectide:best:v17:harbor:race-v2:pickups', '39.583');
    localStorage.setItem('vectide:best:v17:harbor:trial', '41.2');
  });
  await openGame(page);
  await page.locator('#open-setup').click();
  const line = (course: number) => page.locator(`#course [value="${course}"] small`);
  await expect(line(1)).toHaveText('Best 39.583');
  await expect(line(0)).toHaveText('Rolling waves');
  await page.locator('#mode [value="trial"]').click();
  await expect(line(1)).toHaveText('Best 41.200');
  await page.locator('#mode [value="race"]').click();
  await page.locator('#pickups-toggle').click();
  await expect(line(1)).not.toHaveText(/Best/);
});
