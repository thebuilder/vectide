import type { Difficulty, Input, Racer } from './physics';

const FLIP = Math.PI * 2;

/**
 * Rivals flip off steep ramps on some laps, because slope decides airtime and those give close to
 * two seconds. They leave shallow ramps and wave jumps alone. The lap and racer number pick the jump, which keeps races repeatable.
 */
export function aiStunt(r: Racer, difficulty: Difficulty, slope: number): Partial<Input> {
  if (difficulty === 'easy' || r.finished) return {};
  if (r.air.armed)
    // Let go a little early, because the turn needs a moment to stop.
    return { steer: 0, lean: Math.abs(r.air.pitch) < FLIP - 0.75 ? 1 : 0 };
  const every = difficulty === 'expert' ? 2 : 3;
  if (!r.onRamp || slope < 0.33 || (r.id + r.lap + r.nextGate) % every !== 0) return {};
  return Math.hypot(r.vx, r.vz) > 20 ? { trick: 1 } : {};
}
