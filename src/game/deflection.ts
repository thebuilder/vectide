import type { Racer } from './physics';
import { clamp } from './math';

const MAX_SPIN = 2.6;

/** Add spin around the vertical axis. Water contact damps it out over a few tenths of a second. */
export function spin(r: Racer, amount: number): void {
  r.yawVelocity = clamp(r.yawVelocity + amount, -MAX_SPIN, MAX_SPIN);
}

/**
 * Turn the bow along a wall it has just struck. (nx, nz) points into the wall and `into` is the
 * closing speed. Without this a glancing hit leaves the bow pressed against the wall under throttle.
 */
export function deflect(r: Racer, nx: number, nz: number, into: number): void {
  const fx = Math.sin(r.yaw),
    fz = Math.cos(r.yaw);
  if (into <= 0 || fx * nx + fz * nz < 0.05) return;
  const turn = fz * nx - fx * nz;
  spin(r, (turn > 0 ? -1 : 1) * Math.min(0.25 + into * 0.085, 1.8));
}
