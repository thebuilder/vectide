import { expect, openGame, test, type Page } from './game';

const race = (page: Page) =>
  page.evaluate(() => {
    const { state, track, racers, player } = (window as any).__vectide;
    return {
      state,
      course: track.id,
      riders: racers.length,
      slot: player.id,
      speeds: racers.map((r: { vx: number; vz: number }) => Math.hypot(r.vx, r.vz)),
    };
  });

test('two players meet in a room, race each other and come back to it', async ({ newPage }) => {
  const [host, guest] = await Promise.all(
    [0, 1].map(async () => {
      const page = await newPage();
      await openGame(page);
      return page;
    }),
  );
  await host.getByRole('button', { name: 'HOST ONLINE', exact: true }).click();
  await expect(host.locator('#online-lobby')).toBeVisible();
  await expect(host.locator('#start-room')).toBeDisabled();
  await guest.getByRole('button', { name: 'JOIN ONLINE', exact: true }).click();
  // Names come from strangers, so they must stay text.
  await guest.getByLabel('Racer name').fill('<img src=x>');
  await guest
    .getByLabel('Room code', { exact: true })
    .fill(await host.locator('#room-code').inputValue());
  await guest.getByRole('button', { name: 'JOIN ROOM' }).click();
  await expect(host.locator('#room-count')).toHaveText('2 racers', { timeout: 15_000 });
  await expect(host.locator('#room-racers')).toContainText('<img src=x>');
  await expect(host.locator('#room-racers img')).toHaveCount(0);
  await host.locator('#room-course [value="1"]').click();
  await expect(guest.locator('#room-course [value="1"]')).toHaveAttribute('aria-checked', 'true');

  await host.locator('#start-room').click();
  for (const [slot, page] of [host, guest].entries())
    await expect
      .poll(() => race(page), { timeout: 30_000 })
      .toMatchObject({ state: 'racing', course: 'harbor', riders: 2, slot });
  await guest.keyboard.down('w');
  await expect
    .poll(async () => (await race(host)).speeds[1], { timeout: 15_000 })
    .toBeGreaterThan(4);

  await guest.keyboard.press('Escape');
  await guest.getByRole('button', { name: 'LEAVE RACE', exact: true }).click();
  await expect(host.locator('#online-race-status')).toContainText('1 disconnected');
  await host.keyboard.press('Escape');
  await host.getByRole('button', { name: 'RETURN TO LOBBY', exact: true }).click();
  await expect(host.locator('#online-lobby')).toBeVisible();
});
