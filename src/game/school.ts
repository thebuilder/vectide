import { DRIFT_STEPS, driftStep } from './drift';
import { aiInput, clamp, type Input, type Racer } from './physics';
import { nearestPoint, type Gate, type Track } from './tracks';

/** Half the straight, and the turn at each end of it. */
const STRAIGHT = 80,
  RADIUS = 50;
const START = 40;
function oval(step: number) {
  const turn = Math.PI * RADIUS,
    lap = 4 * STRAIGHT + 2 * turn;
  return Array.from({ length: Math.round(lap / step) }, (_, i) => {
    let s = (i * step + STRAIGHT - START) % lap;
    if (s < 2 * STRAIGHT) return { x: 0, z: STRAIGHT - s };
    s -= 2 * STRAIGHT;
    if (s < turn) {
      const a = s / RADIUS;
      return { x: RADIUS * (1 - Math.cos(a)), z: -STRAIGHT - RADIUS * Math.sin(a) };
    }
    s -= turn;
    if (s < 2 * STRAIGHT) return { x: 2 * RADIUS, z: s - STRAIGHT };
    const a = (s - 2 * STRAIGHT) / RADIUS;
    return { x: RADIUS * (1 + Math.cos(a)), z: STRAIGHT + RADIUS * Math.sin(a) };
  });
}
const points = oval(1);
const gate = (name: string, x: number, z: number, tx: number, tz: number, width: number): Gate => ({
  name,
  x,
  z,
  tx,
  tz,
  width,
  routeIndex: points.reduce(
    (best, p, i) =>
      Math.hypot(p.x - x, p.z - z) < Math.hypot(points[best].x - x, points[best].z - z) ? i : best,
    0,
  ),
});
/** A calm oval with one ramp in the middle of the back straight. A lap takes about 25 seconds. */
export const SCHOOL: Track = {
  id: 'school',
  name: 'RIDING SCHOOL',
  subtitle: '',
  description: '',
  accent: '#86fadd',
  sky: '#080a20',
  horizon: '#812b48',
  water: '#073438',
  wave: 0.45,
  points,
  gates: [
    gate('Start', 0, START, 0, -1, 36),
    gate('Far turn', RADIUS, -STRAIGHT - RADIUS, 1, 0, 40),
    gate('After the ramp', 2 * RADIUS, 74, 0, 1, 40),
    gate('Home turn', RADIUS, STRAIGHT + RADIUS, -1, 0, 40),
  ],
  landmark: { x: 300, z: -80, tx: 0, tz: 1, width: 56 },
  ramps: [
    {
      x: 2 * RADIUS,
      z: -22,
      tx: 0,
      tz: 1,
      width: 16,
      length: 18,
      baseHeight: -4.2,
      height: 7,
      targetGate: 2,
    },
  ],
  obstacles: [{ x: 375, z: -80, radius: 25 }],
  land: [],
  length: points.length,
};

export const LESSONS = ['steer', 'drift', 'jump', 'flip', 'dive', 'tow', 'item', 'start'] as const;
export type Lesson = (typeof LESSONS)[number];
/** What the rider should do right now. The screen turns each one into words for their device. */
export type Cue =
  | 'steer'
  | 'drift'
  | 'jump'
  | 'jump-lean'
  | 'jump-again'
  | 'flip'
  | 'flip-hold'
  | 'flip-ride'
  | 'flip-lean'
  | 'flip-level'
  | 'flip-again'
  | 'drift-hold'
  | 'drift-release'
  | 'dive'
  | 'dive-hold'
  | 'dive-release'
  | 'dive-again'
  | 'tow'
  | 'item'
  | 'item-use'
  | 'start'
  | 'start-again';

const RAMP = SCHOOL.ramps[0];
const TURN = Math.PI * 2;
/** Real seconds that a finished step stays on screen, and that the next one is read in slow motion. */
const PRAISE = 1.2,
  READING = 2.2;

/**
 * Walks a rider through the moves one at a time. Time slows while they read, and again at the moment
 * a move has to happen, until they do it.
 */
