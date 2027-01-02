import { meansDive, PLUNGE } from './dive';
import { clamp } from './math';
import type { Input, Racer } from './physics';

export interface HandlingForces {
  waveLift: number;
  airLift: number;
  airDrag: number;
  pitchAcceleration: number;
  steering: number;
  braking: number;
  /** How quickly a drift bends the course toward the bow, without costing speed. */
  carve: number;
  lateralGrip: number;
}

/** How much of a dive a fall is: nothing off an ordinary wave, all of it from about two meters up. */
function plunge(vy: number, clearance: number): number {
  if (vy >= 0) return 0;
  const closing = Math.sqrt(vy * vy + 2 * 9.81 * Math.max(0, clearance));
  return clamp((closing - PLUNGE) / 1.2, 0, 1) * clamp(-vy / 3, 0, 1);
}

/** Pure handling policy. The physics step owns smoothing and integration. */
export function calculateHandling(
  r: Readonly<
    Pick<
      Racer,
      'lean' | 'steer' | 'wet' | 'onRamp' | 'pitch' | 'pitchVelocity' | 'vy' | 'air' | 'body'
    >
  >,
  { brake, throttle }: Pick<Input, 'brake' | 'throttle'>,
  speed: number,
  slope: number,
  buoyancy: number,
  /** How far the craft is above its waterline, in meters. */
  clearance: number,
): HandlingForces {
  const trim = r.air.armed ? 0 : r.lean;
  const waterTrim = r.onRamp ? 0 : trim;
  const airborne = r.wet === 0 && !r.onRamp;
  const moving = clamp((speed - 4) / 14, 0, 1);
  // Boost only the rising face's existing launch force, never flat-water lift.
  const waveLift = waterTrim * clamp(slope * 3, 0, 1) * moving * Math.max(0, buoyancy - 9.81) * 0.8;
  // Gliding expires, remains weaker than gravity, and costs speed. Coming down sooner always works.
  const airControl = airborne ? moving * (trim > 0 ? clamp(1 - r.body.airtime / 1.2, 0, 1) : 1) : 0;
  const airLift = trim * (trim > 0 ? 3.8 : 5.5) * airControl;
  // Follow the arc on the way up, then present the planing surface on descent.
  // Lean can override this trim. Stunts keep their independent rotation.
  let pitchAcceleration = -2.5 * r.pitch - 2.8 * r.pitchVelocity;
  if (!r.air.armed) {
    if (airborne) {
      const arc = clamp(Math.atan2(r.vy, Math.max(speed, 12)), -0.08, 0.4);
      // Leaning back raises the bow. Leaning forward only holds the craft down, and keeps it level,
      // until the rider pushes into a fall that is high enough for a dive.
      const target =
        arc + trim * (trim > 0 ? 0.55 : 0.06 + 0.49 * (meansDive(r) ? plunge(r.vy, clearance) : 0));
      pitchAcceleration = (target - r.pitch) * 32 - r.pitchVelocity * 10;
    } else {
      // The hull planes on its stern at speed, so weight on the bow hardly tips it.
      pitchAcceleration +=
        Math.max(r.body.fore, r.body.fore * 0.2) * 4.8 +
        Math.max(trim, trim * 0.2) * (r.wet > 0 ? 4 : 2.5);
    }
  }
  // Only firm braking releases the stern. Light braking retains normal grip.
  const firm = clamp((brake - 0.7) / 0.3, 0, 1),
    drift = r.onRamp ? 0 : firm * Math.abs(r.steer) * clamp((speed - 5) / 10, 0, 1);
  return {
    waveLift,
    airLift,
    airDrag: Math.max(0, airLift) * 0.035,
    pitchAcceleration,
    steering: (1 - brake * 0.2 + drift * 0.5) * (1 - waterTrim * 0.4),
    // With the throttle open the brake only loosens the stern. Without it, it slows the craft down.
    braking: 1.8 - Math.max(drift, firm * throttle) * 1.7,
    carve: drift * 2.1,
    lateralGrip: (1 - drift * 0.86) * (1 - waterTrim * 0.2),
  };
}
