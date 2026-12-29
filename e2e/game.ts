import { expect, test as base, type Page } from '@playwright/test';

export { expect, type Page };

/**
 * The page every browser test starts from. Analytics stay off, an error in the page or its console
 * fails the test, and the engine is within reach as `__testEngine`. Drawing the sea takes most of the
 * time on a machine without a graphics card, so a frame is only drawn for a screenshot. Everything
 * else still runs.
 */
export const test = base.extend<{ game: Game; newPage: () => Promise<Page> }>({
  page: async ({ page }, use) => {
    const errors = await prepare(page);
    await use(page);
    expect(errors).toEqual([]);
  },
  game: async ({ page }, use) => {
    await use(new Game(page));
  },
  /** Another player, on a computer of their own. */
  newPage: async ({ browser }, use) => {
    const opened: { page: Page; errors: string[] }[] = [];
    await use(async () => {
      const page = await browser.newPage({ reducedMotion: 'reduce' });
      opened.push({ page, errors: await prepare(page) });
      return page;
    });
    for (const { page, errors } of opened) {
      await page.close();
      expect(errors).toEqual([]);
    }
  },
});

async function prepare(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.route(/pageflock\.(com|io|dev)|vercel-scripts\.com|\/_vercel\//, (route) =>
    route.fulfill({ contentType: 'text/javascript', body: '' }),
  );
  await page.addInitScript(exposeEngine);
  // Only this intercepted copy hands out the engine. The game itself does not.
  await page.route('**/src/main.ts*', async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      body: `${await response.text()}\nwindow.__expose(engine);`,
    });
  });
  const screenshot = page.screenshot.bind(page);
  page.screenshot = async (options) => {
    await page.evaluate(() => (window as any).__draw?.());
    return screenshot(options);
  };
  return errors;
}

/** Runs in the page. The fixtures call `__expose` with their own engine. */
function exposeEngine() {
  const w = window as any;
  w.__expose = (engine: any) => {
    w.__testEngine = engine;
    const draw = engine.composer.render.bind(engine.composer);
    w.__draw = draw;
    engine.composer.render = () => {
      // The renderer does this on the way to a picture, and the interface reads the result.
      engine.scene.updateMatrixWorld();
      engine.camera.updateMatrixWorld();
    };
    const onFrame = engine.onFrame;
    engine.onFrame = (now: number) => {
      w.__seedFrame?.();
      onFrame(now);
    };
  };
}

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

export interface RaceOptions {
  /** Place on the setup screen, from 0. */
  course?: number;
  mode?: 'race' | 'trial';
  difficulty?: 'easy' | 'normal' | 'expert';
  pickups?: boolean;
}

/** Milliseconds of race per step. The engine accepts frames of up to 100. */
const FRAME = 50;

/**
 * Rides a race on a clock the test holds. Nothing moves until the test asks for time, so the ride is
 * the same on every machine and a lap takes seconds. The physics still run at their own 120 Hz.
 */
export class Game {
  constructor(readonly page: Page) {}

  /** From the title through the setup screen to the moment the race is on. */
  async start({ course = 0, mode = 'race', difficulty, pickups = true }: RaceOptions = {}) {
    const { page } = this;
    await page.clock.install({ time: 0 });
    await openGame(page);
    await page.locator('#open-setup').click();
    await page.locator(`#course [value="${course}"]`).click();
    if (mode === 'trial') await page.getByRole('radio', { name: /TIME TRIAL/ }).click();
    if (difficulty) await page.locator(`#difficulty [value="${difficulty}"]`).click();
    if (!pickups) await page.locator('#pickups-toggle').click();
    // Far enough ahead that a slow machine has not passed it on the way here.
    await page.clock.pauseAt(10 * 60_000);
    await page.evaluate(seedFrames);
    await page.locator('#start').click();
    await this.until(() => (window as any).__testEngine.state === 'racing', 10);
  }

  /** Hands the player's craft to the rival's driver. */
  async autopilot(difficulty?: RaceOptions['difficulty']) {
    await this.page.evaluate(async (difficulty) => {
      const path = '/src/game/physics.ts';
      const { aiInput } = await import(path);
      const e = (window as any).__testEngine;
      e.input = () => aiInput(e.player, e.track, e.racers, difficulty);
    }, difficulty);
  }

  /** Lets this many seconds of the race go by. */
  async run(seconds: number) {
    for (let ms = 0; ms < seconds * 1000; ms += FRAME) await this.page.clock.fastForward(FRAME);
  }

  /** Rides until the check holds in the page. Fails after that many seconds of race. */
  async until(check: () => unknown, seconds = 90) {
    for (let ms = 0; ms <= seconds * 1000; ms += FRAME) {
      if (await this.page.evaluate(check)) return;
      await this.page.clock.fastForward(FRAME);
    }
    throw new Error(`Not within ${seconds} seconds of race: ${check}`);
  }
}

/** Runs in the page. Crates, rivals and spray get the same luck in every run. */
function seedFrames() {
  let frame = 0,
    seed = 0;
  Math.random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  // Loading in the background uses it too, so every frame starts from its own number.
  (window as any).__seedFrame = () => (seed = Math.imul(++frame, 2654435761));
}
