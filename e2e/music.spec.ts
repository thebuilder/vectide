import { test, expect } from '@playwright/test';
import { openGame } from './open';
test('plays each fixed course soundtrack, analyses their spectrum, and mutes cleanly', async ({
  page,
}) => {
  test.setTimeout(120000);
  await openGame(page);
  await page.locator('#open-setup').click();
  const audio = () =>
    page.evaluate(
      () =>
        (
          window as unknown as {
            __vectide: {
              audio: {
                song: string;
                playing: boolean;
                time: number;
                bands: { low: number };
                error: string;
              };
            };
          }
        ).__vectide.audio,
    );
  await expect.poll(async () => (await audio()).playing).toBe(true);
  expect((await audio()).song).toBe('Before the First Credit');
  const songs = [
    'Sapphire Wake',
    'Neon Slipway',
    'Chrome Horizon',
    'Head of Water',
    'Blue Lead',
    'Daybreak Tide',
  ];
  for (const [i, song] of songs.entries()) {
    await page.locator(`#course [value="${i}"]`).click();
    expect((await audio()).song).toBe('Before the First Credit');
    await page.locator('#start').click();
    // The title song plays on until the course is ready.
    await expect.poll(async () => (await audio()).song, { timeout: 30000 }).toBe(song);
    await expect
      .poll(
        async () => {
          const s = await audio();
          return s.playing && s.time > 0.3 && s.bands.low > 0.05;
        },
        { timeout: 15000 },
      )
      .toBe(true);
    expect((await audio()).error).toBe('');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'BACK TO COURSES' }).click();
    await expect.poll(async () => (await audio()).song).toBe('Before the First Credit');
  }
  await page.locator('#sound').click();
  await expect.poll(async () => (await audio()).playing).toBe(false);
  await expect.poll(async () => (await audio()).bands.low, { timeout: 10000 }).toBeLessThan(0.01);
});
