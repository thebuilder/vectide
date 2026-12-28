import { test, expect, type Page } from '@playwright/test';
import { openGame } from './open';
import { PeerServer } from 'peer';
import type { Server } from 'node:http';
import type { Room } from '../src/multiplayer/room';
import type { Snapshot } from '../src/game/engine';

declare global {
  interface Window {
    room: Room;
    error: string;
    drive: { throttle: number; steer: number; brake: number; lean: number };
  }
}
let server: Server;
test.beforeAll(async () => {
  await new Promise<void>((resolve) => {
    PeerServer({ host: '127.0.0.1', port: 9001 }, (listener) => {
      server = listener;
      resolve();
    });
  });
});
test.afterAll(async () => {
  await new Promise<void>((resolve) => server?.close(() => resolve()));
});
const state = (page: Page) =>
  page.evaluate(() => (window as unknown as { __vectide: Snapshot }).__vectide);
async function openOnline(page: Page, action = 'HOST ONLINE') {
  await openGame(page);
  await page.getByRole('button', { name: action, exact: true }).click();
}

/** A race online opens with the flyover and the countdown, ten seconds together. */
const RACE_START = { timeout: 30_000 };
test('two rendered racers join, sync course and countdown, drive, open menu and leave', async ({
  browser,
}) => {
  const hostContext = await browser.newContext({ reducedMotion: 'reduce' });
  const guestContext = await browser.newContext({ reducedMotion: 'reduce' });
  const host = await hostContext.newPage(),
    guest = await guestContext.newPage();
  const errors: string[] = [];
  host.on('pageerror', (e) => errors.push(e.message));
  guest.on('pageerror', (e) => errors.push(e.message));
  try {
    await openOnline(host);
    await expect(host.locator('#online-lobby')).toBeVisible();
    await expect(host.locator('.lobby-heading #leave-room')).toBeVisible();
    const leaveButton = await host.locator('#leave-room').boundingBox();
    const sharePanel = await host.locator('.room-code-panel').boundingBox();
    expect(leaveButton!.x + leaveButton!.width).toBeLessThan(sharePanel!.x);
    expect(leaveButton!.y).toBe(sharePanel!.y);
    const code = await host.locator('#room-code').inputValue();
    await expect(host.getByRole('button', { name: 'START RACE', exact: true })).toBeDisabled();
    await openOnline(guest, 'JOIN ONLINE');
    await guest.getByLabel('Racer name').fill('<img src=x>');
    await guest.getByLabel('Room code', { exact: true }).fill(code);
    await guest.getByRole('button', { name: 'JOIN ROOM' }).click();
    await expect(host.locator('#room-count')).toHaveText('2 racers');
    await expect(host.locator('#room-racers')).toContainText('<img src=x>');
    await expect(host.locator('#room-racers img')).toHaveCount(0);
    await expect.poll(async () => (await state(host)).state).toBe('lobby');
    await expect.poll(async () => (await state(guest)).racers.length).toBe(2);
    await guest.getByLabel('Your name').fill('WAVE RUNNER');
    await guest.getByLabel('Your name').press('Enter');
    await guest.locator('#room-color button').click();
    await guest.getByRole('option', { name: 'Gold', exact: true }).click();
    await expect(host.locator('#room-racers')).toContainText('WAVE RUNNER');
    await expect.poll(async () => (await state(host)).racers[1].color).toBe('#ffbc57');
    await expect(guest.locator('#room-color button')).toHaveText('Gold');
    await host.getByLabel('Your name').fill('HOST');
    await host.getByLabel('Your name').press('Enter');
    await expect(guest.locator('#room-racers')).toContainText('HOST');
    await host.locator('#room-course [value="1"]').click();
    await expect(guest.locator('#room-course [value="1"]')).toHaveAttribute('aria-checked', 'true');
    await expect(guest.locator('#room-course [value="1"]')).toBeDisabled();
    await host.screenshot({ path: 'artifacts/multiplayer-lobby.png' });
    await host.getByRole('button', { name: 'START RACE', exact: true }).click();
    await expect(host.locator('#hud')).toBeVisible();
    await expect(guest.locator('#hud')).toBeVisible();
    await expect.poll(async () => (await state(guest)).state, RACE_START).toBe('racing');
    expect((await state(host)).racers).toHaveLength(2);
    expect((await state(guest)).player.id).toBe(1);
    expect((await state(guest)).track.id).toBe('harbor');
    expect(Math.abs((await state(host)).time - (await state(guest)).time)).toBeLessThan(0.3);
    await guest.bringToFront();
    await guest.keyboard.down('w');
    await expect.poll(async () => (await state(guest)).speed).toBeGreaterThan(15);
    await expect
      .poll(async () => {
        const racer = (await state(host)).racers[1];
        return Math.hypot(racer.vx, racer.vz) * 3.6;
      })
      .toBeGreaterThan(15);
    await guest.keyboard.up('w');
    await guest.keyboard.press('Escape');
    await expect(guest.locator('#pause-dialog')).toBeVisible();
    await expect(guest.locator('#pause-note')).toContainText('keeps running');
    const time = (await state(guest)).time;
    await expect.poll(async () => (await state(guest)).time).toBeGreaterThan(time + 0.15);
    await guest.getByRole('button', { name: 'RESUME' }).click();
    await guest.keyboard.press('r');
    await expect.poll(async () => (await state(host)).racers[1].recovered).toBe(true);
    await guest.screenshot({ path: 'artifacts/multiplayer-race.png' });
    await guest.keyboard.press('Escape');
    await guest.getByRole('button', { name: 'LEAVE RACE', exact: true }).click();
    await expect(guest.locator('#menu')).toBeVisible();
    await expect(host.locator('#online-race-status')).toContainText('1 disconnected');
    await host.keyboard.press('Escape');
    await host.getByRole('button', { name: 'RETURN TO LOBBY', exact: true }).click();
    // The room survives the race, and a departed guest can rejoin the same code.
    await expect(host.locator('#online-lobby')).toBeVisible();
    const next = await host.locator('#room-code').inputValue();
    expect(next).toBe(code);
    await guest.getByRole('button', { name: 'JOIN ONLINE', exact: true }).click();
    await guest.getByLabel('Room code', { exact: true }).fill(next);
    await guest.getByRole('button', { name: 'JOIN ROOM' }).click();
    await expect(host.locator('#room-count')).toHaveText('2 racers');
    await host.getByRole('button', { name: 'Leave room' }).click();
    await expect(guest.locator('#online-status')).toContainText('host');
    expect(errors).toEqual([]);
  } finally {
    await hostContext.close();
    await guestContext.close();
  }
});

