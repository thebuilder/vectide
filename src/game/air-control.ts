import { clamp } from './math';
import type { Racer } from './physics';

/** How fast the path turns at full lock, in radians per second. About a quarter of what water allows. */
const TURN = 0.3;
/** Short hops between waves stay as they are. Control comes in over this stretch of airtime. */
const FROM = 0.2,
  FULL = 0.5;

/**
 * Steering in flight. The rider hangs off the side and the whole path bends that way, so a craft
 * thrown off line can still pick where it lands. It turns the speed and never adds any. In a stunt
 * the same input spins the craft instead.
 */
export function steerInAir(r: Racer, dt: number): void {
  if (r.wet > 0 || r.onRamp || r.air.armed || r.recovery.phase !== 'riding') return;
  const speed = Math.hypot(r.vx, r.vz),
    grip = clamp((r.body.airtime - FROM) / (FULL - FROM), 0, 1) * clamp(speed / 12, 0, 1),
    turn = r.steer * TURN * grip * dt,
    sin = Math.sin(turn),
    cos = Math.cos(turn),
    { vx, vz } = r;
  r.vx = vx * cos + vz * sin;
  r.vz = vz * cos - vx * sin;
  r.yaw += turn;
  // Steering against the spin from a hit catches it.
  if (r.yawVelocity * r.steer < 0) r.yawVelocity *= Math.exp(-dt * 5 * Math.abs(r.steer) * grip);
}
