import { expect, it } from 'vitest';
import { landAerial, stepAerial } from '../src/game/aerial';
import { createRacer } from '../src/game/physics';
import { StuntStick, TakeoffHold } from '../src/game/stunt-stick';
import { TRACKS } from '../src/game/tracks';

/** Where a thumb is, from an angle in degrees: 0 pulls down, 90 pushes left. */
const at = (degrees: number, push = 1) => {
  const angle = (degrees * Math.PI) / 180;
  return [Math.sin(angle) * push, Math.cos(angle) * push] as const;
};

it('leaves the stick alone outside a stunt', () => {
  const stick = new StuntStick();
  expect(stick.read(0.3, -0.2, false)).toEqual({ steer: 0.3, lean: -0.2 });
  expect(stick.read(0.05, 0, false)).toEqual({ steer: 0.05, lean: 0 });
});

it.each([-30, -15, 15, 30])('a flip pulled %i degrees off straight is only a flip', (off) => {
  const r = createRacer(TRACKS[0], 0),
    stick = new StuntStick();
  Object.assign(r, { pitch: 0, yaw: 0, vx: 0, vz: 20, wet: 0 });
  r.air.armed = true;
  stick.read(0, 0, true);
  for (let frame = 0; frame < 240; frame++) {
    // The thumb wanders while it holds, and lets go when the craft is nearly round.
    const [x, y] = r.air.pitch < 5.2 ? at(off + Math.sin(frame / 9) * 12) : [0, 0];
    stepAerial(r, { throttle: 1, brake: 0, ...stick.read(x, y, true) }, 4, 1 / 120);
  }
  expect(r.air.yaw).toBe(0);
  landAerial(r, -5);
  expect(r.air.message).toBe('BACKFLIP LANDED');
  expect(r.boost).toBeGreaterThan(0.55);
});

it('changes from a flip to a spin when the thumb clearly goes there, and stops in the middle', () => {
  const stick = new StuntStick();
  stick.read(0, 0, true);
  expect(stick.read(...at(20), true)).toEqual({ steer: 0, lean: 1 });
  expect(stick.read(...at(52), true)).toEqual({ steer: 0, lean: 1 });
  expect(stick.read(...at(70), true)).toEqual({ steer: 1, lean: 0 });
  expect(stick.read(...at(40), true)).toEqual({ steer: 1, lean: 0 });
  expect(stick.read(0.1, 0.1, true)).toEqual({ steer: 0, lean: 0 });
  // Straight across the middle reverses at once, which brakes the rotation.
  expect(stick.read(...at(0), true)).toEqual({ steer: 0, lean: 1 });
  expect(stick.read(...at(180), true)).toEqual({ steer: 0, lean: -1 });
});

it('does not turn the steering held at takeoff into a spin', () => {
  const takeoff = () => {
    const stick = new StuntStick();
    stick.read(0.8, 0, false);
    expect(stick.read(0.8, 0, true)).toEqual({ steer: 0, lean: 0 });
    return stick;
  };
  // Rolling the thumb round to a flip never spins on the way.
  const rolling = takeoff();
  for (let angle = 90; angle >= 0; angle -= 5)
    expect(rolling.read(...at(angle), true).steer).toBe(0);
  expect(rolling.read(...at(0), true).lean).toBe(1);
  // Letting up and pushing again spins, and so does steering the other way.
  const again = takeoff();
  again.read(0, 0, true);
  expect(again.read(0.8, 0, true).steer).toBe(1);
  expect(takeoff().read(-0.8, 0, true).steer).toBe(-1);
  // From a light touch of the stick, pushing further is enough.
  const light = new StuntStick();
  light.read(0.4, 0, true);
  expect(light.read(0.95, 0, true).steer).toBe(1);
});

it('leaves the flip to the craft when the rider only leaned back for height', () => {
  const stick = new StuntStick();
  stick.read(...at(25), false);
  expect(stick.read(...at(25), true)).toEqual({ steer: 0, lean: 0 });
  // A new pull is a command.
  stick.read(0, 0, true);
  expect(stick.read(...at(25), true)).toEqual({ steer: 0, lean: 1 });
  expect(new StuntStick().read(...at(25), true, true)).toEqual({ steer: 0, lean: 1 });
});

it('spins at once when the button goes down in the air, but not from steering into a takeoff', () => {
  const held = new TakeoffHold();
  held.read(1, false, false);
  expect(held.read(1, true, false)).toBe(0);
  expect(held.read(0, true, false)).toBe(0);
  expect(held.read(1, true, false)).toBe(1);
  expect(new TakeoffHold().read(1, true, true)).toBe(1);
  expect(new StuntStick().read(1, 0, true, false).steer).toBe(0);
  expect(new StuntStick().read(1, 0, true, true).steer).toBe(1);
});
