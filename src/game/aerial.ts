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
  /** Which way the whip swings: -1, 0 or 1. */
  steered: number;
  /** Seconds the rider leaned forward on the water before this jump, without letting up since. */
  pressed: number;
  /** Seconds that a whip takes, the swing out and back that fits a low hop. 0 for whole turns. */
  whip: number;
  /** How far the whip is, in seconds. */
  swung: number;
  /** The rider has taken over this rotation. The craft levels out the other one. */
  flipping: boolean;
  spinning: boolean;
  /** Seconds since the stunt began. */
  clock: number;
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
    steered: 0,
    whip: 0,
    swung: 0,
    pressed: 0,
    flipping: false,
    spinning: false,
    clock: 0,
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
const MAX_STUNT_BOOST = 3;
/** What the craft earns for the simple stunt it does by itself. */
const EASY_SHARE = 1 / 3;
/** How well a stunt came down, by how far it was from level, in degrees. Further off it is a crash. */
export type Landing = 'perfect' | 'clean' | 'sloppy' | 'crash';
const LANDINGS: [Landing, degrees: number, share: number][] = [
  ['perfect', 15, 1],
  ['clean', 35, 0.5],
  ['sloppy', 60, 0],
];
const gradeOf = (off: number): Landing =>
  LANDINGS.find(([, degrees]) => off <= (degrees * Math.PI) / 180)?.[0] ?? 'crash';
