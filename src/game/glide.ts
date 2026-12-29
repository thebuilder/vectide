import { clamp } from './math';
import type { Input, Racer } from './physics';

/** Share of the drag that a full glide removes. Top speed rises from 26.5 to 28.6 m/s. */
export const GLIDE_RELIEF = 0.14;
const BUILD_SECONDS = 4,
  LOSE_SECONDS = 1.5,
  /** Turning this fast, in radians per second, neither builds nor loses speed. */
  STEADY = 0.3,
  /** Below this the hull is not up on the water yet. */
  MIN_SPEED = 21;

/**
 * The hull rises and slips along easier the longer it runs clean and straight at full throttle.
 * Small corrections slow the gain, a real bend or the brake takes it away, and a jump keeps it.
 */
export function stepGlide(r: Racer, input: Input, speed: number, turnRate: number, dt: number) {
  if (r.recovery.phase !== 'riding') r.glide = 0;
  else if (r.wet > 0.4 || r.onRamp) {
    const driving = input.throttle > 0.9 && input.brake < 0.1 && speed > MIN_SPEED,
      rate = driving
        ? Math.max((1 - Math.abs(turnRate) / STEADY) / BUILD_SECONDS, -1 / LOSE_SECONDS)
        : -1 / LOSE_SECONDS;
    r.glide = clamp(r.glide + rate * dt, 0, 1);
  }
}
