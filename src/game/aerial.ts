import type { Input, Racer } from './physics';
import { clamp } from './math';
import { beginRecovery } from './recovery';
import { waterHeight, type WaterProfile } from './water';

export interface AerialState {
  armed: boolean;
  /** How cleanly the bow pierced the water on the last entry, from 0 to 1. */
  dive: number;
  /** Being held under by the rider, and how far that has taken effect. */
  diving: boolean;
  under: number;
  /** On the way back up from a dive. */
  rising: boolean;
  /** Seconds since the craft went under. */
  diveClock: number;
  pitch: number;
  yaw: number;
  pitchVelocity: number;
  yawVelocity: number;
  /** The craft does the stunt by itself, because the rider has pushed no direction yet. */
  auto: boolean;
  /** Where the flip and the spin come to rest, in whole turns. */
  flipTo: number;
  spinTo: number;
  /** Directions that count as pushed already: -1, 0 or 1. */
  leaned: number;
  steered: number;
  /** Seconds the rider leaned forward on the water before this jump, without letting up since. */
  pressed: number;
  /** Seconds that a whip takes, the swing out and back that fits a low hop. 0 for whole turns. */
  whip: number;
  /** How far the whip is, in seconds. */
  swung: number;
  /** This press has had its stunt. The next one takes a new press. */
  spent: boolean;
  /** How long the button has been down on the water. The rider crouches. */
  charge: number;
  /** Seconds that a press still counts for the coming jump. */
  buffer: number;
  landings: number;
  message: string;
  messageTime: number;
}
export function createAerialState(): AerialState {
  return {
    armed: false,
    dive: 0,
    diving: false,
    under: 0,
    rising: false,
    diveClock: 0,
    pitch: 0,
    yaw: 0,
    pitchVelocity: 0,
    yawVelocity: 0,
    auto: false,
    flipTo: 0,
    spinTo: 0,
    leaned: 0,
    steered: 0,
    whip: 0,
    swung: 0,
    pressed: 0,
    spent: false,
    charge: 0,
    buffer: 0,
    landings: 0,
    message: '',
    messageTime: 0,
  };
}
/** Extra engine power after a landed trick. It sits just under the JET BOOST pickup. */
export const STUNT_BOOST_POWER = 1.6;
const MAX_STUNT_BOOST = 2.4;
/**
 * Seconds of boost for a landed trick. Every further turn is worth more than the one before it,
 * because it uses airtime the rider could have spent levelling out.
 */
export function stuntBoost(turns: number, tilt: number, heading: number): number {
  const clean = Math.max(0, 1 - tilt / 0.7) * Math.max(0, heading) ** 2;
  return Math.min(MAX_STUNT_BOOST, 0.6 * turns * (1 + 0.25 * Math.max(0, turns - 1)) * clean);
}
const wrap = (v: number) => Math.atan2(Math.sin(v), Math.cos(v));
const TAU = Math.PI * 2;
export const STUNT_MESSAGE_SECONDS = 2;
/** Seconds of flight that the smallest stunt takes. With less than this left, the button does nothing. */
export const STUNT_ROOM = 0.48;
/** Halfway through a flip the bow reaches this far down, in meters. */
const FLIP_HEIGHT = 1.4;
/** A press this long before takeoff, in seconds, still counts for the jump. */
const EARLY = 0.6;
/** With less flight than this, in seconds, a direction gives a whip as well. */
const DARING = 0.72;
/** A moment to push a direction along with the button before the craft picks a backflip. */
const CHOICE = 0.08;
/** How fast a craft turns, in radians per second: at ease, held by the rider, and at the very most. */
const EASY_TURN = 7,
  HELD_TURN = 8.5,
  QUICK_TURN = 9.5;
/** How fast a turn can be stopped to go the other way, in radians per second squared. */
const BRAKE = 40;
/** And how fast it builds up. */
const GAIN = 50;
/** Flipping and spinning at once, each goes this much slower. */
const SHARED = 0.75;
/** Seconds until a craft this far above the water comes down, if the water stays where it is. */
export const airLeft = (vy: number, clearance: number) =>
  (vy + Math.sqrt(vy * vy + 19.62 * Math.max(0, clearance - 0.5))) / 9.81;
