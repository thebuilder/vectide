// Draws the favicon and the home screen icons into public/. Run with: pnpm icons
import { chromium } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';

const V = 'M8 12h12l12 29 12-29h12L32 58z';
/** The mark in front of a setting sun. `scale` leaves room for icons that a phone cuts round. */
function appIcon(scale) {
  const move = (y = 0) => `translate(${32 - 32 * scale} ${32 - 32 * scale + y}) scale(${scale})`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs>
    <linearGradient id="sky" x2="0" y2="1"><stop stop-color="#16081c"/><stop offset="1" stop-color="#6b143c"/></linearGradient>
    <linearGradient id="sea" x2="0" y2="1"><stop stop-color="#0c4650"/><stop offset="1" stop-color="#05090a"/></linearGradient>
    <linearGradient id="sun" x2="0" y2="1"><stop stop-color="#ffc766"/><stop offset=".75" stop-color="#ff5b82"/></linearGradient>
    <mask id="bands"><path fill="#fff" d="M0 0h64v64H0z"/><path d="M0 26h64v1.3H0zM0 31h64v2H0zM0 36.2h64v2.8H0z"/></mask>
    <mask id="cuts"><path fill="#fff" d="M0 0h64v64H0z"/><path d="M0 23.2h64v3.4H0zM0 31.2h64v3.4H0z"/></mask></defs>
    <path fill="url(#sky)" d="M0 0h64v43H0z"/>
    <g transform="${move()}"><circle cx="32" cy="30" r="26" fill="url(#sun)" mask="url(#bands)"/></g>
    <path fill="url(#sea)" d="M0 41h64v23H0z"/>
    <g transform="${move(-1)}"><path d="${V}" fill="#05090a" stroke="#05090a" stroke-width="5"/>
    <path d="${V}" fill="#86fadd" mask="url(#cuts)"/></g></svg>`;
}

const browser = await chromium.launch();
const page = await browser.newPage();
async function draw(svg, size) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<style>body{margin:0}svg{display:block;width:100vw;height:100vh}</style>${svg}`,
  );
  return page.screenshot();
}
const save = (name, data) => writeFileSync(new URL(`../public/${name}`, import.meta.url), data);

save('apple-touch-icon.png', await draw(appIcon(0.86), 180));
save('icon-192.png', await draw(appIcon(0.86), 192));
save('icon-512.png', await draw(appIcon(0.86), 512));
save('icon-maskable-512.png', await draw(appIcon(0.66), 512));

// A browser tab is too small for the sun, so it keeps the plain mark. An .ico file is a small table
// of PNG pictures.
const mark = readFileSync(new URL('../public/icon.svg', import.meta.url), 'utf8');
const sizes = [16, 32, 48];
const pictures = [];
for (const size of sizes) pictures.push(await draw(mark, size));
await browser.close();
const table = Buffer.alloc(6 + 16 * sizes.length);
table.writeUInt16LE(1, 2);
table.writeUInt16LE(sizes.length, 4);
let offset = table.length;
pictures.forEach((png, i) => {
  const at = 6 + 16 * i;
  table.writeUInt8(sizes[i], at);
  table.writeUInt8(sizes[i], at + 1);
  table.writeUInt16LE(1, at + 4);
  table.writeUInt16LE(32, at + 6);
  table.writeUInt32LE(png.length, at + 8);
  table.writeUInt32LE(offset, at + 12);
  offset += png.length;
});
save('favicon.ico', Buffer.concat([table, ...pictures]));
