import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { IdleRider, type Gesture, type IdlePose } from '../src/game/idle';
import { animateJet, createJet, inspectJet } from '../src/game/jets';
import { createRacer } from '../src/game/physics';
import { TRACKS } from '../src/game/tracks';
import { seededRandom } from '../src/game/math';

beforeAll(() => {
  const context = new Proxy({}, { get: () => () => ({ addColorStop: () => {} }), set: () => true });
  vi.stubGlobal('document', {
    createElement: () => ({ width: 0, height: 0, getContext: () => context }),
  });
});
afterAll(() => vi.unstubAllGlobals());

const track = TRACKS[0];
const flat = (p: IdlePose) => [
  p.rise,
  p.side,
  p.twist,
  p.headYaw,
  p.headPitch,
  p.headRoll,
  p.rev,
  ...p.hands.map((h) => h.amount),
];

it('keeps moving while waiting, in small steps', () => {
  const idler = new IdleRider(seededRandom(4)),
    r = createRacer(track, 0),
    seen = new Set<Gesture>();
  let before = flat(idler.update(r, 1 / 60, true, true));
  for (let i = 0; i < 60 * 180; i++) {
    const now = flat(idler.update(r, 1 / 60, true, true));
    now.forEach((value, n) => {
      expect(Math.abs(value)).toBeLessThan(1.2);
      expect(Math.abs(value - before[n])).toBeLessThan(0.12);
    });
    if (idler.doing) seen.add(idler.doing);
    before = now;
  }
  expect([...seen].sort()).toEqual(['neck', 'pat', 'rev', 'shake', 'visor']);
});

it('is back in the riding stance well before the race starts', () => {
  const idler = new IdleRider(seededRandom(1)),
    r = createRacer(track, 0);
  for (let i = 0; i < 120; i++) idler.update(r, 1 / 60, true, true);
  idler.start('wave');
  for (let i = 0; i < 40; i++) idler.update(r, 1 / 60, true, true);
  let pose!: IdlePose;
  for (let i = 0; i < 90; i++) pose = idler.update(r, 1 / 60, false, false);
  expect(flat(pose).every((value) => value === 0)).toBe(true);
  expect(idler.doing).toBeUndefined();
});

it('looks towards whatever goes on nearby, without turning the head right round', () => {
  const r = createRacer(track, 0);
  for (const [bearing, sign] of [
    [1.2, 1],
    [-1.2, -1],
    [2.9, 1],
  ]) {
    const idler = new IdleRider(seededRandom(2)),
      at = {
        x: r.x + Math.sin(r.yaw + bearing) * 20,
        y: r.y + 1,
        z: r.z + Math.cos(r.yaw + bearing) * 20,
      };
    let pose!: IdlePose;
    for (let i = 0; i < 180; i++) pose = idler.update(r, 1 / 60, true, false, at);
    expect(Math.sign(pose.headYaw)).toBe(sign);
    expect(Math.abs(pose.headYaw)).toBeGreaterThan(0.6);
    expect(Math.abs(pose.headYaw)).toBeLessThanOrEqual(1.15);
  }
});

it('reaches every gesture without stretching an arm or losing the pegs', () => {
  const jet = createJet('#86fadd', 1),
    r = createRacer(track, 0);
  for (const kind of ['shake', 'visor', 'pat', 'neck', 'rev', 'wave'] as Gesture[]) {
    const idler = new IdleRider(seededRandom(6));
    const step = () => animateJet(jet, r, 1 / 60, 0, idler.update(r, 1 / 60, true, false));
    for (let i = 0; i < 180; i++) step();
    idler.start(kind);
    for (let i = 0; i < 160; i++) {
      step();
      const { footErrors, handErrors } = inspectJet(jet)!;
      for (const error of [...footErrors, ...handErrors]) expect(error, kind).toBeLessThan(0.02);
    }
  }
});
