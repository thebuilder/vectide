import type { Page } from '@playwright/test';

/** Opens the game and passes the title, as a player would. This also turns sound on. */
export async function openGame(page: Page, { flyover = false } = {}) {
  if (!flyover) await page.addInitScript(skipFlyovers);
  await page.goto('/');
  const gate = page.locator('#title-gate');
  // A mouse click on a phone would switch the game to keyboard hints.
  if (await page.evaluate(() => matchMedia('(pointer: coarse)').matches)) await gate.tap();
  else await gate.click();
}

/** Presses through the view of the course before each race, like a player in a hurry. */
function skipFlyovers() {
  const pointerType = matchMedia('(pointer: coarse)').matches ? 'touch' : 'mouse';
  setInterval(() => {
    if (document.body?.classList.contains('flying'))
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType }));
  }, 50);
}
