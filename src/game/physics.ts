import { clamp, angle } from './math';
export { clamp, angle } from './math';
import { calculateHandling } from './handling';
import { DIVE_DRAG, diveForce, meansDive, startDive, stepDive } from './dive';
import { createAerialState, flightTime, stepAerial, landAerial, type AerialState } from './aerial';
import { createRecoveryState, stepRecovery, type RecoveryState } from './recovery';
import { hullPoints, polygonContact } from './hull-contact';
import { deflect, spin } from './deflection';
import { TOW_RELIEF, towFrom } from './slipstream';
import { GLIDE_RELIEF, stepGlide } from './glide';
import { stepDrift } from './drift';
import { laneFor, lanePoint } from './rival-lanes';
import { aiStunt } from './ai-stunts';
import { steerInAir } from './air-control';
import { rivalDrive } from './rival-pace';
import { collideTerrain } from './terrain-collision';
import { createRiderLoad, stepRiderLoad, type RiderLoad } from './rider-load';
import { collideRampWalls } from './ramp-collision';
import { waterHeight, type WaterProfile } from './water';
import { currentAt } from './current';
import {
  checkpointDistance,
  nearestOnLeg,
  nearestPoint,
  routePoint,
  type Track,
  type Gate,
  type Point,
} from './tracks';
export interface Input {
  throttle: number;
  steer: number;
  /**
   * Above 0.7 this is the drift control, and all a rider has. Up to there it slows the craft, which
   * is how the game itself steadies rivals and holds a craft that nobody is riding.
   */
  brake: number;
  lean: number;
  trick?: number;
  use?: boolean;
  /** Strength of a timed start, sent once on the step it is earned. */
  launch?: number;
}
export interface Racer {
  id: number;
  item: number;
  itemPressed: boolean;
  itemReadyIn: number;
  boost: number;
  boostPower: number;
  /** How far this craft is into a rival's slipstream, from 0 to 1. */
  tow: number;
  /** Speed gained by riding clean and straight at full throttle, from 0 to 1. */
  glide: number;
  launched: boolean;
  /** Seconds of slide built up for a drift boost. The sign is the way it turns. */
  drift: number;
  /** Seconds left of a shield that takes the next hit. */
  shield: number;
  name: string;
  color: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  roll: number;
  pitchVelocity: number;
  rollVelocity: number;
  yawVelocity: number;
  steer: number;
  lean: number;
  wet: number;
  onRamp: boolean;
  nextGate: number;
  passed: number;
  lap: number;
  lapStart: number;
  laps: number[];
  finished: boolean;
  finishTime: number;
  lastProgress: number;
  recovered: boolean;
  body: RiderLoad;
  air: AerialState;
  recovery: RecoveryState;
  approachingGate: boolean;
}
// At rest the four springs support gravity at the same displacement.
const keelDepth = 0.48,
  springRate = 30;
export const restingHeight = keelDepth - 9.81 / springRate;

export function createRacer(track: Track, id: number, gridSlot = id): Racer {
  const g = track.gates[0],
    back = gridSlot === 0 ? 18 : 26 + Math.floor((gridSlot - 1) / 2) * 7,
    // The local six-rider grid has a solo rear row. Line its rider up
    // with the gate between the two wakes ahead.
    side = gridSlot === 0 || (id === 0 && gridSlot === 5) ? 0 : (gridSlot % 2 === 0 ? -1 : 1) * 4;
  const x = g.x - g.tx * back - g.tz * side,
    z = g.z - g.tz * back + g.tx * side;
  return {
    id,
    item: 0,
    itemPressed: false,
    itemReadyIn: 0,
    boost: 0,
    boostPower: 1,
    tow: 0,
    glide: 0,
    launched: false,
    drift: 0,
    shield: 0,
    name: ['YOU', 'NOVA', 'ECHO', 'FLUX', 'ONYX', 'SOL'][id],
    color: ['#86fadd', '#ff5b82', '#ffbc57', '#b890ff', '#8dbdf5', '#ffffff'][id],
    x,
    y: waterHeight(x, z, 0, track) + restingHeight,
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: Math.atan2(g.tx, g.tz),
    pitch: 0,
    roll: 0,
    pitchVelocity: 0,
    rollVelocity: 0,
    yawVelocity: 0,
    steer: 0,
    lean: 0,
    wet: 1,
    onRamp: false,
    nextGate: 0,
    passed: 0,
    lap: 0,
    lapStart: 0,
    laps: [],
    finished: false,
    finishTime: 0,
    lastProgress: 0,
    recovered: false,
    body: createRiderLoad(),
    air: createAerialState(),
    recovery: createRecoveryState(),
    approachingGate: false,
  };
}
/**
 * Lays a waiting craft on the water of this moment, moving with it. Whenever the clock of the sea
 * jumps, a craft left where it was would be deep under the new surface and shoot out of it.
 */
