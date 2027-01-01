import { clamp } from './math';
import type { Input, Racer } from './physics';
import { shoreDistance, shoreWall } from './shore';
import type { WaterProfile } from './water';

/** How far the hull is held below its normal waterline, in meters. */
const DEPTH = 2.6;
/** Closing speed with the water that takes the craft under, in m/s. A fall of about 1.4 meters. */
export const PLUNGE = 5.2;
const LONGEST = 1.7;
/** Extra speed lost under water, per second. At full throttle it settles near 20 m/s. */
export const DIVE_DRAG = 0.3;

const eased = (min: number, max: number, value: number) => {
  const t = clamp((value - min) / (max - min), 0, 1);
  return t * t * (3 - 2 * t);
};

/**
 * Only a push in the air is a dive. Weight that was forward all along just holds the craft down, or
 * a rider who leans forward over waves would go under again and again. A moment early still counts.
 */
export const meansDive = (r: Pick<Racer, 'air'>) => r.air.pressed < 0.3;

/**
 * A dive starts at touchdown: down from a real jump, bow first, with the rider leaning forward.
 * Skimming the surface with the bow down is only a carve.
 */
export function startDive(r: Racer, input: Input, speed: number, closing: number): void {
  const { air } = r;
  const able =
    r.recovery.phase === 'riding' && !air.armed && !r.onRamp && !r.finished && meansDive(r);
  if (!able || closing < PLUNGE || input.lean > -0.7 || air.dive < 0.25 || speed < 11) return;
  // A longer fall carries the hull down faster.
  Object.assign(air, {
    diving: true,
    rising: false,
    diveClock: 0,
    under: clamp(closing / 16, 0, 0.7),
  });
}

/**
 * Holding forward keeps the craft under. Letting go, running out of time or running out of speed
 * sends it back up, and it leaves the water with whatever depth it had.
 */
export function stepDive(r: Racer, input: Input, speed: number, dt: number): void {
  const { air } = r;
  if (air.diving) {
    air.diveClock += dt;
    const able = r.recovery.phase === 'riding' && !air.armed && !r.onRamp && !r.finished;
    if (!able || input.lean > -0.4 || speed < 9 || air.diveClock > LONGEST) {
      air.diving = false;
      air.rising = able;
      air.diveClock = 0;
    }
  }
  air.under += (Number(air.diving) - air.under) * (1 - Math.exp(-dt * (air.diving ? 7 : 10)));
  if (air.under < 0.001) air.under = 0;
}

/** Upward acceleration on a craft that is under water or on its way back up. */
export function diveForce(
  r: Racer,
  lean: number,
  buoyancy: number,
  waterline: number,
  surfaceVelocity: number,
  surface: WaterProfile,
): number {
  const { air } = r;
  let force = buoyancy;
  if (air.rising) {
    // Buoyancy alone would fire the hull out. A steady push makes the leap grow with the depth,
    // and pulling back as it comes up turns the leap into a proper jump.
    if (r.y < waterline + 0.1) force = 17.5 + 5 * clamp(lean, 0, 1);
    else air.rising = false;
  }
  if (air.under > 0) {
    // Beaches shelve up under the hull. Dock walls go straight down.
    const away = shoreDistance(r.x, r.z, surface.shore),
      room = Math.max(shoreWall(r.x, r.z, surface.shore), eased(4, 16, away));
    const error = waterline - DEPTH * room - r.y;
    const hold = 9.81 + clamp(error * 40 - (r.vy - surfaceVelocity) * 10, -75, 30);
    force += (hold - force) * air.under;
  }
  return force;
}

/** Deep enough for a floating mine, a wave or a low gate to pass overhead. */
export const submerged = (r: Racer, water: number) => r.wet > 0 && r.y < water - 1.15;
