import type { Racer } from './physics';
import type { Point, Track } from './tracks';
import { courseStyle, type OrcaPlace } from './course-style';

export type OrcaKind = 'female' | 'male' | 'calf';
/** What the pod does on a lap: up for air beside the course, or that and a leap. */
export type OrcaAct = 'swim' | 'breach';
const ACTS: OrcaAct[] = ['breach', 'swim'];
export const orcaAct = (lap: number) => ACTS[(Math.max(1, lap) - 1) % ACTS.length];

/** They are drawn larger than life, like the dolphins. */
export const ORCA_SCALE = 1.9;
const SPEED = 6.3,
  /** Seconds after the rider comes by, and meters along the way, when the male leaps. */
  LEAPS_AFTER = 1.5,
  LEAP_AT = 16,
  LEAP_LASTS = 5,
  /** How deep they go when they have had enough, and how fast. */
  DEEP = 9,
  /** They show a little more of their backs. */
  SHOW = -0.7,
  DIVE = 4;
/**
 * A craft that comes this close, or will within a second, makes them dive. Riders who turn away in
 * time still see them.
 */
export const SHY = 12;

export interface Orca extends Point {
  kind: OrcaKind;
  /** Meters ahead of the middle of the pod, and to its left. */
  along: number;
  aside: number;
  /** Seconds since it last started up for air. All four are up as the rider comes closest. */
  breath: number;
  yaw: number;
  visible: boolean;
  /** How far below its usual path it swims. */
  sink: number;
  /** Seconds into a leap. */
  leap?: number;
}
const orca = (kind: OrcaKind, along: number, aside: number, breath: number): Orca => ({
  ...{ kind, along, aside, breath },
  ...{ x: 0, z: 0, yaw: 0, visible: false, sink: DEEP },
});

/** Where the orcas of a course are. They keep their distance, and only the clock and riders move them. */
export class OrcaPod {
  readonly animals = [
    orca('female', 0, 0, 0),
    orca('calf', -1.5, -2.8, 3.7),
    orca('male', -11, 3.6, 3),
    orca('female', -17, -2.5, 2.2),
  ];
  private act?: { kind: OrcaAct; start: number; place: OrcaPlace };
  /** Seconds since they came. */
  age = 0;
  private met = 0;
  private time = -Infinity;
  /** Where they come up, in the order of the laps. New for every race. */
  places: OrcaPlace[] = [];
  constructor(
    private track: Track,
    private random: () => number = Math.random,
  ) {
    this.shuffle();
  }
  private shuffle() {
    const all = courseStyle(this.track.id).orcas!;
    this.places = all
      .map((place) => ({ place, at: this.random() }))
      .sort((a, b) => a.at - b.at)
      .map(({ place }) => place);
  }
  /** Where they come up on this lap. */
  place(lap: number) {
    return this.places[(Math.max(1, lap) - 1) % this.places.length];
  }
  get showing() {
    return this.act?.kind;
  }
  update(time: number, player: Racer, racers: readonly Racer[] = [player], calm = false) {
    const before = this.act,
      dt = Math.min(0.1, Math.max(0, time - this.time)),
      lap = Math.max(1, player.lap);
    if (time < this.time) {
      this.act = undefined;
      this.met = 0;
      this.shuffle();
    }
    this.time = time;
    const place = this.place(lap),
      { points } = this.track,
      cue = points[Math.round(place.cue * points.length)];
    if (lap !== this.met && Math.hypot(player.x - cue.x, player.z - cue.z) < 22) {
      this.met = lap;
      const kind = orcaAct(lap);
      this.act = { kind: calm && kind === 'breach' ? 'swim' : kind, start: time, place };
    }
    const { act } = this;
    if (!act) {
      if (before) for (const a of this.animals) a.visible = false;
      return;
    }
    const age = (this.age = time - act.start),
      { from, to } = act.place,
      length = Math.hypot(to.x - from.x, to.z - from.z),
      [dx, dz] = [(to.x - from.x) / length, (to.z - from.z) / length],
      lasts = length / SPEED;
    for (const a of this.animals) {
      const leaps = act.kind === 'breach' && a.kind === 'male';
      if (!dt || age === 0) a.sink = leaps ? 0 : DEEP / 2;
      const along = leaps ? LEAP_AT : age * SPEED + a.along,
        aside = leaps ? 0 : a.aside;
      a.x = from.x + dx * along + dz * aside;
      a.z = from.z + dz * along - dx * aside;
      a.yaw = Math.atan2(dx, dz);
      a.leap = leaps ? age - LEAPS_AFTER : undefined;
      a.visible = leaps ? a.leap! >= 0 && a.leap! < LEAP_LASTS : age < lasts + 2.5;
      // Nobody turns around in the air, so there is no leap when someone is that close.
      const wary = racers.some((r) =>
        [0, 0.35, 0.7, 1].some((s) => Math.hypot(r.x + r.vx * s - a.x, r.z + r.vz * s - a.z) < SHY),
      );
      if (leaps) {
        if (a.leap! < 1.2 && wary) a.visible = false;
        continue;
      }
      const goal = wary || age > lasts ? DEEP : SHOW,
        step = DIVE * dt * (wary ? 1.5 : 1);
      a.sink += Math.max(-step, Math.min(step, goal - a.sink));
    }
    if (age > lasts + 2.5) this.act = undefined;
    if (!this.act) for (const a of this.animals) a.visible = false;
  }
}