export function floatAt(r: Racer, track: Track, time: number): void {
  const [fx, fz] = [Math.sin(r.yaw), Math.cos(r.yaw)],
    at = (along: number, side: number, t = time) =>
      waterHeight(r.x + fx * along + fz * side, r.z + fz * along - fx * side, t, track);
  Object.assign(r, {
    y: at(0, 0) + restingHeight,
    vy: (at(0, 0, time + 0.025) - at(0, 0)) / 0.025,
    pitch: Math.atan((at(1.5, 0) - at(-1.5, 0)) / 3),
    roll: Math.atan((at(0, 0.6) - at(0, -0.6)) / 1.2),
    pitchVelocity: 0,
    rollVelocity: 0,
    wet: 1,
  });
  r.body.airtime = 0;
}
export function rampSurface(x: number, z: number, track: Track) {
  for (const ramp of track.ramps) {
    const along = (x - ramp.x) * ramp.tx + (z - ramp.z) * ramp.tz;
    const side = -(x - ramp.x) * ramp.tz + (z - ramp.z) * ramp.tx;
    if (Math.abs(side) <= ramp.width / 2 && along >= -ramp.length / 2 && along <= ramp.length / 2)
      return { height: ramp.baseHeight + (along / ramp.length + 0.5) * ramp.height, ramp };
  }
  return null;
}
export function stepRacer(
  r: Racer,
  input: Input,
  track: Track,
  t: number,
  dt: number,
  power = 1,
  surface: WaterProfile = track,
): void {
  r.itemReadyIn = Math.max(0, r.itemReadyIn - dt);
  if (r.boost > 0) {
    r.boost = Math.max(0, r.boost - dt);
    if (r.recovery.phase === 'riding') power *= r.boostPower;
  }
  if (r.recovery.phase !== 'riding') input = { throttle: 0, steer: 0, brake: 0.7, lean: 0 };
  stepAerial(r, input, r.y - waterHeight(r.x, r.z, t, surface), dt, (height) =>
    flightTime(r, t, surface, height),
  );
  stepRiderLoad(r, input, dt);
  const wasAirborne = r.body.airtime > 0.12;
  const entryVelocity = r.vy;
  r.lean += (input.lean - r.lean) * (1 - Math.exp(-dt * 10));
  const previous = { x: r.x, y: r.y, z: r.z };
  const speed = Math.hypot(r.vx, r.vz),
    fx = Math.sin(r.yaw),
    fz = Math.cos(r.yaw),
    rx = fz,
    rz = -fx;
  if (input.lean > -0.3) r.air.pressed = 0;
  else if (r.wet > 0 || r.onRamp) r.air.pressed += dt;
  stepDive(r, input, speed, dt);
  r.air.dive *= Math.exp(-dt * 3);
  if (
    !r.air.armed &&
    r.body.airtime > 0.12 &&
    input.lean < -0.3 &&
    meansDive(r) &&
    r.pitch < -0.12 &&
    r.pitch > -0.8 &&
    r.vy < -1 &&
    speed > 8
  )
    r.air.dive = Math.max(r.air.dive, clamp(-r.pitch / 0.45, 0, 1) * clamp(speed / 20, 0, 1));
  let force = 0,
    front = 0,
    back = 0,
    left = 0,
    right = 0,
    contacts = 0;
  const stunt = r.air.armed;
  const contactYaw = r.yaw + r.air.yaw,
    contactPitch = r.pitch + r.air.pitch;
  for (const along of [-1.55, 1.55])
    for (const side of [-0.62, 0.62]) {
      // During a stunt, sample the rotated hull that is actually being drawn.
      const longitudinal = stunt
        ? along * Math.cos(contactPitch) - side * Math.sin(r.roll) * Math.sin(contactPitch)
        : along;
      const lateral = stunt ? side * Math.cos(r.roll) : side;
      const x = r.x + Math.sin(contactYaw) * longitudinal + Math.cos(contactYaw) * lateral,
        z = r.z + Math.cos(contactYaw) * longitudinal - Math.sin(contactYaw) * lateral;
      const localY =
        r.y +
        Math.sin(contactPitch) * along +
        Math.sin(r.roll) * side * (stunt ? Math.cos(contactPitch) : 1);
      const h = waterHeight(x, z, t, surface),
        waterV = (waterHeight(x, z, t + 0.025, surface) - h) / 0.025;
      const immersion = h + keelDepth + Math.min(speed / 200, 0.12) - localY;
      const pointV = stunt
        ? r.vy +
          (Math.cos(contactPitch) * along - Math.sin(r.roll) * side * Math.sin(contactPitch)) *
            (r.pitchVelocity + r.air.pitchVelocity) +
          Math.cos(r.roll) * side * Math.cos(contactPitch) * r.rollVelocity
        : r.vy + r.pitchVelocity * along + r.rollVelocity * side;
      const spring =
        immersion > -0.12
          ? clamp(
              immersion * (springRate + Math.max(0, immersion - 0.6) * 22) -
                // A nose-first entry pierces the surface before buoyancy arrests its descent.
                // Keep the spring and full upward damping so the hull always resurfaces.
                (pointV - waterV) * 4.2 * (pointV < waterV ? 1 - r.air.dive * 0.8 : 1),
              0,
              110,
            )
          : 0;
      if (immersion > -0.12) contacts++;
      force += spring / 4;
      if (along > 0) front += spring;
      else back += spring;
      if (side > 0) right += spring;
      else left += spring;
    }
  const height = waterHeight(r.x, r.z, t, surface),
    surfaceV = (waterHeight(r.x, r.z, t + 0.025, surface) - height) / 0.025,
    slopeX =
      (waterHeight(r.x + 1.5, r.z, t, surface) - waterHeight(r.x - 1.5, r.z, t, surface)) / 3,
    slopeZ =
      (waterHeight(r.x, r.z + 1.5, t, surface) - waterHeight(r.x, r.z - 1.5, t, surface)) / 3;
  r.wet = contacts / 4;
  if (r.wet === 0 && !r.onRamp) r.body.airtime += dt;
  else r.body.airtime = 0;
  r.steer += (input.steer - r.steer) * (1 - Math.exp(-dt * 11));
  const diving = r.air.under > 0 || r.air.rising;
  if (diving) force = diveForce(r, r.lean, force, height + restingHeight, surfaceV, surface);
  const handling = calculateHandling(
    r,
    input.brake,
    speed,
    diving ? 0 : slopeX * fx + slopeZ * fz,
    force,
    r.y - height - restingHeight,
  );
  const retained = Math.exp(-handling.airDrag * dt);
  r.vx *= retained;
  r.vz *= retained;
  r.vy += (force + handling.waveLift + handling.airLift - 9.81) * dt;
  r.y += r.vy * dt;
  // Set up the landing bank in flight.
  const airBank = r.body.airtime > 0 && !stunt;
  const targetBank = -r.body.side * (airBank ? 0.54 : 0.82);
  if (diving) {
    // Under water the bow leads: down on the way in, level at depth, up on the way out.
    const climb = Math.atan2(r.vy, Math.max(speed, 8));
    const target = clamp(climb * (climb < 0 ? 2.4 : 1.35), -0.6, 0.55);
    r.pitchVelocity += ((target - r.pitch) * 46 - r.pitchVelocity * 11) * dt;
  } else r.pitchVelocity += ((front - back) * 0.19 + handling.pitchAcceleration) * dt;
  r.rollVelocity +=
    ((right - left) * 0.25 +
      (targetBank - r.roll) * (airBank ? 32 : 15) -
      r.rollVelocity * (airBank ? 10 : 5)) *
    dt;
  r.pitch = clamp(r.pitch + r.pitchVelocity * dt, -1.15, 1.15);
  r.roll = clamp(r.roll + r.rollVelocity * dt, -0.9, 0.9);
  const grip = r.onRamp ? 0.55 : r.wet;
  const turnRate =
    r.steer *
    (1.13 + Math.abs(r.body.side) * 0.1) *
    clamp(speed / 7, 0, 1) *
    handling.steering *
    grip;
  r.yaw += turnRate * dt;
  steerInAir(r, dt);
  stepGlide(r, input, speed, turnRate, dt);
  // Knocks from walls, rivals and explosions. Water stops the spin; air barely slows it.
  r.yaw += r.yawVelocity * dt;
  r.yawVelocity *= Math.exp(-dt * (r.wet > 0 || r.onRamp ? 5 : 1.2));
  // Drag works against the water, so a current carries the craft along with it.
  const flow = currentAt(r.x, r.z, track.currents),
    forward = (r.vx - flow.x) * fx + (r.vz - flow.z) * fz,
    lateral = (r.vx - flow.x) * rx + (r.vz - flow.z) * rz;
  stepDrift(r, input, speed, lateral, dt);
  // Keep the jet pulling through the midrange. Taper both forces so the
  // full-throttle equilibrium stays at 26.5 m/s, independent of contact.
  const response = 1 - 0.42 * clamp((Math.abs(forward) - 10) / 14, 0, 1);
  const thrust = input.throttle * 21 * power * response * grip;
  // A boost already runs faster than any wake, so the two do not add up. A wake still pulls a
  // gliding craft past the one ahead, or straights would have no passing.
  const relief = r.boost > 0 ? 1 : 1 - TOW_RELIEF * r.tow - GLIDE_RELIEF * r.glide;
  const drag =
    (0.03 * forward * Math.abs(forward) * relief * (0.15 + (response - 0.15) * input.throttle) +
      input.brake * forward * handling.braking +
      r.air.dive * (1 - r.air.under) * clamp((height + 0.25 - r.y) / 0.75, 0, 1) * forward * 1.4 +
      r.air.under * forward * DIVE_DRAG +
      (1 - input.throttle) * forward * (0.08 + 0.8 * clamp((8 - speed) / 6, 0, 1))) *
    grip;
  // Powered carves track the bow. Lifting or braking still frees the stern.
  const jetGrip = input.throttle * (1 - input.brake) * 2.4;
  const sideDrag =
    lateral *
    (2.3 + jetGrip + Math.abs(r.body.side) * 0.3 + input.brake) *
    handling.lateralGrip *
    grip;
  r.vx += (fx * (thrust - drag) - rx * sideDrag) * dt;
  r.vz += (fz * (thrust - drag) - rz * sideDrag) * dt;
  if (handling.carve > 0) {
    const way = Math.atan2(r.vx, r.vz),
      pace = Math.hypot(r.vx, r.vz),
      // Past a right angle the hull slides backwards, and nothing carves.
      slide = angle(r.yaw - way),
      bent = way + slide * Math.max(0, Math.cos(slide)) * handling.carve * grip * dt;
    r.vx = Math.sin(bent) * pace;
    r.vz = Math.cos(bent) * pace;
  }
  if (!r.onRamp && r.wet > 0) {
    const waveDrive = clamp(speed / 6, 0, 1);
    r.vx -= slopeX * 4.5 * r.wet * waveDrive * dt;
    r.vz -= slopeZ * 4.5 * r.wet * waveDrive * dt;
    // A descending face travelling with the craft rewards contact, with a finite speed reserve.
    const downhill = Math.max(0, -(slopeX * fx + slopeZ * fz));
    const following = surfaceV > 0 ? 1 : 0;
    const surf =
      Math.min(downhill, 0.6) * following * 7 * clamp((30 - speed) / 4, 0, 1) * waveDrive * r.wet;
    r.vx += fx * surf * dt;
    r.vz += fz * surf * dt;
    r.yaw -= (slopeX * rx + slopeZ * rz) * 0.18 * clamp(speed / 12, 0, 1) * r.wet * dt;
  }
  if (
    input.throttle === 0 &&
    r.wet > 0 &&
    !r.onRamp &&
    Math.hypot(r.vx - flow.x, r.vz - flow.z) < 0.12
  ) {
    r.vx = flow.x;
    r.vz = flow.z;
  }
  r.x += r.vx * dt;
  r.z += r.vz * dt;
  // A rigid deck constrains the keel, while its slope supplies takeoff velocity.
  const wallHit = collideRampWalls(r, previous, track);
  const deck = rampSurface(r.x, r.z, track);
  const previousAlong = deck
    ? (previous.x - deck.ramp.x) * deck.ramp.tx + (previous.z - deck.ramp.z) * deck.ramp.tz
    : 0;
  const previousDeck = deck
    ? deck.ramp.baseHeight + (previousAlong / deck.ramp.length + 0.5) * deck.ramp.height
    : 0;
  if (r.onRamp && !deck && !wallHit && r.wet === 0) {
    // Soften the vertical kick once clear of the deck. Without this, boosting
    // increases both airtime and travel speed and can skip the next ramp.
    const excess = Math.max(0, r.vy - 7);
    const reduction = (excess * excess) / (excess + 3.6);
    r.vy -= reduction;
    r.y -= reduction * dt;
  }
  r.onRamp = false;
  if (!wallHit && deck && previous.y >= previousDeck + 0.52 - 0.03 && r.y <= deck.height + 0.52) {
    const alongVelocity = r.vx * deck.ramp.tx + r.vz * deck.ramp.tz;
    r.y = deck.height + 0.52;
    r.vy = (alongVelocity * deck.ramp.height) / deck.ramp.length;
    const rampPitch =
      Math.atan(deck.ramp.height / deck.ramp.length) * (fx * deck.ramp.tx + fz * deck.ramp.tz);
    r.pitch += (rampPitch - r.pitch) * (1 - Math.exp(-dt * 14));
    r.pitchVelocity = 0;
    r.roll *= Math.exp(-dt * 12);
    r.body.airtime = 0;
    r.onRamp = true;
    r.wet = 0;
  }
  // Resolve the supporting surface once. At a water/deck boundary the rigid deck
  // wins; grading before this point can punish the same touchdown twice.
  if ((wasAirborne || r.air.armed) && (r.wet > 0 || r.onRamp)) {
    const landingSurface =
      r.onRamp && deck
        ? {
            slopeX: (deck.ramp.tx * deck.ramp.height) / deck.ramp.length,
            slopeZ: (deck.ramp.tz * deck.ramp.height) / deck.ramp.length,
            velocity: 0,
          }
        : { slopeX, slopeZ, velocity: surfaceV };
    if (!r.onRamp) startDive(r, input, speed, landingSurface.velocity - entryVelocity);
    const { impact, tilt } = landAerial(r, entryVelocity, landingSurface);
    if (!r.onRamp) {
      r.body.impact = Math.min(16, impact);
      // A fast, flat keel skips across the surface. Absorb part of the closing
      // speed at first contact, without ever kicking the hull back into the air.
      const planing =
        clamp((speed - 12) / 13, 0, 1) * clamp(1 - tilt / 0.72, 0, 1) * (1 - r.air.dive);
      r.vy += Math.max(0, Math.min(-r.vy, impact) - 3) * planing * 0.8;
      // A following swell carries the hull through a landing instead of
      // scrubbing as much speed as punching into an oncoming wave.
      const following = clamp(-surfaceV * (slopeX * fx + slopeZ * fz) * 3, 0, 1);
      const scrub =
        clamp((impact - 2) * (0.009 + Math.min(tilt, 1) * 0.018), 0, 0.28) *
        (1 - 0.55 * following) *
        (1 - 0.45 * planing);
      r.vx *= 1 - scrub;
      r.vz *= 1 - scrub;
    }
  }
  collideTerrain(r, track, track.sluices ? waterHeight(r.x, r.z, t, surface) : 0);
  for (const o of track.obstacles) {
    const dx = r.x - o.x,
      dz = r.z - o.z,
      d = Math.hypot(dx, dz),
      min = o.radius + 1.2;
    if (d < min && d > 0.001) {
      const nx = dx / d,
        nz = dz / d;
      r.x = o.x + nx * min;
      r.z = o.z + nz * min;
      const vn = r.vx * nx + r.vz * nz;
      if (vn < 0) {
        r.vx -= vn * 1.25 * nx;
        r.vz -= vn * 1.25 * nz;
        r.body.impact = Math.max(r.body.impact, Math.min(12, -vn * 0.5));
        deflect(r, -nx, -nz, -vn);
      }
    }
  }
  stepRecovery(r, surface, t, dt);
}

