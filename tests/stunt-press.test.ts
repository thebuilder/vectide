import { expect, it } from 'vitest';
import { aiInput, createRacer, stepRacer, updateProgress } from '../src/game/physics';
import { TRACKS } from '../src/game/tracks';

const dt = 1 / 120,
  track = TRACKS[2];
/** Follows the usual line on Storm and presses STUNT in between, without choosing a direction. */
function ride(until: number, press: (step: number) => boolean) {
  const r = createRacer(track, 1),
    jumps: { from: number; to: number }[] = [];
  let from = -1,
    turned = 0;
  for (let i = 0; i < until; i++) {
    const before = { x: r.x, z: r.z },
      steer = aiInput(r, track, [r], 'expert', 0.4);
    stepRacer(r, { ...steer, lean: 0, trick: Number(press(i)) }, track, i * dt, dt);
    updateProgress(r, before, track, i * dt, 9);
    turned = Math.max(turned, Math.abs(r.air.pitch), Math.abs(r.air.yaw));
    if (r.wet === 0 && !r.onRamp) {
      if (from < 0) from = i;
    } else if (from >= 0) {
      if ((i - from) * dt > 0.8) jumps.push({ from, to: i });
      from = -1;
    }
  }
  return { jumps, turned, crashes: r.recovery.crashes };
}

it.each([
  ['held through the takeoff and let go', -60, 4],
  ['held all the way', -60, 999],
  ['tapped just before takeoff', -14, -4],
  ['let go half a second early', -110, -54],
  ['tapped in the air', 18, 30],
] as const)('turns a press into a full stunt: %s', (_, down, up) => {
  const jumps = ride(120 * 40, () => false).jumps.slice(0, 5);
  expect(jumps).toHaveLength(5);
  for (const { from, to } of jumps) {
    const { turned, crashes } = ride(
      to + 90,
      (i) => i >= from + down && i < Math.min(to, from + up),
    );
    expect(turned, `jump at ${(from * dt).toFixed(1)} s`).toBeGreaterThan(5);
    expect(crashes).toBe(0);
  }
});