/** Seconds of boost for a landed stunt. Every further turn is worth more than the one before it. */
export function stuntBoost(turns: number, landing: Landing): number {
  const share = LANDINGS.find(([name]) => name === landing)?.[2] ?? 0;
  return Math.min(MAX_STUNT_BOOST, 0.8 * turns * (1 + 0.25 * Math.max(0, turns - 1))) * share;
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
/** With less flight than this, in seconds, nobody can bring a turn round. A direction gives a whip. */
const DARING = 0.87;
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
/** Until this many seconds into a stunt, a push too short to turn this far, in radians, was not meant. */
const TOUCH = 0.4,
  TOUCH_TURN = 0.5;
/** How fast a turn stops once the rider lets go, in radians per second squared. */
const STOP = 80;
/** Left this close to level, in radians, the craft settles the rest by itself, at this speed. */
const SETTLE = 0.4,
  SETTLE_TURN = 2.5;
/** Where a turn comes to rest if the rider lets go now. */
const rest = (position: number, velocity: number) =>
  position + (velocity * Math.abs(velocity)) / (2 * STOP);
/** How the stunt would land if the rider let go now. Nothing while the craft does it by itself. */
export function landingAhead(r: Racer): Landing | undefined {
  const { air } = r;
  if (!air.armed || air.auto || air.whip || air.buffer > 0) return;
  const flip = Math.abs(wrap(rest(air.pitch + r.pitch, air.pitchVelocity))),
    spin = Math.abs(wrap(rest(air.yaw, air.yawVelocity)));
  return gradeOf(Math.max(flip, spin));
}
/** How far a whip of this many seconds swings, in radians. */
const swingOf = (whip: number) => Math.min(0.95, whip * 1.6);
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
 * A direction is the rider's own: the craft turns while it is held and stops where it is let go, so
 * bringing it round level is up to them. Without a direction it does one backflip by itself, for a
 * third of the boost. A hop too low for a turn gets a whip, a swing out and back.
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
      Object.assign(air, { flipTo: 0, spinTo: 0, whip: 0, swung: 0, steered: steer, clock: 0 });
      Object.assign(air, { flipping: false, spinning: false });
    }
  }
  if (!air.armed || r.wet > 0 || r.onRamp || r.recovery.phase !== 'riding' || dt === 0) return;
  air.clock += dt;
  if (air.buffer > 0) {
    if (air.buffer > dt && !lean && !steer) return;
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
    air.auto = !lean && !steer;
    // The craft only begins what it can finish. A rider may cut it finer.
    if (!air.auto ? water < DARING : !fits('flip') && !fits('spin'))
      air.whip = clamp(water - 0.08, 0.3, 0.75);
    else if (air.auto && fits('flip')) air.flipTo = TAU;
    else if (air.auto) air.spinTo = TAU;
    air.steered = steer;
  }
  if (air.whip) {
    // When a wave comes up early, the craft swings back sooner.
    const hurry = clamp((air.whip - air.swung) / Math.max(0.05, water - 0.05), 1, 2);
    air.swung = Math.min(air.whip, air.swung + dt * hurry);
    // Out and back, slow at both ends. Low over the water there is no room for the bow to go down.
    const phase = (Math.PI * air.swung) / air.whip,
      swing = swingOf(air.whip) * (air.steered || 1);
    air.yaw = swing * Math.sin(phase) ** 2;
    air.yawVelocity = (swing * Math.PI * Math.sin(2 * phase)) / air.whip;
    air.pitchVelocity = toward(air.pitchVelocity, -air.pitch, EASY_TURN, dt);
    air.pitch += air.pitchVelocity * dt;
    return;
  }
  if (lean || steer) {
    if (air.auto) {
      // Whatever the craft had begun goes back to the nearest level.
      air.auto = false;
      air.flipTo = Math.round(pitch / TAU) * TAU;
      air.spinTo = Math.round(air.yaw / TAU) * TAU;
    }
    air.flipping ||= !!lean;
    air.spinning ||= !!steer;
  } else if (
    !air.auto &&
    air.clock > CHOICE &&
    air.clock < TOUCH &&
    Math.max(Math.abs(pitch), Math.abs(air.yaw)) < TOUCH_TURN
  ) {
    // Still steering as the jump began, for example. The press is worth what it does by itself.
    Object.assign(air, { auto: true, flipping: false, spinning: false, flipTo: 0, spinTo: 0 });
    if (fits('flip')) air.flipTo = TAU;
    else if (fits('spin')) air.spinTo = TAU * (Math.sign(air.yaw) || 1);
    else {
      // Carry on from where the craft is already turned to.
      air.whip = clamp(water - 0.08, 0.3, 0.75);
      air.steered = Math.sign(air.yaw);
      air.swung =
        (Math.asin(Math.sqrt(Math.min(1, Math.abs(air.yaw) / swingOf(air.whip)))) / Math.PI) *
        air.whip;
    }
  }
  const turn = (way: number, position: number, velocity: number, kind: 'flip' | 'spin') => {
    if (!(kind === 'flip' ? air.flipping : air.spinning)) {
      const left = (kind === 'flip' ? air.flipTo : air.spinTo) - position;
      const needed = Math.abs(left) / Math.max(0.05, time[kind] - 0.12);
      return toward(velocity, left, clamp(needed, EASY_TURN, QUICK_TURN), dt);
    }
    // Flipping and spinning at once, each goes a little slower.
    if (way) return toward(velocity, way * TAU, HELD_TURN * (lean && steer ? SHARED : 1), dt);
    const off = wrap(position);
    if (Math.abs(off) < SETTLE && Math.abs(velocity) < SETTLE_TURN * 1.5)
      return toward(velocity, -off, SETTLE_TURN, dt);
    return velocity - clamp(velocity, -STOP * dt, STOP * dt);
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
  const armed = air.armed,
    own = armed && !air.auto && !air.whip;
  // A landing that the rider survives still names the intended rotation.
  const namedFlips = Math.floor((Math.abs(air.pitch) + Math.PI / 3) / TAU);
  const spinDegrees = Math.floor((Math.abs(air.yaw) + Math.PI / 3) / Math.PI) * 180;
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
  // Level counts as much as matching the wave, because the rider cannot see its slope from above.
  const level = Math.acos(clamp(Math.cos(r.pitch) * Math.cos(r.roll), -1, 1)),
    sideways = Math.abs(wrap(air.yaw)),
    // Coming down backwards is a skid. Sideways the hull digs in.
    spun =
      sideways > (Math.PI * 2) / 3 || Math.hypot(r.vx, r.vz) < 12
        ? Math.min(sideways, 1)
        : sideways;
  const landing = gradeOf(Math.max(Math.min(tilt, level), spun));
  const unsafe =
    tilt > Math.PI / 2 ||
    (tilt > 1.15 && impact > 7) ||
    (tilt > 0.9 && impact > 16) ||
    (own && landing === 'crash');
  if (unsafe) beginRecovery(r);
  else {
    if (armed) {
      const speed = Math.hypot(r.vx, r.vz);
      const slip = speed > 0.1 ? Math.abs((r.vx * fz - r.vz * fx) / speed) : 0;
      const scrub =
        Math.min(
          0.18,
          ((1 - Math.cos(tilt)) * 0.25 + slip * 0.05) * Math.min(1.5, Math.max(0.25, impact / 8)),
        ) + (own && landing === 'sloppy' ? 0.1 : 0);
      r.vx *= 1 - scrub;
      r.vz *= 1 - scrub;
    }
    const turns = namedFlips + Math.floor((Math.abs(air.yaw) + Math.PI / 3) / TAU);
    if (turns > 0 && !r.finished && r.recovery.phase === 'riding') {
      const seconds =
        armed && air.auto ? stuntBoost(turns, 'perfect') * EASY_SHARE : stuntBoost(turns, landing);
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
        ? `${own && turns && landing !== 'clean' ? `${landing.toUpperCase()} ` : ''}${labels.join(' + ')} LANDED`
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
  const brushed = armed && !air.whip && !unsafe && rotation < 1 && air.clock < 0.3;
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
