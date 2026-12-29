import type { Racer } from './physics';
import type { Point, Track } from './tracks';
import { courseStyle } from './course-style';

export type OrcaKind = 'female' | 'male' | 'calf';
/** What the pod does on a lap: far out at sea, up for air beside the course, or that and a leap. */
export type OrcaAct = 'far' | 'near' | 'breach';
const ACTS: OrcaAct[] = ['far', 'near', 'breach'];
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
  /** Beside the course they show a little more of their backs. */
  SHOW = -0.7,
  DIVE = 4,
  /** A craft that will come this close within two seconds makes them dive. */
  SHY = 22;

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
    orca('calf', -1.5, -3.6, 3.7),
    orca('male', -11, 5.5, 3),
    orca('female', -17, -2.5, 2.2),
  ];
  private act?: { kind: OrcaAct; start: number };
  /** Seconds since they came. */
  age = 0;
  private met = 0;
  private time = -Infinity;
  private stage;
  private cue: Point;
  constructor(track: Track) {
    this.stage = courseStyle(track.id).orcas!;
    this.cue = track.points[Math.round(this.stage.cue * track.points.length)];
  }
  get showing() {
    return this.act?.kind;
  }
  update(time: number, player: Racer, racers: readonly Racer[] = [player], calm = false) {
    const { act: before, stage, cue } = this,
      dt = Math.min(0.1, Math.max(0, time - this.time)),
      lap = Math.max(1, player.lap);
    if (time < this.time) this.act = undefined;
    if (time < this.time) this.met = 0;
    this.time = time;
    if (lap !== this.met && Math.hypot(player.x - cue.x, player.z - cue.z) < 22) {
      this.met = lap;
      const kind = orcaAct(lap);
      this.act = { kind: calm && kind === 'breach' ? 'near' : kind, start: time };
    }
    const { act } = this;
    if (!act) {
      if (before) for (const a of this.animals) a.visible = false;
      return;
    }
    const age = (this.age = time - act.start),
      [from, to] = stage[act.kind],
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
      // Nobody can steer in the air, so the leap waits for clear water instead.
      const wary = racers.some((r) =>
        [0, 0.7, 1.4, 2].some((s) => Math.hypot(r.x + r.vx * s - a.x, r.z + r.vz * s - a.z) < SHY),
      );
      if (leaps) {
        if (a.leap! < 1.2 && wary) a.visible = false;
        continue;
      }
      const goal = wary || age > lasts ? DEEP : act.kind === 'far' ? 0 : SHOW,
        step = DIVE * dt * (wary ? 1.5 : 1);
      a.sink += Math.max(-step, Math.min(step, goal - a.sink));
    }
    if (age > lasts + 2.5) this.act = undefined;
    if (!this.act) for (const a of this.animals) a.visible = false;
  }
}
