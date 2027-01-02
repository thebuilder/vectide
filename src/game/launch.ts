import { cancelTrickSetup } from './aerial';
import type { Difficulty, Input, Racer } from './physics';

/** Seconds after GO in which a start still counts. */
export const LATE = 0.3;

/** Seconds around GO. Pressing the throttle in this window earns a start boost. */
const EARLY = 0.4,
  PERFECT = 0.1,
  /** Only the first press in the last second counts, so tapping the throttle does not help. */
  WATCH = 1;
const BOOST_POWER = 1.6;

/** Strength of a start from the moment the throttle opened, measured from GO. Zero earns nothing. */
export function launchStrength(at: number): number {
  if (at < -EARLY || at > LATE) return 0;
  const miss = Math.max(0, Math.abs(at) - PERFECT);
  return 1 - 0.75 * (miss / ((at < 0 ? EARLY : LATE) - PERFECT));
}

/**
 * Watches one rider's throttle through the countdown. Riders with an automatic throttle have two
 * other ways to time a start. The brake holds the craft like a clutch, so letting go of it counts as
 * opening the throttle. And with the throttle open, so does a press of the stunt button, which has
 * nothing else to do on the line. Phones label it GO.
 */
export class LaunchTimer {
  private open = true;
  private pressed = true;
  private opened?: number;
  private done = false;

  reset() {
    this.open = this.pressed = true;
    this.opened = undefined;
    this.done = false;
  }
  /** `time` is negative before GO. Returns the strength once, on the step the start is decided. */
  step(input: Input, time: number): number {
    if (this.done) return 0;
    const open = input.throttle * (1 - input.brake) > 0.5,
      pressed = !!input.trick;
    if (open && (!this.open || (pressed && !this.pressed)) && time > -WATCH) this.opened ??= time;
    this.open = open;
    this.pressed = pressed;
    if (time <= 0) return 0;
    this.done = time > LATE || this.opened !== undefined;
    return this.done && open && this.opened !== undefined ? launchStrength(this.opened) : 0;
  }
}

export function launch(r: Racer, strength: number): void {
  if (r.launched || r.passed > 0 || strength <= 0) return;
  r.launched = true;
  r.boost = 0.6 + strength;
  r.boostPower = BOOST_POWER;
  // The press was for the start. The next one is a stunt again.
  cancelTrickSetup(r);
  r.air.spent = true;
  r.air.message = strength === 1 ? 'PERFECT START' : 'GOOD START';
  r.air.messageTime = 2;
}

/** Rivals miss the count sometimes, less often on higher difficulties. */
export function rivalLaunch(difficulty: Difficulty, random = Math.random): number {
  const [chance, best] = { easy: [0, 0], normal: [0.4, 0.7], expert: [0.8, 1] }[difficulty];
  return random() < chance ? best * (0.4 + 0.6 * random()) : 0;
}
