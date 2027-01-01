import { flightTime } from '../src/game/aerial';
import { GhostRecorder, type Ghost } from '../src/game/ghost';
import { launch } from '../src/game/launch';
import { Pickups } from '../src/game/pickups';
import {
  aiInput,
  angle,
  createRacer,
  stepRacer,
  updateProgress,
  type Difficulty,
  type Input,
  type Racer,
} from '../src/game/physics';
import { nearestOnLeg, routePoint, type Track } from '../src/game/tracks';

/** How a simulated rider takes a lap. */
export interface Style {
  difficulty: Difficulty;
  effort: number;
  /** Full throttle at most. */
  throttle: number;
  /** Strength of the start boost. */
  start: number;
  /** Starts to slide in bends of more than this, in radians, and lets go this far before the end. */
  drift: number;
  release: number;
  /** Flips in jumps that last this many seconds longer than the flip takes. */
  daring: number;
  /** Rivals pick a lane by this number. */
  lane: number;
}

const dt = 1 / 120,
  /** The sea has moved for the three seconds of the countdown when the clock starts. */
  COUNTDOWN = 3,
  TURN = Math.PI * 2;

/** Rides one lap of the time trial from the grid, with the same physics and no help. */
export function rideLap(track: Track, style: Style): { ghost: Ghost; lap: number } | undefined {
  const r = createRacer(track, 0),
    recorder = new GhostRecorder(),
    gates: number[] = [],
    // Only for the sea: on Ice Floes the glacier sends its wave through a solo lap too.
    water = new Pickups(track, false);
  let sliding = 0,
    flips = 0;
  const control = (time: number): Input => {
    r.id = style.lane;
    const input = aiInput(r, track, [r], style.difficulty, style.effort);
    r.id = 0;
    input.trick = 0;
    input.throttle = Math.min(input.throttle, style.throttle);
    if (r.air.armed && flips) {
      const turned = r.air.pitch + r.pitch < flips * TURN - 0.6;
      return { ...input, steer: 0, lean: Number(turned) };
    }
    flips = 0;
    if (r.wet === 0 && !r.onRamp && r.body.airtime > 0.05) {
      const flight = flightTime(r, time, track);
      if (flight > 1 + style.daring) {
        flips = flight > 1.75 + style.daring ? 2 : 1;
        return { ...input, steer: 0, lean: 1, trick: 1 };
      }
      return input;
    }
    return slide(r, input);
  };
  const slide = (r: Racer, input: Input): Input => {
    const speed = Math.hypot(r.vx, r.vz),
      at = nearestOnLeg(track, r, r.nextGate),
      heading = (ahead: number) => {
        const a = routePoint(track, at + ahead),
          b = routePoint(track, at + ahead + 3);
        return angle(Math.atan2(b.x - a.x, b.z - a.z) - r.yaw);
      };
    const left = heading(speed * 1.5);
    if (sliding) {
      if (left * sliding < style.release || speed < 12) sliding = 0;
    } else if (Math.abs(left) > style.drift && speed > 18 && Math.abs(heading(speed * 0.5)) > 0.25)
      sliding = Math.sign(left);
    return sliding
      ? { ...input, throttle: 1, brake: 1, steer: sliding * Math.max(0.5, Math.abs(input.steer)) }
      : input;
  };
  launch(r, style.start);
  for (let i = 1; i < 120 * 110; i++) {
    const time = i * dt,
      before = { x: r.x, z: r.z };
    water.waterTime = time + COUNTDOWN;
    stepRacer(r, control(time + COUNTDOWN), track, time + COUNTDOWN, dt, 1, water.surface);
    if (updateProgress(r, before, track, time, 1)) {
      recorder.split(time);
      gates.push(time);
    }
    recorder.sample(r, time);
    if (r.recovery.crashes) return;
    if (r.finished) return { ghost: recorder.finish(time)!, lap: time - gates[0] };
  }
}