/** Seconds until this craft meets the water, with the waves moving on under its path. */
export function flightTime(r: Racer, t: number, surface: WaterProfile, height = 0.5): number {
  const step = 0.1;
  let before = r.y - waterHeight(r.x, r.z, t, surface) - height;
  if (before <= 0) return 0;
  for (let after = step; after < 4; after += step) {
    const gap =
      r.y +
      (r.vy - 4.905 * after) * after -
      waterHeight(r.x + r.vx * after, r.z + r.vz * after, t + after, surface) -
      height;
    if (gap <= 0) return after - (step * gap) / (gap - before);
    before = gap;
  }
  return 4;
}
/** Clear only takeoff intent; pausing must not release a queued stunt. */
export function cancelTrickSetup(r: Racer): void {
  Object.assign(r.air, { charge: 0, buffer: 0 });
}
/** Let go within this angle of upright and the craft levels out: ahead of it, or back to it. */
const LEVEL_AHEAD = 1.9,
  LEVEL_BACK = 1.6;
/** Let go too far from upright, it only coasts on this slowly. */
const COAST = 3.5;
/** Turns toward a whole turn: builds up speed, brakes before it reverses, and eases out at the end. */
function toward(velocity: number, left: number, rate: number, dt: number): number {
  const target = clamp(left * 14, -rate, rate),
    braking = velocity * left < 0,
    step = (braking ? BRAKE : Math.abs(target) < Math.abs(velocity) ? 160 : GAIN) * dt;
  return velocity + clamp(target - velocity, -step, step);
}
/**
 * One press is one stunt, in the next jump with room for it. It does not matter whether the button
 * goes down before takeoff or in the air, or when it is let go.
 *
 * A direction is the rider's own: the craft turns for as long as it is held, and nothing stops it
 * from going round too far. Letting go near upright levels it out. Without a direction it does one
 * backflip by itself, for half the boost. A hop too low for a turn gets a whip, a swing out and back.
 */
