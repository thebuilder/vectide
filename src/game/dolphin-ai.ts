import type { Racer } from './physics';

export interface DolphinAgent {
  x: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  turnRate: number;
  mode: 'approach' | 'escort';
  side: number;
  lead: number;
  targetId: number | null;
  interestUntil: number;
  /** Seconds it swims along with a rider. */
  stay?: number;
  departAt: number;
  /** Seconds of clear water on the way it is going. */
  room?: number;
}

/** Whether a place is free, with this many meters to spare. */
type ClearWater = (x: number, z: number, spare?: number) => boolean;

/** Radians per second in a hard turn. */
const TURN = 1.5;
/** How far ahead it looks, in seconds. Enough to swim a quarter circle around something. */
export const FORESIGHT = 1.8;
const LOOKS = 9;
/** It plans to pass things with more room than it needs, so a wide turn still fits. */
export const BERTH = 2.5;

/** Seconds of clear water while it turns to a heading and carries on. */
function roomTowards(animal: DolphinAgent, speed: number, turn: number, clear: ClearWater) {
  const step = FORESIGHT / LOOKS,
    // It takes a moment to lean into a turn.
    pace = Math.max(speed, 6);
  let { x, z, yaw } = animal,
    left = turn;
  const spare = clear(x, z, BERTH) ? BERTH : 0,
    // Up against something, it turns on the spot.
    still = speed < 1.5;
  for (let i = 1; i <= LOOKS; i++) {
    const bend = still
      ? left
      : Math.max(-TURN * step, Math.min(TURN * step, left)) * (i === 1 ? 0.5 : 1);
    left -= bend;
    yaw += bend;
    x += Math.sin(yaw) * pace * step;
    z += Math.cos(yaw) * pace * step;
    if (!clear(x, z, spare)) return (i - 1) * step;
  }
  return FORESIGHT;
}

/** Each swimmer chooses a rider and steers around nearby animals, boats and land. */
export function steerDolphin(
  animal: DolphinAgent,
  pod: readonly DolphinAgent[],
  racers: readonly Racer[],
  clear: ClearWater,
  t: number,
  dt: number,
  /** The riders it may swim along with. It keeps clear of all the others. */
  hosts: readonly Racer[] = racers,
) {
  let target: Racer | undefined;
  let best = Infinity;
  if (t < animal.interestUntil && animal.departAt === Infinity) {
    for (const racer of hosts) {
      const distance = Math.hypot(racer.x - animal.x, racer.z - animal.z);
      if (
        distance > (animal.mode === 'approach' ? 140 : 65) ||
        Math.hypot(racer.vx, racer.vz) < 4 ||
        racer.recovery.phase !== 'riding'
      )
        continue;
      // Keep an existing companion unless another rider is substantially nearer.
      const score = distance - (racer.id === animal.targetId ? 12 : 0);
      if (score < best) {
        target = racer;
        best = score;
      }
    }
  }
  if (
    target &&
    animal.mode === 'approach' &&
    Math.hypot(target.x - animal.x, target.z - animal.z) < 32
  ) {
    animal.mode = 'escort';
    animal.interestUntil = t + (animal.stay ?? 5.8) + Math.abs(animal.side) * 0.1;
  }
  animal.targetId = target?.id ?? null;
  if (!target && animal.departAt === Infinity) animal.departAt = t;
  // Decisions continue in the air, but the takeoff velocity stays ballistic.
  if (dt === 0) return target;

  const speed = Math.hypot(animal.vx, animal.vz);
  let desiredX = animal.vx,
    desiredZ = animal.vz;
  if (target) {
    const pace = Math.hypot(target.vx, target.vz),
      fx = target.vx / pace,
      fz = target.vz / pace;
    const side = animal.side;
    const lead = animal.lead;
    desiredX = target.vx + (target.x + fx * lead + fz * side - animal.x) * 1.15;
    desiredZ = target.vz + (target.z + fz * lead - fx * side - animal.z) * 1.15;
  } else {
    const heading = Math.atan2(animal.vx, animal.vz) + Math.sign(animal.side) * 0.35;
    desiredX = Math.sin(heading) * 15;
    desiredZ = Math.cos(heading) * 15;
  }
  const avoid = (x: number, z: number, radius: number, strength: number) => {
    let dx = animal.x - x,
      dz = animal.z - z;
    const distance = Math.hypot(dx, dz);
    if (distance >= radius) return;
    if (distance < 0.01) {
      dx = Math.sign(animal.side);
      dz = 0;
    }
    const push = ((1 - distance / radius) * strength) / Math.max(distance, 0.01);
    desiredX += dx * push;
    desiredZ += dz * push;
  };
  for (const racer of racers) avoid(racer.x + racer.vx * 0.3, racer.z + racer.vz * 0.3, 12, 36);
  for (const other of pod) if (other !== animal) avoid(other.x, other.z, 5, 14);

  let desiredSpeed = Math.min(29, Math.hypot(desiredX, desiredZ));
  const currentHeading = animal.yaw,
    wanted = Math.atan2(desiredX, desiredZ) - currentHeading,
    turnTo = Math.atan2(Math.sin(wanted), Math.cos(wanted));
  // The way it wants to go if that is open, or else the smallest detour that is.
  let delta = turnTo;
  animal.room = -1;
  for (const detour of [0, 0.35, -0.35, 0.7, -0.7, 1.1, -1.1, 1.6, -1.6, 2.4, -2.4]) {
    const room = roomTowards(animal, speed, turnTo + detour, clear);
    if (room <= animal.room) continue;
    animal.room = room;
    delta = turnTo + detour;
    if (room === FORESIGHT) break;
  }
  // Slow down in time where no way is open for long.
  if (animal.room < FORESIGHT) desiredSpeed = Math.min(desiredSpeed, 4 + animal.room * 9);
  const desiredTurn = Math.max(-TURN, Math.min(TURN, delta * 2.5));
  animal.turnRate += (desiredTurn - animal.turnRate) * (1 - Math.exp(-dt * 8));
  const heading = currentHeading + animal.turnRate * dt;
  if (Math.abs(delta) > 1) desiredSpeed *= 0.65;
  const nextSpeed = speed + Math.max(-dt * 14, Math.min(dt * 6, desiredSpeed - speed));
  animal.yaw = heading;
  animal.vx = Math.sin(heading) * nextSpeed;
  animal.vz = Math.cos(heading) * nextSpeed;
  if (!clear(animal.x + animal.vx * dt, animal.z + animal.vz * dt)) {
    // Slide along the edge rather than stop dead against it.
    const alongX = clear(animal.x + animal.vx * dt, animal.z),
      alongZ = clear(animal.x, animal.z + animal.vz * dt);
    if (!alongX) animal.vx = 0;
    if (!alongZ || (alongX && Math.abs(animal.vx) > Math.abs(animal.vz))) animal.vz = 0;
    else if (alongX) animal.vx = 0;
  }
  return target;
}
