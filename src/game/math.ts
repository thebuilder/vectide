export const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
export const angle = (n: number) => Math.atan2(Math.sin(n), Math.cos(n));
/** The same numbers every time, so everyone sees the same scenery. */
export function seededRandom(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

/** Smooth random height for a place, between 0 and 1. `scale` is the meters between hills. */
export function swell(x: number, z: number, scale: number, salt: number) {
  const hash = (i: number, k: number) => {
      const n = Math.sin(i * 127.1 + k * 311.7 + salt * 74.7) * 43758.5453;
      return n - Math.floor(n);
    },
    ease = (t: number) => t * t * (3 - 2 * t),
    [u, v] = [x / scale, z / scale],
    [i, k] = [Math.floor(u), Math.floor(v)],
    [fu, fv] = [ease(u - i), ease(v - k)],
    near = hash(i, k) * (1 - fu) + hash(i + 1, k) * fu,
    far = hash(i, k + 1) * (1 - fu) + hash(i + 1, k + 1) * fu;
  return near * (1 - fv) + far * fv;
}
