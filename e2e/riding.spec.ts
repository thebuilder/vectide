import { expect, openGame, test, type Page } from './game';

const player = (page: Page) =>
  page.evaluate(() => {
    const e = (window as any).__testEngine,
      { x, z, yaw, item, boost, recovered, laps } = e.player;
    const speed = Math.hypot(e.player.vx, e.player.vz);
    return { x, z, yaw, item, boost, recovered, laps, speed, time: e.time, state: e.state };
  });
const giveItem = (page: Page) =>
  page.evaluate(() => Object.assign((window as any).__testEngine.player, { item: 4 }));

test('with automatic throttle W and S lean and Space drifts', async ({ page, game }) => {
  await game.start({ mode: 'race' });
  await page.keyboard.press('Escape');
  await page.locator('#pause-help').click();
  await expect(page.locator('.control-lean dt')).toHaveText('C SHIFT');
  await page.locator('#auto-throttle').click();
  await expect(page.locator('.control-lean dt')).toHaveText('W S');
  await expect(page.locator('.control-throttle dt')).toHaveText('AUTO');
  await page.locator('#close-help').click();
  await page.locator('#resume').click();
  await game.run(3);
  expect((await player(page)).speed).toBeGreaterThan(10);
  const input = () => page.evaluate(() => (window as any).__testEngine.input());
  await page.keyboard.down('w');
  expect(await input()).toMatchObject({ throttle: 1, brake: 0, lean: -1 });
  await page.keyboard.up('w');
  await page.keyboard.down('s');
  expect(await input()).toMatchObject({ throttle: 1, brake: 0, lean: 1 });
  await page.keyboard.up('s');
  await page.keyboard.down('Space');
  expect(await input()).toMatchObject({ throttle: 1, brake: 1, lean: 0 });
  await page.keyboard.up('Space');
  await page.keyboard.press('t');
  expect(await input()).toMatchObject({ throttle: 0, brake: 0, lean: 0 });
  await page.keyboard.press('t');
  await game.run(0.2);
  await expect(page.locator('#throttle-note')).toHaveText(/^Auto throttle on/);
  await expect(page.locator('#setup-throttle')).toHaveAttribute('aria-checked', 'true');
  expect(await page.evaluate(() => localStorage.getItem('vectide:rider'))).toContain(
    '"autoThrottle":true',
  );
});

test('the keyboard rides, uses an item and pauses', async ({ page, game }) => {
  await game.start({ mode: 'race' });
  await page.keyboard.down('w');
  await game.run(3);
  const straight = await player(page);
  expect(straight.speed).toBeGreaterThan(10);
  await page.keyboard.down('a');
  await game.run(1);
  expect(Math.abs((await player(page)).yaw - straight.yaw)).toBeGreaterThan(0.2);
  await page.keyboard.up('a');
  await giveItem(page);
  await game.run(0.1);
  await expect(page.locator('#item-hud')).toHaveAttribute('data-ready', 'true');
  await page.keyboard.press('q');
  await game.run(0.1);
  expect(await player(page)).toMatchObject({ item: 0, boost: expect.any(Number) });
  expect((await player(page)).boost).toBeGreaterThan(0);

  await page.keyboard.press('Escape');
  await expect(page.locator('#resume')).toBeFocused();
  const paused = await player(page);
  await game.run(1);
  expect(await player(page)).toEqual(paused);
  const music = page.getByRole('slider', { name: 'MUSIC' });
  await music.focus();
  await page.keyboard.press('Home');
  await expect(music).toHaveValue('0');
  await page.locator('#restart').click();
  await expect(page.locator('#pause-dialog')).toBeHidden();
  expect((await player(page)).time).toBeLessThan(1);
});