test('twelve real WebRTC clients race, reject a thirteenth and late joins, and detect host loss', async ({
  browser,
}) => {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  const clients: Page[] = [];
  const errors: string[] = [];
  try {
    const host = await context.newPage();
    host.on('pageerror', (error) => errors.push(error.message));
    await openOnline(host);
    await expect(host.locator('#online-lobby')).toBeVisible();
    const code = await host.locator('#room-code').inputValue();
    for (let i = 0; i < 12; i++) {
      const page = await context.newPage();
      page.on('pageerror', (error) => errors.push(error.message));
      await page.goto('/e2e/fixtures/multiplayer.html');
      await page.waitForFunction(() => !!window.room);
      clients.push(page);
    }
    await Promise.all(
      clients.slice(0, 11).map((page, index) =>
        page.evaluate(({ code, index }) => room.open(false, `RACER ${index}`, code), {
          code,
          index,
        }),
      ),
    );
    await expect(host.locator('#room-count')).toHaveText('12 racers');
    await clients[11].evaluate((code) => room.open(false, 'THIRTEEN', code), code);
    await expect.poll(() => clients[11].evaluate(() => window.error)).toContain('full');
    await host.bringToFront();
    await host.screenshot({ path: 'artifacts/multiplayer-twelve-lobby.png' });
    await host.setViewportSize({ width: 375, height: 667 });
    for (const id of ['room-code', 'leave-room', 'profile-name', 'room-courses', 'start-room']) {
      const box = await host.locator(`#${id}`).boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.y + box!.height).toBeLessThanOrEqual(667);
    }
    await host.screenshot({ path: 'artifacts/multiplayer-twelve-mobile.png' });
    // The host starts the race from a phone on its side too.
    await host.setViewportSize({ width: 667, height: 375 });
    for (const id of ['room-code', 'profile-name', 'room-courses', 'start-room']) {
      const box = await host.locator(`#${id}`).boundingBox();
      expect(box!.y).toBeGreaterThanOrEqual(0);
      expect(box!.y + box!.height).toBeLessThanOrEqual(375);
    }
    await host.setViewportSize({ width: 1280, height: 800 });
    await host.getByRole('button', { name: 'START RACE', exact: true }).click();
    await expect
      .poll(() => Promise.all(clients.slice(0, 11).map((p) => p.evaluate(() => room.phase))))
      .toEqual(Array(11).fill('racing'));
    await expect.poll(async () => (await state(host)).state, RACE_START).toBe('racing');
    const slots = await Promise.all(
      clients.slice(0, 11).map((p) => p.evaluate(() => room.race!.player.id)),
    );
    expect(new Set([0, ...slots]).size).toBe(12);
    expect((await state(host)).racers).toHaveLength(12);
    // Disconnect only PeerJS signaling; keep the actual WebRTC data channel alive.
    await clients[0].evaluate(() => {
      (room as unknown as { peer: { disconnect(): void } }).peer.disconnect();
    });
    await expect.poll(() => clients[0].evaluate(() => room.signalingConnected)).toBe(true);
    expect(await clients[0].evaluate(() => room.phase)).toBe('racing');
    expect(await clients[0].evaluate(() => room.members.length)).toBe(12);

    await expect(host.locator('#position')).toContainText('/ 12');
    await Promise.all(
      clients.slice(0, 11).map((p) =>
        p.evaluate(() => {
          window.drive = { throttle: 1, brake: 0, steer: 0, lean: 0 };
        }),
      ),
    );
    await host.keyboard.down('w');
    await expect
      .poll(async () => (await state(host)).racers.filter((r) => Math.hypot(r.vx, r.vz) > 3).length)
      .toBe(12);
    await host.keyboard.up('w');
    await host.screenshot({ path: 'artifacts/multiplayer-twelve-race.png' });
    const pending = await Promise.all(
      clients.slice(0, 11).map((p) => p.evaluate(() => room.race!.pendingCount)),
    );
    expect(Math.max(...pending)).toBeLessThan(120);
    await clients[11].evaluate((code) => room.open(false, 'LATE', code), code);
    await expect.poll(() => clients[11].evaluate(() => window.error)).toContain('already started');
    await clients[10].evaluate(() => room.close());
    await expect(host.locator('#online-race-status')).toContainText('1 disconnected');
    await host.close();
    await expect
      .poll(() => clients[0].evaluate(() => window.error), { timeout: 10000 })
      .toContain('host');
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});

