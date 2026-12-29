import { expect, openGame, test } from './game';

test('the keyboard leads from the title to a race, and choices survive a reload', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('vectide:best:v18:harbor:race-v2:pickups', '39.583');
  });
  await page.goto('/');
  await expect(page.locator('.title-prompt')).toHaveText('PRESS ANY KEY');
  await expect(page.locator('#open-setup')).toBeHidden();
  await page.keyboard.press('k');
  await expect(page.locator('#open-setup')).toBeFocused();
  // Sound may only start after a press. The recordings follow.
  const audio = () =>
    page.evaluate(() => {
      const { audio } = (window as any).__testEngine;
      return `${audio.context?.state} ${audio.status.samples}`;
    });
  await expect.poll(audio, { timeout: 15_000 }).toBe('running 15');
  await page.keyboard.press('Enter');
  await expect(page.locator('#menu-home')).toBeHidden();
  await expect(page.locator('#course [value="0"]')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await expect(page.locator('#course [value="1"]')).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('#course [value="1"] .course-best')).toHaveText('Best 39.583');
  await page.locator('#difficulty [value="easy"]').click();
  await page.locator('#rider-color button').click();
  await page.locator('#rider-color [value="3"]').click();
  await page.keyboard.press('Escape');
  await expect(page.locator('#open-setup')).toBeFocused();

  await page.reload();
  await page.keyboard.press('k');
  await page.locator('#open-setup').click();
  await expect(page.locator('#rider-color button')).toHaveText('Violet');
  await page.locator('#start').focus();
  await page.keyboard.press('Enter');
  // The race opens with a view of the course. A key skips it, and does nothing else.
  await expect(page.locator('#course-intro-name')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#countdown')).toBeVisible();
  await expect(page.locator('#pause-dialog')).toBeHidden();
  const race = await page.evaluate(() => {
    const e = (window as any).__testEngine;
    return { color: e.riderColor, difficulty: e.difficulty };
  });
  expect(race).toEqual({ color: 3, difficulty: 'easy' });
});

test('title and setup fit phones, standing and lying down', async ({ page }) => {
  await openGame(page);
  const sizes = [
    { width: 320, height: 568 },
    { width: 390, height: 844 },
    { width: 667, height: 375 },
    { width: 844, height: 390 },
  ];
  const fits = async (selectors: string[]) => {
    for (const size of sizes) {
      await page.setViewportSize(size);
      for (const selector of selectors) {
        const box = (await page.locator(selector).boundingBox())!;
        const label = `${selector} at ${size.width}`;
        expect(box.x, label).toBeGreaterThanOrEqual(0);
        expect(box.y, label).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width, label).toBeLessThanOrEqual(size.width);
        expect(box.y + box.height, label).toBeLessThanOrEqual(size.height);
      }
    }
  };
  await fits(['#open-setup', '#learn', '#host-online', '#join-online']);
  await page.locator('#open-setup').click();
  await fits(['#course [value="5"]', '#rider-color button', '#mode', '#start']);
});

test('the riding school steps through its lessons and leads to a course', async ({ page }) => {
  await openGame(page);
  await page.getByRole('button', { name: 'LEARN TO RIDE' }).click();
  const card = page.getByRole('region', { name: 'Riding school' });
  for (const name of [
    'Steer',
    'Drift',
    'Big air',
    'Backflip',
    'Dive',
    'Slipstream',
    'Pickups',
    'Start boost',
  ]) {
    await expect(card.getByRole('heading', { name })).toBeVisible();
    await page.locator('#school-skip').click();
  }
  await page.getByRole('button', { name: 'PICK A COURSE' }).click();
  await expect(page.locator('#race-setup')).toBeVisible();
});
