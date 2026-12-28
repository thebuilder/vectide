import { courseStyle } from './course-style';
import { clamp } from './math';
import { angle, raceProgress, type Difficulty, type Input, type Racer } from './physics';
import { nearestPoint, type Point, type Track } from './tracks';
import { waterHeight, type WaterProfile } from './water';

/** It travels no faster than this, in m/s. */
const TOP_SPEED = 16,
  /** It never stands still on the racing line, whatever the rider does. */
  CROSSING = 8,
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

/** One wide turn over the open sea, always forward, that takes two laps. */
const AT_SEA: Point[] = [
  { x: -41, z: 267 },
  { x: 60, z: 280 },
  { x: 165, z: 286 },
  { x: 214, z: 330 },
  { x: 160, z: 384 },
  { x: 40, z: 372 },
  { x: -46, z: 306 },
];
/** The part of the last lap, in laps, in which it reaches the course, crosses it and leaves. */
const LAST_LAP = 2;
/** It aims to be there this much earlier, because it needs a moment to follow. */
const EARLY = 0.03;
/** Where it starts, and where the opening view of the course expects it. */
export const SPOUT_START = AT_SEA[0];

interface Leg extends Point {
  /** Meters traveled, and the race progress in laps at which it should be here. */
  along: number;
  lap: number;
}
/** A place on its way. Some have a time, in laps. */
type Stop = Point & { lap?: number };
/** A smooth line through the given points, one every few meters. */
function curve(points: Point[]) {
  const line: Point[] = [];
  points.slice(1).forEach((c, i) => {
    const b = points[i],
      a = points[i - 1] ?? b,
      d = points[i + 2] ?? c;
    for (let t = 0; t < 1; t += 1 / 16) {
      const at = (key: 'x' | 'z') =>
        b[key] +
        0.5 *
          t *
          (c[key] -
            a[key] +
            t *
              (2 * a[key] -
                5 * b[key] +
                4 * c[key] -
                d[key] +
                t * (3 * (b[key] - c[key]) + d[key] - a[key])));
      line.push({ x: at('x'), z: at('z') });
    }
  });
  return [...line, points.at(-1)!];
}
/** A point on the route between two gates, and the race progress there in the last lap. */
function between(track: Track, gate: number, share: number) {
  const { gates, points } = track,
    from = gates[gate].routeIndex!,
    to = gates[(gate + 1) % gates.length].routeIndex! || points.length;
  return {
    ...points[Math.round(from + (to - from) * share)],
    lap: LAST_LAP + (gate + share) / gates.length - EARLY,
  };
}
/**
 * Its way through a race. In the last lap it cuts across the course twice: after the west approach
 * and on the way home. `swerve`, from 0 to 1, moves both places, so two races are never the same.
 */
function plan(track: Track, swerve: number) {
  const first = between(track, 1, 0.15 + 0.3 * swerve),
    second = between(track, track.gates.length - 1, 0.48 + 0.24 * ((swerve * 7.3) % 1)),
    stops: Stop[] = [
      ...AT_SEA,
      { x: first.x - 6, z: first.z + 84, lap: LAST_LAP - EARLY },
      first,
      // Open water in the middle of the course.
      { x: -58, z: 4, lap: (first.lap + second.lap) / 2 },
      second,
      { x: second.x - 66, z: second.z - 112, lap: LAST_LAP + 1.2 },
    ],
    line = curve(stops),
    legs: Leg[] = [];
  let along = 0;
  line.forEach((p, i) => {
    if (i) along += Math.hypot(p.x - line[i - 1].x, p.z - line[i - 1].z);
    legs.push({ ...p, along, lap: 0 });
  });
  // An even pace at sea, then from one meeting to the next.
  const marks = [
    { index: 0, lap: 0 },
    ...stops.flatMap((stop, i) => (stop.lap ? [{ index: i * 16, lap: stop.lap }] : [])),
  ];
  for (let i = 1; i < marks.length; i++) {
    const a = marks[i - 1],
      b = marks[i],
      start = legs[a.index].along,
      span = legs[b.index].along - start;
    for (let j = a.index; j <= b.index; j++)
      legs[j].lap = a.lap + ((legs[j].along - start) / span) * (b.lap - a.lap);
  }
  const crossings = [first, second].map((stop) => legs[stops.indexOf(stop) * 16].along);
  return { legs, crossings, inland: legs[AT_SEA.length * 16].along };
}
/** Two numbers put the column in the same place for everyone. */
export type SpoutState = [along: number, swerve: number];