test('phone menu exposes host and join without scrolling and opens a water lobby', async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 375, height: 667 },
    reducedMotion: 'reduce',
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  try {
    await openGame(page);
    for (const size of [
      { width: 375, height: 667 },
      { width: 320, height: 568 },
    ]) {
      await page.setViewportSize(size);
      for (const id of ['host-online', 'join-online']) {
        const box = await page.locator(`#${id}`).boundingBox();
        expect(box!.y).toBeGreaterThan(0);
        expect(box!.y + box!.height).toBeLessThan(size.height);
        expect(box!.height).toBeGreaterThanOrEqual(44);
      }
      expect(await page.locator('#menu').evaluate((el) => el.scrollTop)).toBe(0);
    }
    await page.setViewportSize({ width: 375, height: 667 });
    await expect(page.getByRole('heading', { name: 'Vectide' })).toBeVisible();
    await page.screenshot({ path: 'artifacts/multiplayer-menu-mobile.png' });
    await page.getByRole('button', { name: 'JOIN ONLINE', exact: true }).tap();
    await expect(page.getByLabel('Room code', { exact: true })).toBeVisible();
    await expect(page.getByLabel('Racer name', { exact: true })).toHaveValue('');
    await expect(page.getByLabel('Racer name', { exact: true })).toHaveAttribute(
      'placeholder',
      'RACER',
    );
    await page.locator('#cancel-online').tap();
    await page.getByRole('button', { name: 'HOST ONLINE', exact: true }).tap();
    await expect(page.locator('#online-lobby')).toBeVisible();
    await expect.poll(async () => (await state(page)).state).toBe('lobby');
    await expect(page.getByLabel('Your name')).toHaveValue('');
    await expect(page.getByLabel('Your name')).toHaveCSS('user-select', 'text');
    await expect(page.getByLabel('Your name')).toHaveAttribute('placeholder', 'RACER 1');
    await expect(page.locator('#room-racers')).toContainText('RACER 1');
    await page.locator('#room-color button').tap();
    await page.getByRole('option', { name: 'Gold', exact: true }).tap();
    await expect(page.getByLabel('Your name')).toHaveValue('');
    for (const id of ['room-code', 'leave-room', 'profile-name', 'room-courses', 'start-room']) {
      const box = await page.locator(`#${id}`).boundingBox();
      expect(box!.y + box!.height).toBeLessThanOrEqual(667);
    }
    await expect(page.locator('.wordmark')).toBeHidden();
    await expect(page.locator('.masthead #leave-room')).toBeVisible();
    const leaveButton = await page.locator('#leave-room').boundingBox();
    expect(leaveButton!.x).toBe(16);
    expect(leaveButton!.y).toBe(12);
    expect(leaveButton!.width).toBeGreaterThanOrEqual(44);
    const roomPanel = await page.locator('.room-code-panel').boundingBox();
    await page.screenshot({ path: 'artifacts/multiplayer-lobby-mobile.png' });
    await page.getByRole('button', { name: 'FREE RIDE', exact: true }).tap();
    await expect.poll(async () => (await state(page)).state).toBe('freeride');
    await expect(page.locator('#room-code')).toBeVisible();
    expect(await page.locator('.room-code-panel').boundingBox()).toEqual(roomPanel);
    await expect(page.locator('#leave-room')).toBeHidden();
    await expect(page.locator('.masthead #leave-practice')).toBeVisible();
    await expect(page.locator('#practice-controls')).toBeHidden();
    const back = await page.locator('#leave-practice').boundingBox();
    const sound = await page.locator('#sound').boundingBox();
    expect(Math.abs(back!.y - sound!.y)).toBeLessThan(1);
    expect(back!.x + back!.width).toBeLessThan(sound!.x);
    expect(back!.y + back!.height).toBeLessThan(roomPanel!.y);
    expect(back!.height).toBeGreaterThanOrEqual(44);
    await expect(page.locator('#touch-controls')).toBeVisible();
    await expect(page.locator('#touch-controls')).toHaveJSProperty('inert', false);
    await expect(page.locator('#lobby-labels [data-slot="0"]')).toHaveCount(0);
    await expect(page.locator('[data-touch-key="throttle"]')).toHaveCount(0);
    await expect.poll(async () => (await state(page)).speed).toBeGreaterThan(20);
    const brake = page.locator('[data-touch-key="brake"]');
    const brakeBox = (await brake.boundingBox())!;
    const cdp = await context.newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: brakeBox.x + brakeBox.width / 2, y: brakeBox.y + brakeBox.height / 2 }],
    });
    await expect(brake).toHaveClass(/held/);
    await expect.poll(async () => (await state(page)).speed).toBeLessThan(3);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect.poll(async () => (await state(page)).speed).toBeGreaterThan(12);
    await page.screenshot({ path: 'artifacts/multiplayer-free-ride-mobile.png' });
    await page.getByRole('button', { name: 'BACK TO LOBBY' }).tap();
    await expect.poll(async () => (await state(page)).state).toBe('lobby');
    await expect(page.getByLabel('Your name')).toBeVisible();
    await expect(page.locator('#touch-controls')).toBeHidden();
    await page.getByRole('button', { name: 'Leave room' }).tap();
    await expect(page.locator('#menu')).toBeVisible();
    expect((await state(page)).state).toBe('menu');
    await expect(page.getByRole('heading', { name: 'Vectide' })).toBeVisible();
  } finally {
    await context.close();
  }
});

