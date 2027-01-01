import { STUNT_BOOST_POWER } from './aerial';
import type { Input, Racer } from './physics';

/** Seconds of sliding for each step of the charge, and the seconds of boost it pays. */
export const DRIFT_STEPS = [
  { slide: 0.4, boost: 0.4 },
  { slide: 0.85, boost: 0.7 },
  { slide: 1.4, boost: 1.05 },
] as const;
/** The jet and the spray take on these colors, as red, green and blue, as the charge builds. */
export const DRIFT_COLORS: [red: number, green: number, blue: number][] = [
  [0.1, 1.5, 2.2],
  [2.4, 1.15, 0.2],
  [2.4, 0.25, 1.3],
];
const FULL = DRIFT_STEPS[2].slide;
/** Sideways speed as a share of the whole. Less than this is only a turn. */
const SLIP = 0.2;
const MIN_SPEED = 10;

/** How many steps of the charge are full, from 0 to 3. */
export const driftStep = (drift: number) =>
  DRIFT_STEPS.filter((s) => Math.abs(drift) >= s.slide).length;

/**
 * Holding the brake in a bend slides the stern out, and the slide builds up a boost that fires when
 * the brake is let go. Only real sideways speed counts, so wiggling down a straight earns nothing.
 * The sign of `r.drift` is the way the slide turns. A hop keeps the charge, and a crash or a change
 * of direction loses it. Returns the step that fired.
 */
export function stepDrift(r: Racer, input: Input, speed: number, lateral: number, dt: number) {
  if (r.recovery.phase !== 'riding' || r.finished) r.drift = 0;
  if (input.brake < 0.3) {
    const step = driftStep(r.drift);
    r.drift = 0;
    if (!step) return 0;
    const { boost } = DRIFT_STEPS[step - 1];
    // A boost that is already running keeps its own power and gains some time.
    if (r.boost > 0 && r.boostPower >= STUNT_BOOST_POWER)
      r.boost = Math.min(4, r.boost + boost / 2);
    else {
      r.boost = boost;
      r.boostPower = STUNT_BOOST_POWER;
    }
    return step;
  }
  const way = Math.sign(input.steer);
  if (way * r.drift < 0 || speed < MIN_SPEED * 0.7) r.drift = 0;
  if (r.wet < 0.4) return 0;
  const sliding =
    input.brake > 0.7 && Math.abs(input.steer) > 0.35 && speed > MIN_SPEED && !r.onRamp;
  if (sliding && Math.abs(lateral) > speed * SLIP)
    r.drift = way * Math.min(FULL, Math.abs(r.drift) + dt);
  // Braking without a slide lets the charge run out.
  else if (!sliding) r.drift = Math.sign(r.drift) * Math.max(0, Math.abs(r.drift) - dt * 3);
  return 0;
}
