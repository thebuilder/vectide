import { courseStyle } from './course-style';
import { clamp } from './math';
import { angle, raceProgress, type Racer } from './physics';
import { nearestPoint, type Point, type Track } from './tracks';
import { waterHeight, type WaterProfile } from './water';

export const SOUTH = 1.95;
const CENTER = { x: 60, z: 24 },
  /** The open sea runs from the east channel round to the south. */
  EAST = -0.5,
  /** Where the column stands, by its bearing from the middle of the course. */
  RADIUS = { x: 272, z: 262 },
  /** It travels no faster than this, in m/s. */
  DRIFT = 32,
  /** Riders this close to the middle go up. The densest spray ends here. */
  REACH = 16,
  /** Height of the throw above the sea, and how fast the column carries a craft up to it. */
  TOP = 22,
  CLIMB = 11,
  /** Speed of the throw. */
  KICK = 12,
  /** Radius and full turns of the way up. */
  SPIRAL = 7,
  TURNS = 1.75;

export const spoutPosition = (bearing: number) => ({
  x: CENTER.x + Math.cos(bearing) * RADIUS.x,
  z: CENTER.z + Math.sin(bearing) * RADIUS.z,
});

/** The bearing that puts the column ahead of a rider, on the seaward side of the course. */
export function spoutBearing(rider: Point) {
  const at = Math.atan2(rider.z - CENTER.z, rider.x - CENTER.x);
  // Riders go counterclockwise, so the sea ahead of them is about a quarter turn back.
  const ahead = Math.atan2(Math.sin(at - 1.7), Math.cos(at - 1.7));
  // On the way home, opposite the open sea, it returns south to meet the next lap.
  return ahead < -1.6 ? SOUTH : clamp(ahead, EAST, SOUTH);
}

/** A waterspout that travels ahead of the leader and throws anyone who rides into it. */
export class Spout {
  bearing = SOUTH;
  readonly active: boolean;
  constructor(private track: Track) {
    this.active = courseStyle(track.id).showpieces.includes('waterspout');
  }
  get position() {
    return spoutPosition(this.bearing);
  }
  /** Distance from a rider to the middle of the column. */
  distance(r: Point) {
    const { x, z } = this.position;
    return this.active ? Math.hypot(r.x - x, r.z - z) : Infinity;
  }
  place(rider: Point) {
    this.bearing = spoutBearing(rider);
  }
  drift(racers: Racer[], dt: number) {
    if (!this.active || !racers.length) return;
    const leader = racers.reduce((a, b) =>
      raceProgress(b, this.track) > raceProgress(a, this.track) ? b : a,
    );
    // It waits for a rider who leaves the course to reach it.
    const near = Math.min(...racers.map((r) => this.distance(r)));
    const speed = DRIFT * clamp((near - 35) / 50, 0, 1);
    const step = (speed / RADIUS.x) * dt;
    // Eases in and out, so the column never starts or stops with a jerk.
    this.bearing += clamp((spoutBearing(leader) - this.bearing) * 0.5 * dt, -step, step);
  }
  holds(r: Racer, time: number, surface: WaterProfile = this.track) {
    const distance = this.distance(r);
    if (distance > REACH + 10 || r.recovery.phase !== 'riding' || r.finished) return false;
    const height = r.y - waterHeight(r.x, r.z, time, surface);
    // Its grip reaches further once a craft has left the water.
    return height < TOP && distance < REACH + clamp(height * 5, 0, 10);
  }
  /**
   * Carry a rider up in a spiral, then throw them back to the course. Everything follows from the
   * height, so a client that replays its own input needs no extra state.
   */
  lift(r: Racer, time: number, dt: number, surface: WaterProfile = this.track) {
    if (!this.holds(r, time, surface)) return;
    const height = Math.max(0, r.y - waterHeight(r.x, r.z, time, surface)),
      { x, z } = this.position,
      target = this.landing(r),
      exit = Math.atan2(target.x - x, target.z - z),
      left = 1 - Math.min(1, height / TOP),
      // The spiral ends facing the course.
      heading = exit - left * TURNS * Math.PI * 2,
      follow = 1 - Math.exp(-dt * 6),
      around = (TURNS * Math.PI * 2 * CLIMB * SPIRAL) / TOP;
    const vx =
        Math.sin(heading) * around + clamp((x - Math.cos(heading) * SPIRAL - r.x) * 4, -25, 25),
      vz = Math.cos(heading) * around + clamp((z + Math.sin(heading) * SPIRAL - r.z) * 4, -25, 25);
    r.vx += (vx - r.vx) * follow;
    r.vz += (vz - r.vz) * follow;
    r.vy += (CLIMB - r.vy) * follow;
    r.yaw += angle(heading - r.yaw) * follow;
    r.pitch += (0.25 - r.pitch) * follow;
    r.roll += (-0.4 * left - r.roll) * follow;
    r.pitchVelocity = r.rollVelocity = r.yawVelocity = 0;
    // The throw comes a little before the grip ends, so no step can miss it.
    if (height < TOP - 1) return;
    // Enough time in the air for a few flips, and enough speed to come down by the course.
    const flight = KICK / 9.81 + Math.sqrt((2 * (TOP + KICK ** 2 / 19.62)) / 9.81),
      out = Math.atan2(target.x - r.x, target.z - r.z),
      speed = clamp(Math.hypot(target.x - r.x, target.z - r.z) / flight, 18, 36);
    r.vx = Math.sin(out) * speed;
    r.vz = Math.cos(out) * speed;
    r.vy = KICK;
    r.yaw = out;
    r.air.armed = true;
  }
  /** A place on the course close to the column, before the rider's next gate. */
  private landing(r: Racer): Point {
    const { points, gates } = this.track,
      count = points.length,
      gate = gates[r.nextGate],
      nearest = nearestPoint(this.track, this.position),
      gateAt = gate.routeIndex ?? nearestPoint(this.track, gate),
      ahead = (gateAt - nearest + count) % count,
      along = ahead > count / 2 ? ahead - count - 25 : Math.min(60, ahead - 25);
    return points[(nearest + along + count) % count];
  }
}
