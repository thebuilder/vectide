import { clamp } from './math';
import type { Difficulty, Racer } from './physics';

/** How a rival drives. Effort runs from 0, a relaxed lap, to 1, everything the difficulty allows. */
interface Drive {
  cruise: number;
  corner: number;
  throttle: number;
  power: number;
}
const DRIVES: Record<Difficulty, [relaxed: Drive, flatOut: Drive]> = {
  easy: [
    { cruise: 18.45, corner: 14, throttle: 0.82, power: 1 },
    { cruise: 25, corner: 14, throttle: 1, power: 1 },
  ],
  normal: [
    { cruise: 24, corner: 15, throttle: 1, power: 1 },
    { cruise: 34, corner: 9, throttle: 1, power: 1.18 },
  ],
  expert: [
    { cruise: 28, corner: 17, throttle: 1, power: 1 },
    { cruise: 35, corner: 8, throttle: 1, power: 1.25 },
  ],
};
export function rivalDrive(difficulty: Difficulty, effort: number): Drive {
  const [from, to] = DRIVES[difficulty],
    at = (key: keyof Drive) => from[key] + (to[key] - from[key]) * effort;
  return {
    cruise: at('cruise'),
    corner: at('corner'),
    throttle: at('throttle'),
    power: at('power'),
  };
}

/**
 * Where each rival wants to be, in seconds behind the player, and how hard it may try to get there.
 * The first two fight for the lead. The others string out behind them, so every place is contested.
 */
const PLANS: Record<Difficulty, { slots: number[]; most: number[]; least: number }> = {
  easy: { slots: [2, 4, 7, 10, 13], most: [1, 0.9, 0.7, 0.5, 0.3], least: 0 },
  normal: { slots: [0.4, 1.4, 4, 7, 10], most: [1, 1, 0.85, 0.7, 0.55], least: 0 },
  expert: { slots: [-0.4, 0.4, 2, 4, 6.5], most: [1, 1, 0.95, 0.85, 0.75], least: 0.5 },
};
/** Leaders attack and fall back by this many seconds, so the lead changes hands. */
const SWING = 1.2,
  SWING_PERIOD = 34,
  /** Everyone starts ahead of the player. They give that up over the first lap, not in the first bend. */
  OPENING = 45,
  OPENING_LEAD = 2.5;

/** `behind` is how many seconds the rival trails the player. */
export function rivalEffort(
  r: Racer,
  player: Racer,
  behind: number,
  difficulty: Difficulty,
  time: number,
): number {
  const { slots, most, least } = PLANS[difficulty],
    i = clamp(r.id - 1, 0, slots.length - 1);
  if (r.finished || player.finished) return least;
  const swing = i < 2 ? SWING * Math.sin((time / SWING_PERIOD + i / 2) * Math.PI * 2) : 0,
    opening = clamp(1 - time / OPENING, 0, 1),
    slot = (slots[i] + swing) * (1 - opening) - OPENING_LEAD * opening;
  return clamp(0.4 + (behind - slot) * 0.5, least, most[i]);
}
