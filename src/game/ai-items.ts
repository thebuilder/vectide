import type { Racer } from './physics';

const PATIENCE = 10;

/**
 * Rivals look for a target twice a second, each on their own clock. If nothing turns up they use the
 * item anyway after a while, so a held item never blocks them from collecting the next one.
 */
export function aiUsesItem(
  r: Racer,
  racers: readonly Racer[],
  time: number,
  dt: number,
  threatened = false,
): boolean {
  if (!r.item || Math.hypot(r.vx, r.vz) < 5) return false;
  const clock = time + r.id * 1.9;
  if (clock % PATIENCE < dt) return true;
  if (clock % 0.5 >= dt) return false;
  if (r.item === 4 || r.item === 5) return r.wet > 0 && Math.abs(r.steer) < 0.25;
  // The half-second look round means a torpedo fired from close by still beats the shield.
  if (r.item === 7) return threatened;
  const fx = Math.sin(r.yaw),
    fz = Math.cos(r.yaw);
  return racers.some((other) => {
    if (other === r || other.finished || other.recovery.phase !== 'riding') return false;
    const dx = other.x - r.x,
      dz = other.z - r.z;
    const along = dx * fx + dz * fz,
      side = Math.abs(dx * fz - dz * fx);
    switch (r.item) {
      case 1:
        return along > 6 && along < 55 && side < 1.6;
      case 2:
        return along > 8 && along < 85 && side < along * 0.6;
      case 3:
        return along < -3 && along > -30 && side < 4;
      default:
        return along < -3 && along > -26 && side < 9;
    }
  });
}
