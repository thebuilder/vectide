import { clamp } from './math';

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

  read(steer: number, lean: number, armed: boolean): { steer: number; lean: number } {
    const push = Math.hypot(steer, lean),
      sideways = Math.abs(steer),
      upright = Math.abs(lean);
    if (!armed || push < REST) {
      this.axis = undefined;
      return armed ? { steer: 0, lean: 0 } : { steer, lean };
    }
    if (this.axis === 'flip') this.axis = sideways > upright * SWITCH ? 'spin' : 'flip';
    else if (this.axis === 'spin') this.axis = upright > sideways * SWITCH ? 'flip' : 'spin';
    else this.axis = sideways > upright ? 'spin' : 'flip';
    const turn = clamp((push - REST) / (FULL - REST), 0, 1);
    return this.axis === 'spin'
      ? { steer: Math.sign(steer) * turn, lean: 0 }
      : { steer: 0, lean: Math.sign(lean) * turn };
  }
}
