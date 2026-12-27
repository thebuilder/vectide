/**
 * Takes the pictures on the course cards again, straight from the game.
 *
 *   pnpm pictures                 every course
 *   pnpm pictures storm spillway  only these
 *   pnpm pictures --out=/tmp/try  somewhere else, to compare first
 *
 * Shots are set up in `course-shots.ts`. It also saves how the cards look in the menu, to
 * `artifacts/course-cards-*.png`.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url)),
  published = join(root, 'public/courses'),
  args = process.argv.slice(2),
  out = args.find((arg) => arg.startsWith('--out='))?.slice(6),
  folder = out ? resolve(out) : published,
  wanted = args.filter((arg) => !arg.startsWith('--'));

const server = await createServer({
  root,
  logLevel: 'error',
  // Found up front, so nothing reloads the page halfway on a fresh clone.
  optimizeDeps: { entries: ['index.html', 'scripts/course-photographer.ts'] },
  server: { host: '127.0.0.1', port: 5190, hmr: false, watch: null },
  plugins: [
    {
      name: 'expose-engine',
      enforce: 'pre',
      transform: (code, id) =>
        id.endsWith('/src/main.ts') ? `${code}\nwindow.__engine = engine;` : undefined,
    },
  ],
});
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL });
try {
  await server.listen();
  const open = async (options) => {
    const page = await browser.newPage(options);
    page.on('pageerror', (error) => console.error(error.message));
    // The same rain and spray every time, so a picture only changes when the game does.
    await page.addInitScript(() => {
      let seed = 7;
      Math.random = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      window.__reseed = () => (seed = 7);
    });
    // The server only knows files that were there when it started, so new pictures are read here.
    await page.route('**/courses/*.webp', (route) => {
      const path = join(folder, basename(new URL(route.request().url()).pathname));
      return existsSync(path) ? route.fulfill({ path }) : route.continue();
    });
    await page.goto(server.resolvedUrls.local[0]);
    await page.locator('#title-gate').click();
    return page;
  };
  // Drawn at twice the size, then scaled down for smooth edges.
  const studio = { viewport: { width: 1280, height: 800 } };

  let page = await open(studio);
  const courses = await page.evaluate(() =>
    import('/scripts/course-photographer.ts').then((module) => module.courseIds()),
  );
  const unknown = wanted.filter((id) => !courses.includes(id));
  if (unknown.length)
    throw new Error(`No course called ${unknown.join(', ')}. There is ${courses.join(', ')}.`);

  mkdirSync(folder, { recursive: true });
  for (const id of wanted.length ? wanted : courses) {
    // A fresh page per course, so the order makes no difference.
    page ??= await open(studio);
    const pictures = await page.evaluate(
      (id) =>
        import('/scripts/course-photographer.ts').then((module) => {
          // The menu has used up a different amount of chance on every run.
          window.__reseed();
          return module.photograph(window.__engine, id);
        }),
      id,
    );
    await page.close();
    page = undefined;
    for (const [name, picture] of [
      [id, pictures.photo],
      [`${id}-lines`, pictures.lines],
    ]) {
      const data = Buffer.from(picture.split(',')[1], 'base64');
      writeFileSync(join(folder, `${name}.webp`), data);
      console.log(`${join(folder, name)}.webp, ${Math.round(data.length / 1024)} KB`);
    }
  }

  if (folder === published) {
    mkdirSync(join(root, 'artifacts'), { recursive: true });
    for (const [name, width, height] of [
      ['desktop', 1280, 720],
      ['phone', 390, 844],
    ]) {
      const menu = await open({
        viewport: { width, height },
        deviceScaleFactor: 2,
        reducedMotion: 'reduce',
      });
      await menu.locator('#open-setup').click();
      await menu.waitForFunction(() =>
        [...document.querySelectorAll('#course img')].every((image) => image.naturalWidth),
      );
      const path = join(root, `artifacts/course-cards-${name}.png`);
      await menu.screenshot({ path });
      await menu.close();
      console.log(path);
    }
  }
} finally {
  await browser.close();
  await server.close();
}
