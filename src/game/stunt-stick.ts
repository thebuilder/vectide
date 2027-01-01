import { clamp } from './math';

/**
 * Keys and gamepads: steering or leaning held through takeoff is not a stunt of its own until the
 * rider lets up.
 */
export class TakeoffHold {
  private carried = 0;
  private armed = false;
  read(steer: number, armed: boolean, pressedInAir: boolean): number {
    if (armed && !this.armed) this.carried = pressedInAir ? 0 : Math.sign(steer);
    this.armed = armed;
    if (!armed || Math.abs(steer) < 0.12 || steer * this.carried < 0) this.carried = 0;
    return this.carried ? 0 : steer;
  }
}

export type StuntAxis = 'flip' | 'spin';
/** Closer to the middle than this the thumb is resting. */
const REST = 0.25;
/** From here on the craft turns at full speed, as it does with a key held down. */
const FULL = 0.6;
/** How much further the thumb has to lean the other way to change from a flip to a spin or back. */
const SWITCH = 1.5;

/**
 * Reads a thumb stick during a stunt. A thumb never moves perfectly straight, so the stick works
 * like two keys: it either flips or spins, whichever way it is pushed the most. Everything else is
 * up to the rider, who starts, stops and reverses the rotation.
 */
export class StuntStick {
  axis?: StuntAxis;
  private armed = false;
  /** Steering and leaning that were already held at takeoff. */
  private carried = 0;
  private carriedLean = 0;

  read(
    steer: number,
    lean: number,
    armed: boolean,
    pressedInAir = false,
  ): { steer: number; lean: number } {
    const push = Math.hypot(steer, lean),
      sideways = Math.abs(steer),
      upright = Math.abs(lean);
    if (armed && !this.armed) {
      this.carried = sideways > REST && !pressedInAir ? steer : 0;
      this.carriedLean = upright > REST && !pressedInAir ? lean : 0;
    }
    this.armed = armed;
    if (!armed || push < REST) {
      this.axis = undefined;
      this.carried = this.carriedLean = 0;
      return armed ? { steer: 0, lean: 0 } : { steer, lean };
    }
    if (this.axis === 'flip') this.axis = sideways > upright * SWITCH ? 'spin' : 'flip';
    else if (this.axis === 'spin') this.axis = upright > sideways * SWITCH ? 'flip' : 'spin';
    else this.axis = sideways > upright ? 'spin' : 'flip';

    // Steering or leaning into a jump is not a stunt until the rider lets up, reverses or pushes on.
    if (steer * this.carried < 0 || sideways > Math.abs(this.carried) + 0.3) this.carried = 0;
    if (lean * this.carriedLean < 0 || upright > Math.abs(this.carriedLean) + 0.3)
      this.carriedLean = 0;
    if (this.axis === 'spin' ? this.carried : this.carriedLean) {
      this.axis = undefined;
      return { steer: 0, lean: 0 };
    }
    const turn = clamp((push - REST) / (FULL - REST), 0, 1);
    return this.axis === 'spin'
      ? { steer: Math.sign(steer) * turn, lean: 0 }
      : { steer: 0, lean: Math.sign(lean) * turn };
  }
}