export function stepAerial(
  r: Racer,
  input: Input,
  clearance: number,
  dt: number,
  /** Seconds until the craft is down to this height above the water. */
  timeLeft = (height: number) => airLeft(r.vy, clearance - height + 0.5),
): void {
  const air = r.air,
    request = !!input.trick;
  air.messageTime = Math.max(0, air.messageTime - dt);
  air.buffer = Math.max(0, air.buffer - dt);
  if (!request) air.spent = false;
  // Normalize diagonal input so a stick and digital keys share the same rotation budget.
  const magnitude = Math.max(1, Math.hypot(input.lean, input.steer)),
    lean = Math.abs(input.lean / magnitude) > 0.3 ? Math.sign(input.lean) : 0,
    steer = Math.abs(input.steer / magnitude) > 0.3 ? Math.sign(input.steer) : 0;
  let begins = false;
  if (r.recovery.phase !== 'riding' || r.finished) cancelTrickSetup(r);
  else if (!air.armed) {
    const wanted = request && !air.spent;
    if (wanted) air.buffer = EARLY;
    air.charge = wanted && (r.wet > 0 || r.onRamp) ? Math.min(1, air.charge + dt) : 0;
    if (
      air.buffer > 0 &&
      r.body.airtime > 0.025 &&
      clearance > 0.5 &&
      !r.onRamp &&
      r.wet === 0 &&
      timeLeft(0.5) > STUNT_ROOM
    ) {
      cancelTrickSetup(r);
      Object.assign(air, { armed: true, auto: true, spent: true, buffer: CHOICE });
      Object.assign(air, { flipTo: 0, spinTo: 0, whip: 0, swung: 0, leaned: lean, steered: steer });
    }
  }
  if (!air.armed || r.wet > 0 || r.onRamp || r.recovery.phase !== 'riding' || dt === 0) return;
  if (air.buffer > 0) {
    if (air.buffer > dt) return;
    air.buffer = 0;
    begins = true;
  }
  const pitch = air.pitch + r.pitch,
    water = timeLeft(0.5),
    // The bow is clear of the water for the last part of a flip.
    time = { flip: Math.min(water, timeLeft(FLIP_HEIGHT) + 0.25), spin: water },
    // One turn at top speed, the time to build that up, and a moment to level out.
    fits = (kind: 'flip' | 'spin') =>
      TAU / QUICK_TURN + QUICK_TURN / (2 * GAIN) + (kind === 'flip' ? 0.12 : 0.08) < time[kind];
  if (begins) {
    // A direction held since before the jump picks the stunt, and so does one pushed right after.
    if (lean !== air.leaned || steer !== air.steered) air.auto = !lean && !steer;
    const flip = lean || (steer ? 0 : 1);
    // The craft only begins what it can finish. A rider may cut it finer.
    const own = !air.auto && water > DARING;
    if (flip && (own || fits('flip'))) air.flipTo = flip * TAU;
    if (steer && (own || fits('spin'))) air.spinTo = steer * TAU;
    if (!air.flipTo && !air.spinTo) {
      if (fits('spin')) air.spinTo = (steer || 1) * TAU;
      else air.whip = clamp(water - 0.08, 0.3, 0.75);
    }
    air.leaned = lean;
    air.steered = steer;
  }
  if (air.whip) {
    // When a wave comes up early, the craft swings back sooner.
    const hurry = clamp((air.whip - air.swung) / Math.max(0.05, water - 0.05), 1, 2);
    air.swung = Math.min(air.whip, air.swung + dt * hurry);
    // Out and back, slow at both ends. Low over the water there is no room for the bow to go down.
    const phase = (Math.PI * air.swung) / air.whip,
      swing = Math.min(0.95, air.whip * 1.6) * (air.steered || 1);
    air.yaw = swing * Math.sin(phase) ** 2;
    air.yawVelocity = (swing * Math.PI * Math.sin(2 * phase)) / air.whip;
    return;
  }
  if ((lean && lean !== air.leaned) || (steer && steer !== air.steered)) air.auto = false;
  // A direction held since before the jump is one turn, unless the button stays down with it.
  if (air.auto && request && Math.max(lean * pitch, steer * air.yaw) > Math.PI) air.auto = false;
  air.leaned = lean;
  air.steered = steer;
  const turn = (way: number, position: number, velocity: number, kind: 'flip' | 'spin') => {
    if (air.auto) {
      const left = (kind === 'flip' ? air.flipTo : air.spinTo) - position;
      const needed = Math.abs(left) / Math.max(0.05, time[kind] - 0.12);
      return toward(velocity, left, clamp(needed, EASY_TURN, QUICK_TURN), dt);
    }
    // Flipping and spinning at once, each goes a little slower.
    if (way) return toward(velocity, way * TAU, HELD_TURN * (lean && steer ? SHARED : 1), dt);
    const past = ((position % TAU) + TAU) % TAU,
      forward = Math.abs(velocity) > 0.5 ? velocity > 0 : past > Math.PI,
      ahead = forward ? TAU - past : past;
    if (ahead < LEVEL_AHEAD) return toward(velocity, forward ? ahead : -ahead, HELD_TURN, dt);
    if (TAU - ahead < LEVEL_BACK)
      return toward(velocity, (forward ? -1 : 1) * (TAU - ahead), HELD_TURN, dt);
    return toward(velocity, forward ? TAU : -TAU, COAST, dt);
  };
  air.pitchVelocity = turn(lean, pitch, air.pitchVelocity, 'flip');
  air.yawVelocity = turn(steer, air.yaw, air.yawVelocity, 'spin');
  air.pitch += air.pitchVelocity * dt;
  air.yaw += air.yawVelocity * dt;
}
function rotationLabel(turns: number, name: string): string {
  return `${turns === 1 ? '' : turns === 2 ? 'DOUBLE ' : turns === 3 ? 'TRIPLE ' : `${turns} `}${name}`;
}
export interface LandingSurface {
  slopeX: number;
  slopeZ: number;
  velocity: number;
}