test('a gamepad works the menus and the craft', async ({ page, game }) => {
  await page.addInitScript(() => {
    const pad = {
      connected: true,
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
    };
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad] });
    Object.assign(window, { testPad: pad });
  });
  await game.start();
  const button = async (index: number, down: boolean) => {
    await page.evaluate(
      ([index, down]) => {
        (window as any).testPad.buttons[index as number] = { pressed: down, value: Number(down) };
      },
      [index, down],
    );
    await game.run(0.1);
  };
  const tap = async (index: number) => {
    await button(index, true);
    await button(index, false);
  };
  await button(7, true);
  await game.run(3);
  expect((await player(page)).speed).toBeGreaterThan(10);
  await button(7, false);
  await tap(2);
  expect((await player(page)).recovered).toBe(true);
  // Held down, the button must not close the menu it just opened.
  await button(9, true);
  await game.run(0.5);
  await expect(page.locator('#resume')).toBeFocused();
  await button(9, false);
  await tap(13);
  await expect(page.locator('#restart')).toBeFocused();
  await tap(13);
  await tap(0);
  await expect(page.locator('#race-setup')).toBeVisible();
  await page.locator('#course [value="0"]').focus();
  await tap(15);
  await tap(0);
  await expect(page.locator('#course [value="1"]')).toHaveAttribute('aria-checked', 'true');
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  test('stick, drift, stunt and item buttons work together', async ({ page, game }) => {
    await page.addInitScript(() => {
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture', 'touchend'])
        window.addEventListener(
          type,
          (event) => (window as any).loseTouches && event.stopImmediatePropagation(),
          true,
        );
    });
    await game.start();
    await game.run(3);
    // The craft drives itself on a phone.
    expect((await player(page)).speed).toBeGreaterThan(10);
    const center = async (key: string) => {
      const box = (await page.locator(`[data-touch-key="${key}"]`).boundingBox())!;
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    };
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: string, touchPoints: { x: number; y: number; id: number }[] = []) =>
      cdp.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints });
    const input = () =>
      page.evaluate(() => ({ ...(window as any).__testEngine.touchInput }) as Record<string, any>);
    const stick = { ...(await center('stick')), id: 1 },
      brake = { ...(await center('brake')), id: 2 },
      flip = { ...(await center('flip')), id: 3 };
    await touch('touchStart', [stick, brake, flip]);
    await touch('touchMove', [{ ...stick, x: stick.x - 24 }, brake, flip]);
    for (const key of ['stick', 'brake', 'flip'])
      await expect(page.locator(`[data-touch-key="${key}"]`)).toHaveClass(/held/);
    expect((await input()).steer).toBeGreaterThan(0.3);
    // In a stunt a crooked pull is a flip and nothing else.
    await touch('touchMove', [{ ...stick, x: stick.x - 16, y: stick.y + 34 }, brake, flip]);
    await expect.poll(async () => (await input()).lean).toBeGreaterThan(0.5);
    expect(
      await page.evaluate(() => {
        const e = (window as any).__testEngine;
        e.stuntStick.read(0, 0, true);
        e.player.air.armed = true;
        const { steer, lean } = e.input();
        e.player.air.armed = false;
        return { steer: Math.abs(steer), lean };
      }),
    ).toEqual({ steer: 0, lean: 1 });
    // Back to the middle, or the first wave would throw the craft into flip after flip.
    await touch('touchMove', [stick, brake, flip]);
    await game.run(2);
    // Without steering the drift button does not hold the craft back.
    expect((await player(page)).speed).toBeGreaterThan(15);
    // A call or a notification takes the fingers away without lifting them.
    await touch('touchCancel');
    await expect(page.locator('#touch-controls .held')).toHaveCount(0);
    expect((await input()).steer).toBe(0);

    // The phone loses a finger without a word. The craft must not go on turning.
    const loseFinger = async () => {
      await touch('touchStart', [stick]);
      await touch('touchMove', [{ ...stick, x: stick.x + 40 }]);
      await expect.poll(async () => (await input()).steer).toBeLessThan(-0.8);
      await page.evaluate(() => ((window as any).loseTouches = true));
      await touch('touchEnd');
      await page.evaluate(() => ((window as any).loseTouches = false));
      expect((await input()).steer).toBeLessThan(-0.8);
    };
    await loseFinger();
    // Any other touch settles it.
    await touch('touchStart', [{ id: 4, x: 195, y: 300 }]);
    await expect.poll(async () => (await input()).steer).toBe(0);
    await touch('touchEnd');
    // So does taking the stick again.
    await loseFinger();
    await touch('touchStart', [{ ...stick, id: 5 }]);
    await touch('touchMove', [{ ...stick, id: 5, x: stick.x - 40 }]);
    await expect.poll(async () => (await input()).steer).toBeGreaterThan(0.8);
    await touch('touchEnd');
    await expect.poll(async () => (await input()).steer).toBe(0);

    await giveItem(page);
    await game.run(0.1);
    const item = page.locator('[data-touch-key="item"]');
    await expect(item).toHaveAccessibleName(/^Use \w/);
    const top = (await item.boundingBox())!.y,
      bar = (await page.locator('.speed-bar').boundingBox())!;
    expect(top).toBeGreaterThan(bar.y + bar.height);
    await item.tap();
    await game.run(0.1);
    expect((await player(page)).item).toBe(0);

    // High above the water the button calls out, and pressing it there is not too late.
    await page.evaluate(() => {
      const { player } = (window as any).__testEngine;
      Object.assign(player, { y: player.y + 9, vy: 7, wet: 0 });
    });
    await game.run(0.25);
    const stunt = page.locator('[data-touch-key="flip"]');
    await expect(stunt).toHaveAttribute('data-stunt', 'open');
    await touch('touchStart', [flip]);
    await game.run(0.1);
    await expect(stunt).toHaveAttribute('data-stunt', 'on');
    await touch('touchStart', [flip, stick]);
    await touch('touchMove', [flip, { ...stick, y: stick.y + 40 }]);
    await game.run(0.3);
    expect(
      await page.evaluate(() => (window as any).__testEngine.player.air.pitch),
    ).toBeGreaterThan(0.5);
    await touch('touchEnd');
    await page.locator('#pause').tap();
    await expect(page.locator('#resume')).toBeVisible();
  });
});

