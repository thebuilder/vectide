import { expect, it } from 'vitest';
import { DriftIce } from '../src/game/drift-ice';
import { createRacer } from '../src/game/physics';
import { shoreDistance } from '../src/game/shore';
import { TRACKS } from '../src/game/tracks';
import { waterHeight } from '../src/game/water';

const track = TRACKS[4],
  DT = 1 / 60;
/** Rides straight at a piece from 12 m away, then on for a while. */
function ram(index: number, { speed = 24, aside = 0, height = 0.3, seconds = 1.5, dt = DT } = {}) {
  const ice = new DriftIce(track),
    piece = ice.pieces[index],
    from = { x: piece.x, z: piece.z },
    // Along the water, so the shore stays out of it.
    yaw = [0, 1, 2, 3, 4, 5].reduce((best, a) => (room(from, a) > room(from, best) ? a : best), 0),
    r = createRacer(track, 0);
  const hits = [];
  for (let t = 0; t < seconds; t += dt) {
    const along = -12 + speed * t;
    Object.assign(r, {
      x: from.x + Math.sin(yaw) * along + Math.cos(yaw) * aside,
      z: from.z + Math.cos(yaw) * along - Math.sin(yaw) * aside,
      vx: Math.sin(yaw) * speed,
      vz: Math.cos(yaw) * speed,
      yaw,
    });
    r.y = waterHeight(r.x, r.z, t, track) + height;
    ice.update(t, track, [r]);
    hits.push(...ice.hits.filter((h) => Math.hypot(h.x - from.x, h.z - from.z) < 6));
  }
  return { ice, piece, from, yaw, hits, time: seconds, r };
}
const room = (p: { x: number; z: number }, yaw: number) =>
  Math.min(
    ...[10, 20, 30].map((d) =>
      shoreDistance(p.x + Math.sin(yaw) * d, p.z + Math.cos(yaw) * d, track.shore),
    ),
  );
const pieces = new DriftIce(track).pieces;
const open = pieces
  .map((_, i) => i)
  .filter((i) => Math.max(...[0, 1, 2, 3, 4, 5].map((a) => room(pieces[i], a))) > 12);

it('pushes a piece away from the hull that hits it', () => {
  expect(open.length).toBeGreaterThan(20);
  for (const i of open.slice(0, 20)) {
    const { piece, from, yaw, hits } = ram(i),
      forward = (piece.x - from.x) * Math.sin(yaw) + (piece.z - from.z) * Math.cos(yaw);
    expect(forward, `piece ${i}`).toBeGreaterThan(2);
    expect(Math.hypot(piece.x - from.x, piece.z - from.z), `piece ${i}`).toBeLessThan(45);
    expect(hits.length, `piece ${i}`).toBeGreaterThan(0);
  }
});

it('knocks small pieces further than big ones, and off to the side they were hit on', () => {
  const sorted = [...open].sort((a, b) => pieces[a].size - pieces[b].size),
    speed = (i: number) => {
      const { piece } = ram(i, { seconds: 0.55 });
      return Math.hypot(piece.vx, piece.vz);
    };
  expect(speed(sorted[0])).toBeGreaterThan(speed(sorted.at(-1)!));
  const { piece, from, yaw } = ram(sorted[4], { aside: 1 });
  const side = (piece.x - from.x) * Math.cos(yaw) - (piece.z - from.z) * Math.sin(yaw);
  expect(side).toBeLessThan(-0.5);
  expect(Math.abs(piece.spin)).toBeGreaterThan(0);
});

it('leaves ice alone under a jump, and moves it the same at any frame rate', () => {
  const jump = ram(open[0], { height: 4 });
  expect(jump.piece.x).toBe(jump.from.x);
  expect(jump.hits).toEqual([]);
  const [slow, fast] = [1 / 30, 1 / 144].map((dt) => ram(open[0], { dt, seconds: 1.2 }).piece);
  expect(Math.hypot(slow.x - fast.x, slow.z - fast.z)).toBeLessThan(3);
});

it('keeps the ice off the shore, brings it back, and starts fresh with a new race', () => {
  const { ice, r, time, piece, from } = ram(open[3], { seconds: 2 });
  let t = time;
  Object.assign(r, { x: 0, z: 400 });
  for (; t < 200; t += DT) {
    ice.update(t, track, [r]);
    if (t < 6)
      for (const p of ice.pieces)
        expect(shoreDistance(p.x, p.z, track.shore)).toBeGreaterThan(p.size * 0.4);
  }
  expect(Math.hypot(piece.x - from.x, piece.z - from.z)).toBeLessThan(1);
  expect(ice.pieces.every((p) => !p.awake)).toBe(true);
  const again = ram(open[3]);
  again.ice.update(0, track, []);
  expect(again.ice.pieces.every((p) => p.x === p.home.x && p.z === p.home.z)).toBe(true);
});