export class School {
  lesson: Lesson = LESSONS[0];
  cue: Cue = 'steer';
  /** Share of the current step that is done. */
  progress = 0;
  /** Set for a moment after each step. */
  praised = false;
  complete = false;
  /** Speed of time to aim for. */
  pace = 1;
  /** Asks the engine to put everyone back on the grid and count down. */
  onGrid: () => void = () => {};
  onDone: () => void = () => {};
  private clock = 0;
  private reading = READING;
  private praise = 0;
  private flying = false;
  private leaned = false;
  private crashes = 0;
  private landings = 0;
  private passed = 0;
  private held = false;
  private missed = 0;

  get number() {
    return LESSONS.indexOf(this.lesson) + 1;
  }
  get withCoach() {
    return this.lesson === 'tow' || this.lesson === 'item';
  }
  skip() {
    if (!this.complete) this.next();
  }
  private pass() {
    if (this.praised) return;
    this.progress = 1;
    this.praised = true;
    this.praise = PRAISE;
    this.onDone();
  }
  private next() {
    this.praised = false;
    const following = LESSONS[this.number];
    if (!following) {
      this.complete = true;
      this.pace = 1;
      return;
    }
    this.lesson = this.cue = following;
    this.progress = this.clock = this.missed = 0;
    this.reading = READING;
    this.flying = this.leaned = this.held = false;
    if (following === 'start') this.onGrid();
  }
  /** Runs once per frame on the real clock, so slow motion never stretches the reading time. */
  tick(real: number) {
    if (this.praised && (this.praise -= real) <= 0) this.next();
    this.reading = Math.max(0, this.reading - real);
  }
  /** Runs once per physics step, after the rider moved. */
  step(r: Racer, input: Input, dt: number, item: { used: boolean }) {
    this.pace = this.reading > 0 && this.lesson !== 'start' ? 0.4 : 1;
    if (this.complete || this.praised) {
      this.pace = 1;
      return;
    }
    switch (this.lesson) {
      case 'steer':
        this.progress = r.passed / 3;
        if (r.passed >= 3) this.pass();
        break;
      case 'drift': {
        // Slide until the first color shows, then let go for the boost.
        const charged = driftStep(r.drift) > 0;
        if (this.held && !r.drift && r.boost > 0) this.pass();
        this.held = charged;
        if (this.praised) break;
        this.cue = charged ? 'drift-release' : r.drift ? 'drift-hold' : 'drift';
        this.progress = charged ? 0.95 : Math.abs(r.drift) / DRIFT_STEPS[0].slide;
        if (charged) this.pace = 0.5;
        break;
      }
      case 'jump':
      case 'flip':
        this.ramp(r, input);
        break;
      case 'dive':
        this.dive(r, input, dt);
        break;
      case 'tow':
        if (r.tow > 0.75) this.clock += dt;
        this.progress = this.clock / 2;
        if (this.clock >= 2) this.pass();
        break;
      case 'item':
        // A press before the crate has opened does nothing, so do not ask for one yet.
        this.cue = r.item && r.itemReadyIn <= 0 ? 'item-use' : 'item';
        this.progress = r.item ? 0.5 : 0;
        if (this.cue === 'item-use') this.pace = 0.35;
        if (item.used) this.pass();
        break;
      case 'start':
        this.grid(r, dt);
    }
  }
  private ramp(r: Racer, input: Input) {
    const flip = this.lesson === 'flip',
      along = (r.x - RAMP.x) * RAMP.tx + (r.z - RAMP.z) * RAMP.tz,
      side = Math.abs((r.x - RAMP.x) * RAMP.tz - (r.z - RAMP.z) * RAMP.tx),
      ahead = r.vx * RAMP.tx + r.vz * RAMP.tz;
    const approach =
      along > -RAMP.length / 2 - 30 &&
      along < RAMP.length / 2 &&
      side < RAMP.width / 2 &&
      ahead > 8;
    if (!this.flying && approach) {
      if (flip) {
        this.held = r.air.buffer > 0;
        this.cue = this.held ? 'flip-ride' : 'flip-hold';
        if (!this.held) this.pace = 0.3;
      } else {
        this.leaned ||= input.lean > 0.4;
        this.cue = 'jump-lean';
        if (!this.leaned) this.pace = 0.3;
      }
    }
    // The deck ends well above the water, so leaving it at speed is a real jump.
    if (!this.flying && along >= RAMP.length / 2 && along < RAMP.length / 2 + 14 && r.wet === 0) {
      this.flying = true;
      this.landings = r.air.landings;
      this.crashes = r.recovery.crashes;
    }
    if (!this.flying) {
      if (!approach && (this.cue.endsWith('-hold') || this.cue.endsWith('-lean')))
        this.cue = this.lesson;
      return;
    }
    if (r.wet === 0 && r.recovery.phase === 'riding') {
      if (!flip) return;
      if (r.air.armed) {
        const turned = Math.abs(r.air.pitch);
        this.cue = turned < TURN - 0.75 ? 'flip-lean' : 'flip-level';
        this.pace = 0.5;
        this.progress = clamp(turned / TURN, 0, 0.95);
      } else if (!input.trick) {
        // It is not too late to press it now.
        this.cue = 'flip-hold';
        this.pace = 0.2;
      }
      return;
    }
    // Back on the water.
    this.flying = false;
    const upright = r.recovery.phase === 'riding' && r.recovery.crashes === this.crashes;
    if (
      upright &&
      (flip ? r.air.landings > this.landings && / ?FLIP/.test(r.air.message) : this.leaned)
    )
      return this.pass();
    this.leaned = this.held = false;
    this.progress = 0;
    this.cue = flip ? 'flip-again' : 'jump-again';
  }
  /** Off the same ramp again: bow down in the air, under at touchdown, and back out. */
  private dive(r: Racer, input: Input, dt: number) {
    const airborne = r.wet === 0 && !r.onRamp && r.body.airtime > 0.12;
    if (this.flying) {
      // The leap back out is the reward, so let them see it before moving on.
      if (r.wet === 0) this.pass();
      else if ((this.clock += dt) > 1.5) this.flying = false;
      return;
    }
    if (r.air.diving) {
      const deep = r.air.under > 0.97;
      this.cue = deep ? 'dive-release' : 'dive-hold';
      this.progress = r.air.under * 0.8;
      if (deep) this.pace = 0.45;
      return;
    }
    if (r.air.rising) {
      this.flying = true;
      this.clock = 0;
      return;
    }
    this.progress = 0;
    if (airborne && r.recovery.phase === 'riding') {
      this.held = true;
      this.cue = 'dive-hold';
      this.pace = input.lean > -0.7 ? 0.25 : 0.7;
    } else if (this.held && (r.wet > 0 || r.recovery.phase !== 'riding')) {
      this.held = false;
      this.cue = 'dive-again';
    }
  }
  private grid(r: Racer, dt: number) {
    if (r.launched) return this.pass();
    this.clock += dt;
    // The boost window closes 0.3 s after GO.
    if (this.clock < 0.6) return;
    this.cue = 'start-again';
    if ((this.missed += dt) < 1.4) return;
    this.clock = this.missed = 0;
    this.onGrid();
  }
  /**
   * The instructor keeps a fixed gap to the rider: just ahead when there is something to show, and
   * half a lap away the rest of the time.
   */
  coachInput(coach: Racer, r: Racer): Input {
    const at = (c: Racer) => nearestPoint(SCHOOL, c),
      gap = (at(coach) - at(r) + points.length) % points.length,
      wanted = this.withCoach ? (this.lesson === 'tow' ? 13 : 30) : points.length / 2,
      behind = gap > points.length * 0.8;
    const target = clamp(
        Math.hypot(r.vx, r.vz) + (behind ? 8 : (wanted - gap) * 0.35),
        this.withCoach ? 12 : 6,
        25,
      ),
      speed = Math.hypot(coach.vx, coach.vz);
    return {
      ...aiInput(coach, SCHOOL, [coach], 'easy'),
      throttle: clamp((target - speed) * 0.4 + 0.6, 0, 1),
      brake: clamp((speed - target - 1) / 10, 0, 0.6),
    };
  }
}