export function collideRacers(a: Racer, b: Racer): boolean {
  if (Math.hypot(b.x - a.x, b.z - a.z) > 4.5 || Math.abs(a.y - b.y) > 0.85) return false;
  const contact = polygonContact(hullPoints(a), hullPoints(b));
  if (!contact) return false;
  const { x: nx, z: nz, depth } = contact;
  a.x -= (nx * depth) / 2;
  a.z -= (nz * depth) / 2;
  b.x += (nx * depth) / 2;
  b.z += (nz * depth) / 2;
  const closing = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
  if (closing < 0) {
    // Equal masses, restitution 0.45: a firm bump without adding linear energy.
    const impulse = -closing * 0.725;
    a.vx -= impulse * nx;
    a.vz -= impulse * nz;
    b.vx += impulse * nx;
    b.vz += impulse * nz;
    const kick = Math.min(-closing * 0.08, 1.2);
    for (const [r, sign] of [
      [a, -1],
      [b, 1],
    ] as const) {
      r.rollVelocity += sign * kick * (nx * Math.cos(r.yaw) - nz * Math.sin(r.yaw));
      const fx = Math.sin(r.yaw),
        fz = Math.cos(r.yaw);
      r.pitchVelocity += sign * kick * (nx * fx + nz * fz);
      // The hit lands about halfway between the hulls. Off-center contact turns the bow.
      const other = r === a ? b : a;
      r.body.impact = Math.max(r.body.impact, Math.min(9, impulse * 0.6));
      const lever = clamp((other.x - r.x) * fx + (other.z - r.z) * fz, -3, 3) / 2;
      spin(r, clamp(lever * sign * impulse * (nx * fz - nz * fx) * 0.12, -1.4, 1.4));
    }
  }
  return true;
}
export function crossesGate(
  previous: { x: number; z: number },
  current: { x: number; z: number },
  g: Gate,
): boolean {
  const before = (previous.x - g.x) * g.tx + (previous.z - g.z) * g.tz;
  const after = (current.x - g.x) * g.tx + (current.z - g.z) * g.tz;
  if (before >= 0 || after < 0) return false;
  const f = -before / (after - before),
    x = previous.x + (current.x - previous.x) * f - g.x,
    z = previous.z + (current.z - previous.z) * f - g.z;
  return Math.abs(-x * g.tz + z * g.tx) <= g.width / 2;
}
export function updateProgress(
  r: Racer,
  previous: { x: number; z: number },
  track: Track,
  time: number,
  totalLaps: number,
): boolean {
  if (
    r.finished ||
    r.recovery.phase !== 'riding' ||
    !crossesGate(previous, r, track.gates[r.nextGate])
  )
    return false;
  const wasStart = r.nextGate === 0;
  r.passed++;
  r.approachingGate = false;
  r.lastProgress = time;
  r.nextGate = (r.nextGate + 1) % track.gates.length;
  if (wasStart) {
    if (r.lap > 0) {
      r.laps.push(time - r.lapStart);
      if (r.lap === totalLaps) {
        r.finished = true;
        r.finishTime = time;
      }
    }
    r.lap++;
    r.lapStart = time;
  }
  return true;
}
/** Autopilot follows the course after finishing without changing race records. */
export function advanceFinishLap(r: Racer, previous: { x: number; z: number }, track: Track) {
  if (r.finished && crossesGate(previous, r, track.gates[r.nextGate])) {
    r.nextGate = (r.nextGate + 1) % track.gates.length;
    r.approachingGate = false;
  }
}
export function raceProgress(r: Racer, track: Track): number {
  const gate = track.gates[r.nextGate],
    next = gate.routeIndex ?? nearestPoint(track, gate),
    pointGap = (next - nearestPoint(track, r) + track.points.length) % track.points.length,
    remaining =
      r.passed === 0
        ? Math.max(0, (gate.x - r.x) * gate.tx + (gate.z - r.z) * gate.tz)
        : ((pointGap > track.points.length / 2 ? pointGap - track.points.length : pointGap) *
            track.length) /
          track.points.length;
  // Position keeps changing on long sections, and catch-up keeps its original lap-distance scale.
  return (
    ((r.passed - clamp(remaining / checkpointDistance(track, r.nextGate), 0, 0.99)) * 16) /
    track.gates.length
  );
}

