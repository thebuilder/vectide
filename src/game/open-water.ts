import { shoreDistance } from './shore';
import type { Track } from './tracks';

/** Whether an animal can swim here without touching a course, optionally with some meters to spare. */
export function openWater(track: Track) {
  const posts = track.gates.flatMap((g) =>
    [-g.width / 2, g.width / 2].map((side) => ({ x: g.x + g.tz * side, z: g.z - g.tx * side })),
  );
  return (x: number, z: number, spare = 0) =>
    shoreDistance(x, z, track.shore) > 5 + spare &&
    track.obstacles.every((o) => Math.hypot(x - o.x, z - o.z) > o.radius + 3 + spare) &&
    track.ramps.every(
      (r) =>
        Math.abs((x - r.x) * r.tx + (z - r.z) * r.tz) > r.length / 2 + 4 + spare ||
        Math.abs((x - r.x) * r.tz - (z - r.z) * r.tx) > r.width / 2 + 4 + spare,
    ) &&
    // The buoys at both ends of a gate drift a little on their lines.
    posts.every((p) => Math.hypot(x - p.x, z - p.z) > 4.5 + spare);
}
