import { angle, type Racer } from './physics';
import type { Pickups } from './pickups';

const RANGE = 75;

export interface Threat {
  /** Direction of the torpedo from the rider's bow, positive to the right. */
  bearing: number;
  distance: number;
}

/** The closest torpedo that is actually on course for this rider. */
export function incomingThreat(items: Pickups, player: Racer): Threat | undefined {
  if (!items.enabled || player.finished) return;
  let nearest: Threat | undefined;
  for (const e of items.state.effects) {
    if (e.kind > 2 || e.owner === player.id) continue;
    const dx = player.x - e.x,
      dz = player.z - e.z,
      distance = Math.hypot(dx, dz);
    if (distance > RANGE || distance >= (nearest?.distance ?? Infinity)) continue;
    const along = dx * Math.sin(e.yaw) + dz * Math.cos(e.yaw),
      miss = Math.abs(dx * Math.cos(e.yaw) - dz * Math.sin(e.yaw));
    // A seeker corrects its course, so it stays dangerous over a much wider cone.
    if (along <= 0 || miss > (e.kind === 2 ? 4 + along * 0.5 : 4)) continue;
    // Positive yaw turns left on screen, so mirror it for the HUD.
    nearest = { bearing: -angle(Math.atan2(-dx, -dz) - player.yaw), distance };
  }
  return nearest;
}
