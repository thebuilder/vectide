import { expect, test } from '@playwright/test';
test('renders low islands, grounded palms and moving coastal surf without errors', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto('/e2e/fixtures/coast.html');
  await page.waitForFunction(() => typeof (window as any).inspectCoast === 'function');
  for (const low of [false, true]) {
    await page.evaluate((low) => (window as any).inspectCoast(0, 0, low), low);
    await page.waitForTimeout(300);
    await page.screenshot({ path: `artifacts/island-${low ? 'waterline' : 'overview'}.png` });
  }
  // Courses are kept once built, so only a second visit must not add anything.
  const visit = async () => {
    for (const index of [1, 2, 0]) {
      await page.evaluate((index) => (window as any).inspectCoast(index, 0), index);
      await page.waitForTimeout(300);
    }
  };
  await visit();
  const memory = await page.evaluate(() => {
    const e = (window as any).demo;
    return {
      textures: e.renderer.info.memory.textures,
    };
  });
  await visit();
  await visit();
  const after = await page.evaluate(() => {
    const e = (window as any).demo;
    return {
      textures: e.renderer.info.memory.textures,
    };
  });
  // Slow devices drop the multisampled targets on the way, so this may fall but not rise.
  expect(after.textures).toBeLessThanOrEqual(memory.textures);
  expect(errors).toEqual([]);
});