test('lobby free ride synchronizes riders and moves everyone to a fresh race', async ({
  browser,
}) => {
  const hostContext = await browser.newContext({ reducedMotion: 'reduce' });
  const guestContext = await browser.newContext({ reducedMotion: 'reduce' });
  const host = await hostContext.newPage(),
    guest = await guestContext.newPage();
  const errors: string[] = [];
  for (const page of [host, guest]) page.on('pageerror', (e) => errors.push(e.message));
  try {
    await openOnline(host);
    await expect(host.locator('#online-lobby')).toBeVisible();
    const code = await host.locator('#room-code').inputValue();
    await openOnline(guest, 'JOIN ONLINE');
    await guest.getByLabel('Room code', { exact: true }).fill(code);
    await guest.getByRole('button', { name: 'JOIN ROOM' }).click();
    await expect(guest.locator('#room-count')).toHaveText('2 racers');
    await host.locator('#room-pickups').click();
    await expect(host.locator('#room-pickups')).toHaveAttribute('aria-checked', 'false');
    await expect(guest.locator('#room-pickups')).toHaveAttribute('aria-checked', 'false');
    await expect(guest.locator('#room-pickups')).toBeDisabled();
    await host.locator('#room-pickups').click();
    await expect(guest.locator('#room-pickups')).toHaveAttribute('aria-checked', 'true');
    const music = () =>
      guest.evaluate(
        () =>
          (
            window as unknown as {
              __vectide: { audio: { song: string; time: number; playing: boolean } };
            }
          ).__vectide.audio,
      );
    await expect.poll(async () => (await music()).time).toBeGreaterThan(0.15);
    const lobbyMusic = await music();
    const start = await state(guest);
    await guest.getByRole('button', { name: 'FREE RIDE', exact: true }).click();
    await expect.poll(async () => (await state(guest)).state).toBe('freeride');
    expect((await music()).song).toBe('Horizon Lane');
    await expect.poll(async () => (await music()).time).toBeGreaterThan(0.3);
    expect((await music()).playing).toBe(true);
    await expect(guest.locator('.lobby-panel')).toBeHidden();
    await expect(guest.locator('#room-code')).toBeVisible();
    await expect(guest.locator('#room-code')).toHaveValue(code);
    await guestContext.grantPermissions(['clipboard-read', 'clipboard-write']);
    await guest.getByRole('button', { name: 'Copy room join link', exact: true }).click();
    await expect(guest.locator('#copy-room')).toHaveText('COPIED');
    expect(await guest.evaluate(() => navigator.clipboard.readText())).toBe(
      `https://vectide.thebuilder.dk/?join=${code}`,
    );
    await expect(guest.locator('#checkpoint')).toBeHidden();
    await expect(guest.locator('.race-top')).toBeHidden();
    await guest.bringToFront();
    await guest.keyboard.down('w');
    await expect.poll(async () => (await state(guest)).speed).toBeGreaterThan(35);
    await expect
      .poll(async () => (await state(host)).racers[1].z - start.player.z)
      .toBeGreaterThan(15);
    await guest.keyboard.up('w');
    expect((await state(host)).state).toBe('lobby');
    expect((await state(guest)).player.passed).toBe(0);
    expect((await state(guest)).track.ramps).toHaveLength(2);
    await guest.screenshot({ path: 'artifacts/multiplayer-free-ride.png' });
    await guest.keyboard.press('Escape');
    await expect(guest.locator('.lobby-panel')).toBeVisible();
    await expect.poll(async () => (await state(guest)).state).toBe('lobby');
    expect((await music()).song).toBe(lobbyMusic.song);
    await expect.poll(async () => (await music()).time).toBeGreaterThan(0.15);
    await guest.getByLabel('Your name').fill('PRACTICED');
    await guest.getByLabel('Your name').press('Enter');
    await expect(host.locator('#room-racers')).toContainText('PRACTICED');
    await host.locator('#room-course [value="1"]').click();
    await guest.getByRole('button', { name: 'FREE RIDE', exact: true }).click();
    await expect.poll(async () => (await state(guest)).state).toBe('freeride');
    expect((await music()).song).toBe('Horizon Lane');
    await host.getByRole('button', { name: 'START RACE', exact: true }).click();
    await expect(guest.locator('#countdown')).toBeVisible(RACE_START);
    expect((await music()).song).toBe('Neon Slipway');
    expect((await state(guest)).track.id).toBe('harbor');
    expect((await state(guest)).player.passed).toBe(0);
    await expect(guest.locator('#practice-controls')).toBeHidden();
    await expect(guest.locator('.room-code-panel')).toBeHidden();
    await expect(guest.locator('.race-top')).toBeVisible();
    await expect.poll(async () => (await state(guest)).state, RACE_START).toBe('racing');
    expect(errors).toEqual([]);
  } finally {
    await guestContext.close();
    await hostContext.close();
  }
});