test('a cup round ends with the standings and goes on to the next course', async ({ page }) => {
  await openGame(page);
  await page.locator('#open-setup').click();
  await page.locator('#mode [value="cup"]').click();
  await page.locator('#start').click();
  const racing = (id: string) =>
    expect
      .poll(
        () =>
          page.evaluate(() => {
            const e = (window as any).__testEngine;
            return `${e.track.id} ${e.state}`;
          }),
        { timeout: 20_000 },
      )
      .toBe(`${id} racing`);
  await racing('palms');
  // The player is about to cross the line for the last time, a second behind the winner.
  await page.evaluate(() => {
    const e = (window as any).__testEngine,
      gate = e.track.gates[0];
    e.time = 180;
    Object.assign(e.racers[1], { finished: true, finishTime: 179, laps: [60, 60, 59], lap: 4 });
    Object.assign(e.player, {
      x: gate.x - gate.tx * 0.05,
      z: gate.z - gate.tz * 0.05,
      vx: gate.tx * 12,
      vz: gate.tz * 12,
      yaw: Math.atan2(gate.tx, gate.tz),
      nextGate: 0,
      lap: 3,
      laps: [60, 60],
      lapStart: 120,
    });
  });
  const results = page.locator('#race-results li');
  await expect(page.locator('#results')).toBeVisible({ timeout: 10_000 });
  await expect(results).toHaveCount(6);
  await expect(results.nth(0)).toContainText('NOVA');
  await expect(results.nth(1)).toContainText('YOU');
  await expect(page.locator('#result-title')).toContainText('2nd');
  await page.locator('#again').click();
  await racing('harbor');
});
