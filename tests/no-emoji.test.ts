import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

/** Phones draw many symbol characters as emoji, so icons are always drawn as vectors. */
const EMOJI = /\p{Extended_Pictographic}|\u{FE0F}|[\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}]/u;

it('uses no emoji, or symbols that phones turn into emoji', () => {
  const files = [
    'index.html',
    ...readdirSync('src', { recursive: true, encoding: 'utf8' })
      .filter((file) => /\.(ts|css)$/.test(file))
      .map((file) => `src/${file}`),
  ];
  expect(files.length).toBeGreaterThan(50);
  expect(files.filter((file) => EMOJI.test(readFileSync(file, 'utf8')))).toEqual([]);
});
