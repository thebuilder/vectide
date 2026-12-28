import type { Track } from './tracks';

/** Past the line of the next gate without having gone through it. */
export function missedGate(track: Track, r: { x: number; z: number; nextGate: number }) {
  const g = track.gates[r.nextGate];
  return !track.practiceRadius && (r.x - g.x) * g.tx + (r.z - g.z) * g.tz > 12;
}

/** The widest way around on any course, past the reed island, runs 57 m from the marked line. */
const OFF_COURSE = 70;

/** Further out than any way around leads, so the rider is heading away from the course. */
export function offCourse(track: Track, r: { x: number; z: number }) {
  return track.points.every((p) => Math.hypot(p.x - r.x, p.z - r.z) > OFF_COURSE);
}
