import type { WaterPulse } from './water-pulses';

/** The kind of pulse a falling wall of ice sends out. Items use the lower numbers. */
export const CALVED = 6;
const SLOT = 26,
  /** The crack comes first, then the ice hangs for a moment, falls and hits the sea. */
  FALLS = 0.95,
  LANDS = 2.5;
export const CALVING = { slot: SLOT, falls: FALLS, lands: LANDS, z: -182 };
const hash = (n: number) => {
  const x = Math.sin(n * 91.7 + 3.1) * 43758.5453;
  return x - Math.floor(x);
};

/**
 * Which piece of the glacier breaks off, and how long ago it cracked. It depends on the clock
 * alone, so the wave is the same for everyone in an online race.
 */
export function calvingAt(time: number) {
  const slot = Math.floor(time / SLOT),
    at = slot * SLOT + 9 + hash(slot) * 6;
  // Off the first hairpin, clear of the ice wall.
  return { slot, x: 46 + (hash(slot + 0.5) - 0.5) * 34, age: time - at };
}
/** The ring it leaves on the water. The last one can still be running when the next slot starts. */
export function calvingWave(time: number): WaterPulse {
  const { x, age } = calvingAt(time);
  return { kind: CALVED, x, z: CALVING.z, yaw: 0, age: age - LANDS };
}
