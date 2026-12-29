import type { Sluice } from './course-layout';
import { submerged } from './dive';
import { clamp } from './math';
import type { Racer } from './physics';
import type { Point } from './tracks';

/** How far the steel or the ice reaches below the surface. */
export const SLUICE_DRAFT = 0.6;

export function sluiceOutline({ x, z, tx, tz, width, thickness }: Sluice): Point[] {
  const w = width / 2,
    t = thickness / 2;
  // The same winding as the docks.
  return [
    [-t, w],
    [t, w],
    [t, -w],
    [-t, -w],
  ].map(([along, side]) => ({ x: x + tx * along - tz * side, z: z + tz * along + tx * side }));
}
/** Room for the humps and the snow on top, and for the edge of the picture. */
const CLEARANCE = 1.9,
  /** Meters over which the camera climbs before the edge, and comes down after it. */
  CLIMB = 13;
/**
 * How far the chase camera has to rise so it goes over the ice or the steel while the rider goes
 * under it. It would fly straight through otherwise.
 */
export function overSluice(
  camera: { x: number; y: number; z: number },
  sluices: readonly Sluice[] = [],
): number {
  let lift = 0;
  for (const { x, z, tx, tz, width, thickness, height } of sluices) {
    const dx = camera.x - x,
      dz = camera.z - z,
      along = Math.max(0, Math.abs(dx * tx + dz * tz) - thickness / 2 - 1),
      side = Math.max(0, Math.abs(dz * tx - dx * tz) - width / 2 - 1),
      near = clamp(1 - Math.hypot(along, side) / CLIMB, 0, 1);
    lift = Math.max(lift, (height + CLEARANCE - camera.y) * near * near * (3 - 2 * near));
  }
  return lift;
}
/**
 * A craft under the gate is held down until it is through, so a dive that ends a moment early
 * scrapes along instead of hitting the far edge from below. Everyone else meets a steel wall.
 */
export function blocksSluice(r: Racer, sluice: Sluice, water: number): boolean {
  const dx = r.x - sluice.x,
    dz = r.z - sluice.z,
    along = Math.abs(dx * sluice.tx + dz * sluice.tz),
    side = Math.abs(dz * sluice.tx - dx * sluice.tz);
  if (along > sluice.thickness / 2 + 2 || side > sluice.width / 2 + 2) return false;
  if (r.y > sluice.height) return false;
  if (!submerged(r, water)) return true;
  if (along < sluice.thickness / 2 + 1.6 && r.y > water - 1.3) {
    r.y = water - 1.3;
    r.vy = Math.min(0, r.vy);
  }
  return false;
}