test('real WebRTC item commands are owned by the host and effects reach the guest', async ({
  browser,
}) => {
  const context = await browser.newContext();
  const host = await context.newPage(),
    guest = await context.newPage();
  try {
    for (const page of [host, guest]) await page.goto('/e2e/fixtures/multiplayer.html');
    await host.evaluate(() => room.open(true, 'HOST'));
    await expect.poll(() => host.evaluate(() => room.phase)).toBe('lobby');
    const code = await host.evaluate(() => room.code);
    await guest.evaluate((code) => room.open(false, 'GUEST', code), code);
    await expect.poll(() => host.evaluate(() => room.members.length)).toBe(2);
    await host.evaluate(() => room.start());
    await expect.poll(() => guest.evaluate(() => room.race?.countdown), RACE_START).toBe(0);
    await guest.evaluate(async () => {
      const path = '/src/game/item-sound-events.ts';
      const { ItemSoundEvents } = await import(path);
      const cues: (string | number)[] = [];
      (window as any).__itemSoundCues = cues;
      const events = new ItemSoundEvents({
        pickup: () => cues.push('pickup'),
        useItem: (item: number) => cues.push(item),
      });
      const observe = () => {
        const race = room.race!;
        events.update(race.items, race.player, race.countdown <= 0);
        requestAnimationFrame(observe);
      };
      observe();
    });
    const expectedCues: (string | number)[] = [];
    for (const item of [1, 2, 3, 4, 5, 6]) {
      await guest.evaluate(() => Object.assign(drive, { use: false }));
      await expect.poll(() => host.evaluate(() => room.race!.racers[1].itemPressed)).toBe(false);
      await host.evaluate(async (item) => {
        const path = '/src/game/physics.ts',
          waterPath = '/src/game/water.ts';
        const { createRacer } = await import(path),
          { waterHeight } = await import(waterPath);
        const race = room.race!;
        race.items.state.effects = [];
        for (const r of race.racers)
          Object.assign(r, createRacer(race.track, r.id), {
            x: -100,
            z: -150 - r.id * 15,
            y: waterHeight(-100, -150 - r.id * 15, race.tick / 120, race.track) + 0.6,
            yaw: 0,
          });
        race.racers[1].item = item;
      }, item);
      await expect.poll(() => guest.evaluate(() => room.race!.player.item)).toBe(item);
      expectedCues.push('pickup');
      await expect
        .poll(() => guest.evaluate(() => (window as any).__itemSoundCues))
        .toEqual(expectedCues);
      await guest.evaluate(() => Object.assign(drive, { use: true }));
      await expect.poll(() => host.evaluate(() => room.race!.racers[1].item)).toBe(0);
      await expect.poll(() => guest.evaluate(() => room.race!.player.item)).toBe(0);
      expectedCues.push(item);
      await expect
        .poll(() => guest.evaluate(() => (window as any).__itemSoundCues))
        .toEqual(expectedCues);
      if (item === 4 || item === 5) {
        expect(await guest.evaluate(() => room.race!.player.boost)).toBeGreaterThan(0);
      } else {
        await expect
          .poll(() =>
            guest.evaluate(() => room.race!.items.state.effects.some((e) => e.owner === 1)),
          )
          .toBe(true);
        if (item === 3 || item === 6)
          await expect
            .poll(() =>
              guest.evaluate(() =>
                room.race!.items.state.effects.some(
                  (e) => e.owner === 1 && e.launch && Number.isFinite(e.launch.y),
                ),
              ),
            )
            .toBe(true);
      }
    }
  } finally {
    await context.close();
  }
});

test('rider labels follow interpolated craft on every rendered frame', async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  const host = await context.newPage(),
    guest = await context.newPage();
  try {
    await openOnline(host);
    await expect(host.locator('#online-lobby')).toBeVisible();
    const code = await host.locator('#room-code').inputValue();
    await openOnline(guest, 'JOIN ONLINE');
    await guest.getByLabel('Room code', { exact: true }).fill(code);
    await guest.getByRole('button', { name: 'JOIN ROOM' }).click();
    await expect(guest.locator('#room-count')).toHaveText('2 racers');
    await expect(guest.getByLabel('Your name')).toHaveValue('');
    await expect(guest.getByLabel('Your name')).toHaveAttribute('placeholder', 'RACER 2');
    await expect(guest.locator('#room-racers')).toContainText('RACER 1');
    await expect(guest.locator('#room-racers')).toContainText('RACER 2');
    await guest.getByLabel('Your name').fill('WAVE RUNNER');
    await guest.getByLabel('Your name').press('Enter');
    await expect(host.locator('#room-racers')).toContainText('WAVE RUNNER');
    await guest.getByLabel('Your name').fill('');
    await guest.getByLabel('Your name').press('Enter');
    await expect(host.locator('#room-racers')).toContainText('RACER 2');
    await expect(guest.getByLabel('Your name')).toHaveValue('');

    await host.getByRole('button', { name: 'FREE RIDE', exact: true }).click();
    await host.keyboard.down('w');
    await expect.poll(async () => (await state(host)).speed).toBeGreaterThan(15);
    const samples = await guest.evaluate(async () => {
      const path = '/src/game/engine.ts';
      const { Engine } = await import(path);
      const original = Engine.prototype.lobbyLabels;
      const measured: { error: number; rawGap: number }[] = [];
      // Compare the actual label's screen anchor to the mesh rendered by the same frame.
      Engine.prototype.lobbyLabels = function () {
        const labels = original.call(this);
        const position = labels.find((p: { id: number }) => p.id === 0);
        if (position?.visible) {
          const mesh = this.jets[0];
          const expected = mesh.position.clone();
          expected.y += 3.6;
          expected.project(this.camera);
          const x = ((expected.x + 1) * innerWidth) / 2;
          const y = ((1 - expected.y) * innerHeight) / 2;
          const rawGap = mesh.position.distanceTo({ ...this.racers[0] });
          queueMicrotask(() => {
            const label = document.querySelector<HTMLElement>('#lobby-labels [data-slot="0"]')!;
            const rect = label.getBoundingClientRect();
            measured.push({
              error: Math.hypot(rect.x + rect.width / 2 - x, rect.bottom - y),
              rawGap,
            });
          });
        }
        return labels;
      };
      await new Promise<void>((resolve) => {
        let frames = 0;
        const next = () => (++frames >= 30 ? resolve() : requestAnimationFrame(next));
        requestAnimationFrame(next);
      });
      Engine.prototype.lobbyLabels = original;
      return measured;
    });
    expect(samples.length).toBeGreaterThanOrEqual(27);
    expect(Math.max(...samples.map((s) => s.error))).toBeLessThan(0.1);
    expect(Math.max(...samples.map((s) => s.rawGap))).toBeGreaterThan(0.05);
    await guest.screenshot({ path: 'artifacts/multiplayer-labels-moving.png' });
    await host.keyboard.up('w');
  } finally {
    await context.close();
  }
});

