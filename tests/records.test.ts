import { afterEach, expect, it, vi } from 'vitest';
import { readBest, saveBest } from '../src/records';

afterEach(() => vi.unstubAllGlobals());

it('keeps a best lap for each course, mode and pickups setting', () => {
  const saved = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => saved.set(key, value),
  });
  expect(readBest('harbor', 'race', true)).toBe(Infinity);
  saveBest('harbor', 'race', true, 39.583);
  expect(readBest('harbor', 'race', true)).toBe(39.583);
  expect(readBest('harbor', 'race', false)).toBe(Infinity);
  expect(readBest('harbor', 'trial', false)).toBe(Infinity);
  expect(readBest('storm', 'race', true)).toBe(Infinity);
  // Laps saved before this file existed must still count.
  expect([...saved.keys()]).toEqual(['vectide:best:v19:harbor:race-v2:pickups']);
  saved.set('vectide:best:v19:harbor:race-v2:pickups', 'broken');
  expect(readBest('harbor', 'race', true)).toBe(Infinity);
});
