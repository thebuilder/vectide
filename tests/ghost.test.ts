import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { GhostCraft, GhostRecorder, parseGhost, poseGhost } from '../src/game/ghost';
import { createRacer } from '../src/game/physics';
import { TRACKS } from '../src/game/tracks';

beforeAll(() => {
  const context = new Proxy({}, { get: () => () => ({ addColorStop: () => {} }), set: () => true });
  vi.stubGlobal('document', {
    createElement: () => ({ width: 0, height: 0, getContext: () => context }),
  });
});
afterAll(() => vi.unstubAllGlobals());

const record = (seconds: number) => {
  const r = createRacer(TRACKS[0], 0),
    recorder = new GhostRecorder();
  for (let i = 0; i <= seconds * 120; i++) {
    const time = i / 120;
    r.x = time * 20;
    r.z = -time * 5;
    r.yaw = Math.PI - 0.5 + time;
    recorder.sample(r, time);
  }
  recorder.split(seconds / 2);
  recorder.split(seconds);
  return recorder.finish(seconds);
};
describe('time trial ghost', () => {
  it('replays the recorded lap between samples', () => {
    const ghost = parseGhost(JSON.stringify(record(4)))!,
      r = createRacer(TRACKS[0], 0);
    expect(poseGhost(ghost, r, 1.234)).toBe(true);
    expect(r.x).toBeCloseTo(24.68, 1);
    expect(r.z).toBeCloseTo(-6.17, 1);
    expect(r.yaw).toBeCloseTo(Math.PI - 0.5 + 1.234, 1);
    expect(r.vx).toBeCloseTo(20, 0);
    expect(poseGhost(ghost, r, 4.2)).toBe(false);
    expect(ghost.splits).toEqual([2, 4]);
  });
  it('fits in browser storage and skips runs that are too long', () => {
    expect(JSON.stringify(record(60)).length).toBeLessThan(60_000);
    expect(record(181)).toBeUndefined();
  });
  it('drives a whole craft without disturbing the rider it races', () => {
    const player = createRacer(TRACKS[0], 0),
      craft = new GhostCraft(record(4)!, TRACKS[0]);
    player.x = 200;
    const before = JSON.stringify(player);
    craft.update(1, 1 / 60, player);
    expect(craft.object.visible).toBe(true);
    expect(craft.gap(0, 2.5)).toBeCloseTo(0.5);
    expect(craft.gap(9, 2.5)).toBeUndefined();
    craft.update(5, 1 / 60, player);
    expect(craft.object.visible).toBe(false);
    expect(JSON.stringify(player)).toBe(before);
    craft.dispose();
  });
  it('ignores damaged data', () => {
    for (const text of [null, '', '{', '{}', '{"poses":[1,2],"splits":[1]}', '{"poses":["a"]}'])
      expect(parseGhost(text)).toBeUndefined();
  });
});