test('finishers keep riding, live results fill in, and the host returns everyone to the same lobby', async ({
  browser,
}) => {
  const context = await browser.newContext();
  const host = await context.newPage(),
    guest = await context.newPage();
  const errors: string[] = [];
  for (const page of [host, guest]) {
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route('**/src/main.ts*', async (route) => {
      const response = await route.fetch();
      await route.fulfill({
        response,
        body: (await response.text()) + '\nwindow.__testEngine = engine;',
      });
    });
  }
  try {
    await openOnline(host);
    await expect(host.locator('#online-lobby')).toBeVisible();
    await expect(host.locator('#room-code')).toHaveValue(/^[A-Z2-9]{8}$/);
    const code = await host.locator('#room-code').inputValue();
    await openOnline(guest, 'JOIN ONLINE');
    await guest.getByLabel('Racer name').fill('FINISHER');
    await guest.getByLabel('Room code', { exact: true }).fill(code);
    await guest.getByRole('button', { name: 'JOIN ROOM' }).click();
    await expect(host.locator('#room-count')).toHaveText('2 racers');
    await host.getByRole('button', { name: 'START RACE', exact: true }).click();
    await expect.poll(async () => (await state(guest)).state, RACE_START).toBe('racing');
    const finish = async (id: number) =>
      host.evaluate((id) => {
        const e = (window as any).__testEngine,
          race = e.network,
          r = race.racers[id],
          g = race.track.gates[0];
        race.tick = 360 + (180 + id * 10) * 120;
        Object.assign(r, {
          x: g.x - g.tx * 0.05,
          z: g.z - g.tz * 0.05,
          vx: g.tx * 12,
          vz: g.tz * 12,
          yaw: Math.atan2(g.tx, g.tz),
          nextGate: 0,
          lap: 3,
          laps: [60, 60],
          lapStart: 120,
        });
      }, id);
    await finish(0);
    await expect(host.locator('#results')).toBeVisible({ timeout: 5000 });
    await expect(host.locator('#race-results li')).toHaveCount(2);
    await expect(host.locator('[data-racer="1"] strong')).toHaveText('Racing');
    const hostTime = await host.locator('[data-racer="0"] strong').textContent();
    await finish(1);
    await expect(guest.locator('#results')).toBeVisible({ timeout: 5000 });
    await expect(host.locator('[data-racer="1"] strong')).toContainText('03:10.');
    await expect(guest.locator('[data-racer="1"] strong')).toHaveText(
      (await host.locator('[data-racer="1"] strong').textContent()) ?? '',
    );
    const before = (await state(guest)).player;
    await guest.waitForTimeout(700);
    const after = (await state(guest)).player;
    expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeGreaterThan(2);
    expect(after.finishTime).toBe(before.finishTime);
    await expect(host.locator('[data-racer="0"] strong')).toHaveText(hostTime!);
    await host.getByRole('button', { name: 'RETURN TO LOBBY', exact: true }).click();
    for (const page of [host, guest]) {
      await expect(page.locator('#online-lobby')).toBeVisible();
      await expect(page.locator('#results')).not.toBeVisible();
      await expect(page.locator('#room-code')).toHaveValue(code);
      await expect(page.locator('#room-count')).toHaveText('2 racers');
      await expect(page.locator('#room-racers')).toContainText('FINISHER');
    }
    await host.getByRole('button', { name: 'START RACE', exact: true }).click();
    await expect.poll(async () => (await state(guest)).state, RACE_START).toBe('racing');
    expect((await state(guest)).player.laps).toEqual([]);
    await host.keyboard.press('Escape');
    await host.getByRole('button', { name: 'RETURN TO LOBBY', exact: true }).click();
    await expect(guest.locator('#online-lobby')).toBeVisible();
    await expect(host.locator('#room-code')).toHaveValue(code);
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});

test('copied room links join directly and failed clipboard writes expose the full link', async ({
  browser,
  baseURL,
}) => {
  const hostContext = await browser.newContext({
    reducedMotion: 'reduce',
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  const guestContext = await browser.newContext({ reducedMotion: 'reduce' });
  const host = await hostContext.newPage();
  const guest = await guestContext.newPage();
  const errors: string[] = [];
  for (const page of [host, guest]) page.on('pageerror', (error) => errors.push(error.message));
  try {
    await openOnline(host);
    await expect(host.locator('#online-lobby')).toBeVisible();
    const code = await host.locator('#room-code').inputValue();
    await expect(host.locator('.room-address')).toHaveText('vectide.thebuilder.dk');
    const codeBox = (await host.locator('#room-code').boundingBox())!;
    const address = (await host.locator('.room-address').boundingBox())!;
    expect(address.y).toBeGreaterThanOrEqual(codeBox.y + codeBox.height);
    await host.getByRole('button', { name: 'Copy room join link' }).click();
    await expect(host.locator('#copy-room')).toHaveText('COPIED');
    const link = await host.evaluate(() => navigator.clipboard.readText());
    expect(link).toBe(`https://vectide.thebuilder.dk/?join=${code}`);
    // Serve the invitation from the local build and its local signaling server.
    const invitation = new URL(link);
    await guest.goto(`${baseURL}${invitation.pathname}${invitation.search}`);
    await expect(guest.locator('#online-lobby')).toBeVisible();
    await expect(guest.locator('#online-dialog')).not.toBeVisible();
    await expect(guest.locator('#room-code')).toHaveValue(code);
    await expect(host.locator('#room-count')).toHaveText('2 racers');
    expect(new URL(guest.url()).searchParams.has('join')).toBe(false);
    await guest.getByLabel('Your name').fill('INVITED');
    await guest.getByLabel('Your name').press('Enter');
    await expect(host.locator('#room-racers')).toContainText('INVITED');
    await guest.getByRole('button', { name: 'Leave room' }).click();
    // Letter casing in shared room codes must not change the host we connect to.
    invitation.searchParams.set('join', code.toLowerCase());
    await guest.goto(`${baseURL}${invitation.pathname}${invitation.search}`);
    await expect(guest.locator('#online-lobby')).toBeVisible();
    await expect(guest.locator('#room-code')).toHaveValue(code);
    await expect(host.locator('#room-count')).toHaveText('2 racers');
    await guest.getByRole('button', { name: 'Leave room' }).click();
    await guest.reload();
    await guest.locator('#title-gate').click();
    await expect(guest.locator('#menu-home')).toBeVisible();
    await expect(guest.locator('#online-dialog')).not.toBeVisible();
    await host.evaluate(() => {
      Object.defineProperty(navigator.clipboard, 'writeText', {
        value: async () => {
          throw new Error('Clipboard denied');
        },
      });
    });
    await host.getByRole('button', { name: 'Copy room join link' }).click();
    await expect(host.getByLabel('Room join link', { exact: true })).toBeVisible();
    await expect(host.getByLabel('Room join link', { exact: true })).toHaveValue(link);
    expect(
      await host
        .getByLabel('Room join link', { exact: true })
        .evaluate((el: HTMLInputElement) => el.value.slice(el.selectionStart!, el.selectionEnd!)),
    ).toBe(link);
    await expect(host.locator('#lobby-status')).toContainText('copy the join link');
    expect(errors).toEqual([]);
  } finally {
    await hostContext.close();
    await guestContext.close();
  }
});

test('invalid invitation codes show a recoverable join form', async ({ page }) => {
  await page.goto('/?join=INVALID');
  await expect(page.locator('#online-dialog')).toBeVisible();
  await expect(page.locator('#online-status')).toHaveText('Enter the eight-character room code.');
  await expect(page.locator('#join-code')).toHaveValue('INVALID');
  await expect(page.locator('#join-room')).toBeVisible();
  await page.locator('#cancel-online').click();
  await expect(page.locator('#menu-home')).toBeVisible();
});

for (const updated of ['host', 'guest', 'legacy host'] as const) {
  test(`protocol mismatch asks racers to reload with a different ${updated} version`, async ({
    browser,
    baseURL,
  }) => {
    const hostContext = await browser.newContext({ reducedMotion: 'reduce' });
    const guestContext = await browser.newContext({ reducedMotion: 'reduce' });
    try {
      // Run a different protocol in one browser, including the old address for v12 hosts.
      await (updated === 'guest' ? guestContext : hostContext).route(
        '**/src/multiplayer/protocol.ts',
        async (route) => {
          const response = await route.fetch();
          const body = await response.text();
          expect(body).toMatch(/const VERSION = \d+;/);
          await route.fulfill({
            response,
            body:
              updated === 'legacy host'
                ? body
                    .replace(/const VERSION = \d+;/, 'const VERSION = 12;')
                    .replace('vectide-v13-', 'vectide-v12-')
                : body.replace(
                    /const VERSION = (\d+);/,
                    (_, version) => `const VERSION = ${Number(version) + 1};`,
                  ),
          });
        },
      );
      const host = await hostContext.newPage();
      const guest = await guestContext.newPage();
      await openOnline(host);
      await expect(host.locator('#online-lobby')).toBeVisible();
      const code = await host.locator('#room-code').inputValue();
      await guest.goto(`${baseURL}/?join=${code}`);
      await expect(guest.locator('#online-status')).toHaveText(
        'Game versions differ. Reload both browsers.',
        // Legacy lookup starts after PeerServer's five-second missing-peer expiry.
        { timeout: 12000 },
      );
      await expect(guest.locator('#join-room')).toBeVisible();
      await expect(host.locator('#room-count')).toHaveText('1 racer');
      await expect(host.locator('#start-room')).toBeDisabled();
    } finally {
      await hostContext.close();
      await guestContext.close();
    }
  });
}

test('continuous flip controls and rendered rotation reach the other racer', async ({
  browser,
}) => {
  const hostContext = await browser.newContext(),
    guestContext = await browser.newContext();
  const host = await hostContext.newPage(),
    guest = await guestContext.newPage();
  const errors: string[] = [];
  for (const page of [host, guest]) {
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route('**/src/main.ts*', async (route) => {
      const response = await route.fetch();
      await route.fulfill({
        response,
        body: (await response.text()) + '\nwindow.__testEngine = engine;',
      });
    });
  }
  try {
    await openOnline(host);
    await expect(host.locator('#online-lobby')).toBeVisible();
    const code = await host.locator('#room-code').inputValue();
    await openOnline(guest, 'JOIN ONLINE');
    await guest.getByLabel('Room code', { exact: true }).fill(code);
    await guest.getByRole('button', { name: 'JOIN ROOM' }).click();
    await expect(host.locator('#room-count')).toHaveText('2 racers');
    await host.getByRole('button', { name: 'START RACE', exact: true }).click();
    await expect.poll(async () => (await state(host)).state, RACE_START).toBe('racing');
    await expect.poll(async () => (await state(guest)).state, RACE_START).toBe('racing');
    await host.bringToFront();
    await host.evaluate(() => {
      const e = (window as any).__testEngine,
        r = e.player;
      Object.assign(r, { y: 8, vy: 5, wet: 0, pitch: 0 });
      r.body.airtime = 0.3;
      r.air.armed = true;
    });
    await host.keyboard.down('Shift');
    await host.waitForFunction(() => (window as any).__testEngine.player.air.pitch > 1);
    await guest.waitForFunction(() => (window as any).__testEngine.racers[0].air.pitch > 0.5);
    const before = await guest.evaluate(() =>
      (window as any).__testEngine.jets[0].quaternion.toArray(),
    );
    await host.waitForFunction(
      () => (window as any).__testEngine.player.air.pitch > Math.PI * 2 - 0.65,
    );
    const after = await guest.evaluate(() =>
      (window as any).__testEngine.jets[0].quaternion.toArray(),
    );
    expect(Math.hypot(...after.map((v: number, i: number) => v - before[i]))).toBeGreaterThan(0.2);
    await host.keyboard.up('Shift');
    await expect
      .poll(async () => (await state(guest)).racers[0].air.message)
      .toBe('BACKFLIP LANDED');
    expect((await state(guest)).racers[0].recovery.phase).toBe('riding');
    await expect(host.locator('#stunt-hud')).toHaveText('BACKFLIP');
    await expect(guest.locator('#stunt-hud')).toBeHidden();
    await host.evaluate(async () => {
      const e = (window as any).__testEngine,
        r = e.racers[1];
      const path = '/src/game/water.ts',
        { waterHeight } = await import(path);
      Object.assign(r, {
        y: waterHeight(r.x, r.z, e.visualTime, e.track) + 0.9,
        vy: -4,
        wet: 0,
        onRamp: false,
        pitch: 0,
        roll: 0,
        pitchVelocity: 0,
        rollVelocity: 0,
      });
      r.body.airtime = 0.3;
      Object.assign(r.air, {
        armed: true,
        pitch: 0,
        yaw: Math.PI * 6,
        pitchVelocity: 0,
        yawVelocity: 0,
      });
    });
    await expect(guest.locator('#stunt-hud')).toHaveText('1080 SPIN!');
    await expect(guest.locator('#stunt-hud')).toBeVisible();
    await expect(host.locator('#stunt-hud')).not.toHaveText('1080 SPIN!');
    await host.evaluate(async () => {
      const e = (window as any).__testEngine,
        r = e.racers[1];
      const path = '/src/game/water.ts',
        { waterHeight } = await import(path);
      Object.assign(r, {
        y: waterHeight(r.x, r.z, e.visualTime, e.track) + 0.9,
        vy: -8,
        wet: 0,
        onRamp: false,
        pitch: 0,
        roll: 0,
        pitchVelocity: 0,
        rollVelocity: 0,
      });
      r.body.airtime = 0.3;
      Object.assign(r.air, {
        armed: true,
        pitch: Math.PI,
        yaw: 0,
        pitchVelocity: 0,
        yawVelocity: 0,
      });
    });
    await expect(guest.locator('#stunt-hud')).toHaveText('WIPEOUT');
    await expect(guest.locator('#stunt-hud')).toBeVisible();
    await expect(guest.locator('#stunt-hud')).toHaveCSS('color', 'rgb(255, 198, 90)');
    await expect(host.locator('#stunt-hud')).not.toHaveText('WIPEOUT');
    await expect(guest.locator('#stunt-hud')).toBeHidden();
    expect(errors).toEqual([]);
  } finally {
    await hostContext.close();
    await guestContext.close();
  }
});
