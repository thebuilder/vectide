import { clamp } from './math';
import type { Racer } from './physics';

/** Share of the water and air drag that a full tow removes. Top speed rises from 26.5 to 30.8 m/s. */
export const TOW_RELIEF = 0.26;
const NEAR = 3.5,
  FAR = 24,
  FADE = 16,
  /** Both craft have to be up to speed before there is a wake worth following. */
  LEADER_SPEED = 14,
  FOLLOWER_SPEED = 12,
  BUILD_SECONDS = 0.8,
  /** The tow outlasts the wake for a moment, which is what carries a pass. */
  LINGER_SECONDS = 1.1;

type Craft = Pick<Racer, 'x' | 'y' | 'z' | 'vx' | 'vz' | 'recovery'>;

/** How well `r` sits in the wake of `leader`, from 0 to 1. */
export function towFrom(r: Craft, leader: Craft): number {
  if (r.recovery.phase !== 'riding' || leader.recovery.phase !== 'riding') return 0;
  const speed = Math.hypot(r.vx, r.vz),
    lead = Math.hypot(leader.vx, leader.vz);
  if (speed < FOLLOWER_SPEED || lead < LEADER_SPEED || Math.abs(leader.y - r.y) > 2.5) return 0;
  const ux = r.vx / speed,
    uz = r.vz / speed,
    lx = leader.vx / lead,
    lz = leader.vz / lead;
  if (ux * lx + uz * lz < 0.9) return 0;
  // Two craft on the same arc see each other along the average of their headings, so measuring
  // against it keeps the tow through bends.
  const length = Math.hypot(ux + lx, uz + lz),
    fx = (ux + lx) / length,
    fz = (uz + lz) / length,
    dx = leader.x - r.x,
    dz = leader.z - r.z,
    along = dx * fx + dz * fz;
  if (along < NEAR || along > FAR) return 0;
  const aside = Math.abs(dx * fz - dz * fx),
    // The wake widens with distance.
    width = 1.5 + along * 0.07;
  return clamp((width + 0.8 - aside) / 0.8, 0, 1) * clamp((FAR - along) / (FAR - FADE), 0, 1);
}

/** Builds or releases every rider's tow. Runs once per step, before anyone moves. */
export function stepTows(racers: readonly Racer[], dt: number): void {
  const targets = racers.map((r) =>
    racers.reduce((best, other) => (other === r ? best : Math.max(best, towFrom(r, other))), 0),
  );
  racers.forEach((r, i) => {
    r.tow =
      r.recovery.phase !== 'riding'
        ? 0
        : r.tow < targets[i]
          ? Math.min(targets[i], r.tow + dt / BUILD_SECONDS)
          : Math.max(targets[i], r.tow - dt / LINGER_SECONDS);
  });
}
