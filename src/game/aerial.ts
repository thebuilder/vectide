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
  /** Seconds the rider leaned forward on the water before this jump, without letting up since. */
  pressed: number;
  /** A low hop, which only has room for spins. */
  low: boolean;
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
    low: false,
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
/** Seconds of flight that a quick spin takes. With less than this left, the button does nothing. */
export const STUNT_ROOM = 0.48;
/** A flip needs this long above `FLIP_HEIGHT`, because the bow reaches far down halfway through. */
const FLIP_ROOM = 0.5;
const FLIP_HEIGHT = 1.4;
/** A press this long before takeoff, in seconds, still counts for the jump. */
const EARLY = 0.6;
/** A moment to push a direction along with the button before the craft picks a backflip. */
const CHOICE = 0.07;
/** The slowest and the fastest that the craft turns by itself, in radians per second. */
const EASY_TURN = 7,
  QUICK_TURN = 20;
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
/** Input accelerates rotation, with bounded torque that carries the spin through counter-input. */
function steered(velocity: number, input: number, dt: number): number {
  const acceleration = 22 * Math.abs(input) * dt;
  return velocity + clamp(input * 6.8 - velocity, -acceleration, acceleration);
}
/**
 * Without input the craft finishes the turn it is in, as fast as the time left asks for. Close to
 * upright it settles. When there is no time for the rest, the spin fades where it is.
 */
function released(
  velocity: number,
  left: number,
  time: number,
  dt: number,
  quickest = QUICK_TURN,
): number {
  if (Math.abs(left) < 0.44) return velocity + (left * 90 - velocity * 20) * dt;
  const needed = Math.abs(left) / Math.max(0.05, time - 0.06);
  if (needed > quickest && quickest === QUICK_TURN) return velocity * Math.exp(-dt * 8);
  const rate = Math.min(clamp(needed, EASY_TURN, quickest), 4 + Math.abs(left) * 14);
  return velocity + clamp(Math.sign(left) * rate - velocity, -220 * dt, 220 * dt);
}
/** What is left of the turn that is under way, or the way back to upright when it has hardly begun. */
function restOfTurn(rotation: number, velocity: number): number {
  const off = wrap(rotation);
  if (Math.abs(off) < 0.44) return -off;
  const way = Math.sign(Math.abs(velocity) > 0.5 ? velocity : rotation);
  return way > 0 ? TAU - (((rotation % TAU) + TAU) % TAU) : -(((rotation % TAU) + TAU) % TAU);
}
/**
 * One press is one stunt, in the next jump with room for it. It does not matter whether the button
 * goes down before takeoff or in the air, or when it is let go. Without a direction the craft does a
 * backflip, or a quick spin in a low hop, and levels out by itself. Any direction hands the rotation to the rider until the landing.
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
      const low = timeLeft(FLIP_HEIGHT) <= FLIP_ROOM;
      Object.assign(air, { armed: true, auto: true, low, spent: true, buffer: CHOICE });
    }
  }
  if (!air.armed || r.wet > 0 || r.onRamp || r.recovery.phase !== 'riding') return;
  // Normalize diagonal input so a stick and digital keys share the same rotation budget.
  const magnitude = Math.max(1, Math.hypot(input.lean, input.steer)),
    lean = air.low ? 0 : input.lean / magnitude,
    steer = input.steer / magnitude,
    pitch = air.pitch + r.pitch;
  // The first moment leaves out steering that is only left over from the takeoff.
  if (air.buffer > 0) return;
  if (Math.abs(lean) > 0.12 || Math.abs(steer) > 0.12) air.auto = false;
  air.pitchVelocity =
    Math.abs(lean) > 0.12
      ? steered(air.pitchVelocity, lean, dt)
      : released(
          air.pitchVelocity,
          air.auto && !air.low ? TAU - pitch : restOfTurn(pitch, air.pitchVelocity),
          timeLeft(FLIP_HEIGHT),
          dt,
        );
  air.yawVelocity =
    Math.abs(steer) > 0.12
      ? steered(air.yawVelocity, steer, dt)
      : released(
          air.yawVelocity,
          air.auto && air.low ? TAU - air.yaw : restOfTurn(air.yaw, air.yawVelocity),
          timeLeft(0.5),
          dt,
          // A wave can come up early. The quick spin hurries instead of giving up.
          air.auto && air.low ? 26 : undefined,
        );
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
  // A quick spin cut short by a wave is not the rider's doing, so it leaves the heading alone.
  if (!air.auto || !air.low) r.yaw = wrap(r.yaw + air.yaw);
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