export function landAerial(
  r: Racer,
  entryVelocity: number,
  surface: LandingSurface = { slopeX: 0, slopeZ: 0, velocity: 0 },
): { impact: number; tilt: number } {
  const air = r.air;
  const armed = air.armed;
  // A saved landing within 45 degrees still names the intended rotation.
  const namedFlips = Math.floor((Math.abs(air.pitch) + Math.PI / 4) / TAU);
  const spinDegrees = Math.floor((Math.abs(air.yaw) + Math.PI / 4) / Math.PI) * 180;
  const rotation = Math.max(Math.abs(air.pitch), Math.abs(air.yaw));
  // The visible landing orientation becomes the physical hull orientation, even for
  // unfinished tricks. Preserve world momentum so an angled spin skids into its new heading.
  r.pitch = wrap(r.pitch + air.pitch);
  // What a wave cuts short in a stunt the craft did by itself leaves the heading alone.
  if (!air.auto && !air.whip) r.yaw = wrap(r.yaw + air.yaw);
  const fx = Math.sin(r.yaw),
    fz = Math.cos(r.yaw);
  const pitchError = wrap(r.pitch - Math.atan(surface.slopeX * fx + surface.slopeZ * fz));
  const rollError = wrap(r.roll - Math.atan(surface.slopeX * fz - surface.slopeZ * fx));
  const tilt = Math.acos(Math.max(-1, Math.min(1, Math.cos(pitchError) * Math.cos(rollError))));
  const impact = Math.max(
    0,
    (surface.velocity + r.vx * surface.slopeX + r.vz * surface.slopeZ - entryVelocity) /
      Math.hypot(1, surface.slopeX, surface.slopeZ),
  );
  const unsafe = tilt > Math.PI / 2 || (tilt > 1.15 && impact > 7) || (tilt > 0.9 && impact > 16);
  if (unsafe) beginRecovery(r);
  else {
    if (armed) {
      const speed = Math.hypot(r.vx, r.vz);
      const sideways = speed > 0.1 ? Math.abs((r.vx * fz - r.vz * fx) / speed) : 0;
      const scrub = Math.min(
        0.18,
        ((1 - Math.cos(tilt)) * 0.25 + sideways * 0.05) * Math.min(1.5, Math.max(0.25, impact / 8)),
      );
      r.vx *= 1 - scrub;
      r.vz *= 1 - scrub;
    }
    const turns = namedFlips + Math.floor((Math.abs(air.yaw) + Math.PI / 4) / TAU);
    if (turns > 0 && !r.finished && r.recovery.phase === 'riding') {
      const speed = Math.hypot(r.vx, r.vz);
      const heading = speed > 1 ? (r.vx * fx + r.vz * fz) / speed : 0;
      // Half of it when the craft did the work.
      const seconds = stuntBoost(turns, tilt, heading) * (armed && air.auto ? 0.5 : 1);
      // A pickup boost already running keeps its own power and gains some time.
      if (r.boost > 0 && r.boostPower >= STUNT_BOOST_POWER)
        r.boost = Math.min(4, r.boost + seconds / 2);
      else if (seconds > 0.1) {
        r.boost = seconds;
        r.boostPower = STUNT_BOOST_POWER;
      }
    }
    if (armed) {
      const labels = [
        namedFlips ? rotationLabel(namedFlips, air.pitch < 0 ? 'FRONTFLIP' : 'BACKFLIP') : '',
        spinDegrees ? `${spinDegrees} SPIN${spinDegrees >= 1080 ? '!' : ''}` : '',
      ].filter(Boolean);
      air.message = labels.length
        ? `${labels.join(' + ')} LANDED`
        : air.whip && air.swung > air.whip * 0.6
          ? 'WHIP LANDED'
          : rotation > Math.PI
            ? 'STUNT LANDED'
            : '';
      air.messageTime = air.message ? STUNT_MESSAGE_SECONDS : 0;
      if (air.message) air.landings++;
    }
  }
  // The tail can brush the crest right after takeoff. The press then counts for what follows.
  const brushed = air.auto && !unsafe && rotation < 1;
  air.armed = false;
  air.auto = false;
  air.pitch = 0;
  air.yaw = 0;
  air.pitchVelocity = 0;
  air.yawVelocity = 0;
  cancelTrickSetup(r);
  if (brushed) air.buffer = 0.3;
  return { impact, tilt };
}