/**
 * A waterspout that throws anyone who rides into it. It waits out at sea for two laps, then crosses
 * the course just as the leader gets there.
 */
export class Spout {
  readonly active: boolean;
  private way?: ReturnType<typeof plan>;
  private along = 0;
  private swerve: number;
  constructor(
    private track: Track,
    swerve = Math.random(),
  ) {
    this.active = courseStyle(track.id).showpieces.includes('waterspout');
    // Rounded, so the number survives the trip to the other riders.
    this.swerve = Math.round(swerve * 1000) / 1000;
    if (this.active) this.way = plan(track, this.swerve);
  }
  get state(): SpoutState {
    return [this.along, this.swerve];
  }
  set state([along, swerve]: SpoutState) {
    this.along = along;
    if (!this.active || swerve === this.swerve) return;
    this.swerve = swerve;
    this.way = plan(this.track, swerve);
  }
  get position(): Point {
    return this.ahead(0);
  }
  /** Where it will be this many meters on. */
  private ahead(meters: number): Point {
    if (!this.way) return SPOUT_START;
    const { legs } = this.way,
      along = clamp(this.along + meters, 0, legs.at(-1)!.along),
      i = Math.max(
        1,
        legs.findIndex((leg) => leg.along >= along),
      ),
      a = legs[i - 1],
      b = legs[i],
      t = (along - a.along) / (b.along - a.along);
    return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
  }
  /** Whether it has left the open sea and is among the riders. */
  get inland() {
    return !!this.way && this.along > this.way.inland;
  }
  /** Distance from a rider to the middle of the column. */
  distance(r: Point) {
    const { x, z } = this.position;
    return this.active ? Math.hypot(r.x - x, r.z - z) : Infinity;
  }
  drift(racers: Racer[], dt: number) {
    if (!this.way || !racers.length) return;
    const progress = Math.max(...racers.map((r) => raceProgress(r, this.track))),
      // One lap is 16 in race progress.
      lap = progress / 16,
      { legs, crossings } = this.way,
      goal = (legs.find((leg) => leg.lap >= lap) ?? legs.at(-1)!).along;
    let speed = clamp((goal - this.along) * 1.2, 0, TOP_SPEED);
    if (crossings.some((at) => Math.abs(this.along - at) < 34)) speed = Math.max(speed, CROSSING);
    else if (!this.inland) {
      // Out at sea it waits for a rider who leaves the course to reach it.
      const near = Math.min(...racers.map((r) => this.distance(r)));
      speed *= clamp((near - 35) / 50, 0, 1);
    }
    this.pace += (speed - this.pace) * (1 - Math.exp(-dt * 1.5));
    this.along = Math.min(this.along + this.pace * dt, legs.at(-1)!.along);
  }
  /** Its speed now. It gathers way and slows down gently. */
  private pace = 0;
  /** Steer a rival past the column, behind its back. Better rivals see it coming from further. */
  dodge(r: Racer, input: Input, difficulty: Difficulty): Input {
    const { x, z } = this.position,
      distance = Math.hypot(x - r.x, z - r.z);
    if (!this.inland || distance > { easy: 34, normal: 44, expert: 80 }[difficulty]) return input;
    const bearing = angle(Math.atan2(x - r.x, z - r.z) - r.yaw);
    if (Math.abs(bearing) > 1.7) return input;
    const next = this.ahead(6),
      // Which way it crosses the rider's bow. The water behind it is free.
      moves = (next.x - x) * Math.cos(r.yaw) - (next.z - z) * Math.sin(r.yaw),
      side = Math.sign(Math.abs(bearing) > 0.25 ? bearing : moves || bearing || 1),
      // The angle that leaves room for the widest part of the column.
      spare = side * bearing - Math.asin(Math.min(1, 32 / distance));
    return { ...input, steer: clamp(side * Math.min(side * input.steer, spare * 3), -1, 1) };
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
      along = ahead > count / 2 ? ahead - count - 25 : Math.min(110, ahead - 12);
    return points[(nearest + along + count) % count];
  }
}