/** Ties share a position, matching the number shown in the race HUD. */
export function racePosition(player: Racer, racers: readonly Racer[], track: Track): number {
  return (
    1 +
    racers.filter(
      (r) =>
        r !== player &&
        (r.finished
          ? !player.finished || r.finishTime < player.finishTime
          : !player.finished && raceProgress(r, track) > raceProgress(player, track)),
    ).length
  );
}
/** Seconds from one craft to another along the course, at the 25 m/s of a quick lap. */
export function secondsBehind(r: Racer, ahead: Racer, track: Track): number {
  return ((raceProgress(ahead, track) - raceProgress(r, track)) * track.length) / (16 * 25);
}
export type Difficulty = 'easy' | 'normal' | 'expert';
/** Rivals only correct a little in flight, so air control stays the player's to use. */
const RIVAL_AIR_STEER = 0.2;
export function aiInput(
  r: Racer,
  track: Track,
  racers: Racer[],
  difficulty: Difficulty = 'normal',
  effort = 0,
  crate?: Point,
): Input {
  const nearest = nearestOnLeg(track, r, r.nextGate),
    deck = rampSurface(r.x, r.z, track)?.ramp,
    speed = Math.hypot(r.vx, r.vz);
  let target = routePoint(track, nearest + Math.max(4, speed * 0.9));
  const gate = track.gates[r.nextGate];
  const gateSide = (r.x - gate.x) * gate.tx + (r.z - gate.z) * gate.tz;
  const beyondGate =
    (nearest - (gate.routeIndex ?? nearestPoint(track, gate)) + track.points.length) %
    track.points.length;
  // Distant bends can already lie behind a gate's infinite plane. Retry only after reaching it.
  if (gateSide > 5 && (beyondGate * track.length) / track.points.length < 80)
    r.approachingGate = true;
  if (r.approachingGate) {
    target = { x: gate.x - gate.tx * 40, z: gate.z - gate.tz * 40 };
    // This much room is enough to turn round and take the gate.
    if (gateSide < -26) r.approachingGate = false;
  } else {
    const direct = Math.hypot(gate.x - r.x, gate.z - r.z),
      along = ((track.points.length - beyondGate) * track.length) / track.points.length;
    // With a straight run ahead, aim at the gate itself. A big swell can carry a craft most of the
    // way there, and little steers in the air.
    const lane = laneFor(r, track.lanes, difficulty),
      ahead = lane && lanePoint(lane, r, Math.max(8, speed * 1.1));
    if (ahead) target = ahead;
    else if (direct < 40 || (direct < 140 && along < direct * 1.002)) target = gate;
    if (crate && difficulty !== 'easy') target = crate;
  }
  let desired = Math.atan2(target.x - r.x, target.z - r.z),
    avoidance = 0;
  for (const other of racers) {
    if (other === r) continue;
    const dx = other.x - r.x,
      dz = other.z - r.z,
      d = Math.hypot(dx, dz);
    const along = dx * Math.sin(r.yaw) + dz * Math.cos(r.yaw);
    if (d < 12 && along > 0) {
      const side = dx * Math.cos(r.yaw) - dz * Math.sin(r.yaw);
      avoidance += (side > 0 ? -0.25 : 0.25) * (1 - d / 12);
    }
  }
  // Experts line up behind a rider ahead to use the wake, then the avoidance above takes them past.
  if (difficulty === 'expert' && !r.approachingGate)
    for (const other of racers) {
      const dx = other.x - r.x,
        dz = other.z - r.z,
        along = dx * Math.sin(r.yaw) + dz * Math.cos(r.yaw),
        side = dx * Math.cos(r.yaw) - dz * Math.sin(r.yaw);
      if (along > 12 && along < 24 && Math.abs(side) < 5 && towFrom(r, other) < 1)
        avoidance += clamp(side / 5, -1, 1) * 0.12;
    }
  const turn = angle(desired - r.yaw),
    steer = clamp(turn * 2.4 + avoidance, -1, 1) * (r.body.airtime > 0.1 ? RIVAL_AIR_STEER : 1);
  const pace = rivalDrive(difficulty, effort);
  let targetSpeed =
    pace.cruise +
    (difficulty === 'easy' ? 0 : r.tow * 3.5 + r.glide * 2) -
    Math.min(Math.abs(turn) * pace.corner, 18);
  const toGate = Math.hypot(gate.x - r.x, gate.z - r.z),
    offGate = Math.abs(angle(Math.atan2(gate.x - r.x, gate.z - r.z) - r.yaw)),
    // Where the current heading crosses the gate line, measured from its middle.
    across = (r.x - gate.x) * -gate.tz + (r.z - gate.z) * gate.tx,
    closing = Math.sin(r.yaw) * gate.tx + Math.cos(r.yaw) * gate.tz,
    drift = Math.sin(r.yaw) * -gate.tz + Math.cos(r.yaw) * gate.tx,
    misses = closing < 0.1 || Math.abs(across - (gateSide * drift) / closing) > gate.width / 2 - 12;
  if (r.approachingGate) targetSpeed = 11;
  else if (toGate < 60 && gateSide < 0 && misses && offGate > 0.3) {
    // The arc that still reaches the gate. A craft turns about one radian per second, so a rival
    // that landed a wave off line slows down enough to make it.
    const radius =
      offGate > Math.PI / 2 ? 0 : (toGate + gate.width * 0.3) / (2 * Math.sin(offGate));
    targetSpeed = Math.min(targetSpeed, Math.max(11, radius));
  }
  return {
    throttle: clamp((targetSpeed - speed) * 0.4 + 0.65, 0, pace.throttle),
    brake: clamp((speed - targetSpeed - 1) / 12, 0, 0.7),
    steer,
    lean: 0,
    ...aiStunt(r, difficulty, deck ? deck.height / deck.length : 0),
  };
}
export function recoverRacer(r: Racer, track: Track, time: number, gridSlot = r.id): void {
  r.approachingGate = false;
  const g = track.gates[(r.nextGate - 1 + track.gates.length) % track.gates.length];
  const start = r.passed === 0 ? createRacer(track, r.id, gridSlot) : null;
  r.x = start ? start.x : g.x;
  r.z = start ? start.z : g.z;
  r.y = waterHeight(r.x, r.z, time, track) + restingHeight;
  r.yaw = start ? start.yaw : Math.atan2(g.tx, g.tz);
  r.onRamp = false;
  r.wet = 1;
  r.steer = 0;
  r.vx = 0;
  r.vz = 0;
  r.vy = 0;
  r.tow = 0;
  r.glide = 0;
  r.drift = 0;
  r.pitch = 0;
  r.roll = 0;
  r.pitchVelocity = 0;
  r.rollVelocity = 0;
  r.yawVelocity = 0;
  r.recovered = true;
  r.body = createRiderLoad();
  r.air = createAerialState();
  r.recovery = createRecoveryState();
}
