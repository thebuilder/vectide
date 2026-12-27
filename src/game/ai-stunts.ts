import type { Difficulty, Input, Racer } from './physics';

const FLIP = Math.PI * 2;

/**
 * Rivals flip off ramps on some laps. Ramps give a known two seconds of flight; wave jumps do not,
 * so they leave those alone. The lap and racer number pick the jump, which keeps races repeatable.
 */
export function aiStunt(r: Racer, difficulty: Difficulty): Partial<Input> {
  if (difficulty === 'easy' || r.finished) return {};
  if (r.air.armed)
    // The landing assist settles the last part of the rotation.
    return { steer: 0, lean: Math.abs(r.air.pitch) < FLIP - 0.75 ? 1 : 0 };
  const every = difficulty === 'expert' ? 2 : 3;
  if (!r.onRamp || (r.id + r.lap + r.nextGate) % every !== 0) return {};
  return Math.hypot(r.vx, r.vz) > 20 ? { trick: 1 } : {};
}
