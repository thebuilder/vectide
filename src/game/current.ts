import type { Point } from './tracks';

/** A ribbon of moving water. It follows its path from the first point to the last. */
export interface Current {
  name: string;
  path: Point[];
  width: number;
  /** Meters per second in the middle. */
  speed: number;
}
/** Meters over which a current builds up at its start and dies down at its end. */
const ENDS = 30;
const smooth = (n: number) => {
  const t = Math.max(0, Math.min(1, n));
  return t * t * (3 - 2 * t);
};
const STILL = { x: 0, z: 0 };

/** How fast and which way the water itself moves here, in meters per second. */
export function currentAt(x: number, z: number, currents?: readonly Current[]): Point {
  if (!currents) return STILL;
  let vx = 0,
    vz = 0;
  for (const { path, width, speed } of currents) {
    let length = 0,
      nearest = Infinity,
      at = 0,
      tx = 0,
      tz = 0;
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i],
        dx = path[i + 1].x - a.x,
        dz = path[i + 1].z - a.z,
        span = Math.hypot(dx, dz),
        along = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / span ** 2)),
        away = Math.hypot(x - a.x - dx * along, z - a.z - dz * along);
      if (away < nearest) {
        nearest = away;
        at = length + along * span;
        // Bend from one stretch into the next instead of turning on the spot.
        const from = i > 0 && along < 0.5 ? i - 1 : i,
          to = i < path.length - 2 && along >= 0.5 ? i + 1 : i,
          share = from < i ? 0.5 - along : along - 0.5,
          other = from < i ? from : to,
          ox = path[other + 1].x - path[other].x,
          oz = path[other + 1].z - path[other].z,
          reach = Math.hypot(ox, oz);
        tx = (dx / span) * (1 - share) + (ox / reach) * share;
        tz = (dz / span) * (1 - share) + (oz / reach) * share;
      }
      length += span;
    }
    // Full strength over the middle half, then easing off to the banks.
    const flow =
      speed *
      smooth(2 - (nearest / (width / 2)) * 2) *
      smooth(at / ENDS) *
      smooth((length - at) / ENDS);
    if (flow === 0) continue;
    const n = Math.hypot(tx, tz);
    vx += (tx / n) * flow;
    vz += (tz / n) * flow;
  }
  return { x: vx, z: vz };
}
