import { courseStyle, rowLanes } from './course-style';
import { fitGateToShore, gatePointClear } from './course-layout';
import { angle, clamp, racePosition, rampSurface, type Racer } from './physics';
import type { Track } from './tracks';
import { calvingWave } from './calving';
import { waterHeight, type WaterProfile } from './water';
import { spin } from './deflection';
import { submerged } from './dive';
import { wakeFront, wakeWidth } from './water-pulses';
import { createTorpedoCollider, segmentCircleHit, TORPEDO_DEPTH } from './projectile-collision';

export const ITEMS = [
  { name: 'EMPTY', description: '', color: '#86fadd' },
  { name: 'TORPEDO', description: 'Fires straight ahead', color: '#ffbc57' },
  { name: 'SEEKING TORPEDO', description: 'Follows the rider ahead', color: '#ff5b82' },
  { name: 'SEA MINE', description: 'Drops behind you', color: '#ffbc57' },
  { name: 'JET BOOST', description: 'Short burst of speed', color: '#86fadd' },
  { name: 'WAKE BOOST', description: 'Speed, with waves behind you', color: '#50c7ed' },
  { name: 'WAKE EMITTER', description: 'Sends a wave behind you', color: '#b890ff' },
  { name: 'SHIELD', description: 'Takes the next hit for you', color: '#8ec5ff' },
] as const;
/** Short enough that a leader does not empty a row for everyone behind. */
export const RESPAWN = 4;
/** Meters from which rivals start to steer for a crate. */
const AIM_RANGE = 50;
export const ITEM_REVEAL_SECONDS = 0.8;
export const SHIELD_SECONDS = 8;
export const MINE_TOSS_SECONDS = 0.55;
export const MAX_EFFECTS = 32;
export interface Pickup {
  x: number;
  z: number;
  row: number;
}
// Kinds 1–3 are projectiles/mines, 4 is an expanding shockwave, 5 is a moving wake.
export interface ItemEffect {
  id: number;
  kind: number;
  owner: number;
  x: number;
  z: number;
  yaw: number;
  age: number;
  hit: number;
  launch?: { y: number; vx: number; vz: number };
}
export interface PickupState {
  cooldowns: number[];
  effects: ItemEffect[];
}

export function pickupRows(track: Track): Pickup[] {
  if (track.practiceRadius) return [];
  // Item rows belong to the route, independently of how many checkpoints it needs.
  const style = courseStyle(track.id).pickups,
    { rows, lanes, spacing: apart, wideRows } = style;
  return rows.flatMap((fraction, row) => {
    const pointIndex = Math.round(fraction * track.points.length),
      p = track.points[pointIndex],
      before = track.points[(pointIndex - 1 + track.points.length) % track.points.length],
      after = track.points[(pointIndex + 1) % track.points.length],
      length = Math.hypot(after.x - before.x, after.z - before.z);
    const gate = fitGateToShore(
      {
        ...p,
        tx: (after.x - before.x) / length,
        tz: (after.z - before.z) / length,
        width: lanes === 5 ? 40 : 24,
      },
      track.land,
    );
    // Cover the different riding lines through exposed water without crowding a checkpoint.
    const spacing = Math.min(
      wideRows.includes(row) ? apart + 1 : apart,
      (gate.width - 8) / (lanes - 1),
    );
    const points = rowLanes(style, row).map((lane) => ({
      x: gate.x - gate.tz * lane * spacing,
      z: gate.z + gate.tx * lane * spacing,
      row,
    }));
    if (
      points.every(
        (p) =>
          gatePointClear(p.x, p.z, track.land) &&
          !rampSurface(p.x, p.z, track) &&
          track.ramps.every((ramp) => {
            const along = (p.x - ramp.x) * ramp.tx + (p.z - ramp.z) * ramp.tz;
            const side = Math.abs(-(p.x - ramp.x) * ramp.tz + (p.z - ramp.z) * ramp.tx);
            return (
              side > ramp.width / 2 + 12 ||
              along < -ramp.length / 2 - 60 ||
              along > ramp.length / 2 + 85
            );
          }) &&
          track.obstacles.every((o) => Math.hypot(p.x - o.x, p.z - o.z) > o.radius + 3),
      )
    ) {
      return points;
    }
    throw new Error(`No clear pickup row on ${track.id} at route fraction ${fraction}`);
  });
}
export function rollItem(position: number, count: number, random = Math.random): number {
  const weights =
    position === 1
      ? [0, 0, 3, 0, 0, 5, 4]
      : position > Math.floor((count * 2) / 3)
        ? [2, 3, 0, 3, 4, 0, 0]
        : [3, 2, 2, 3, 2, 3, 3];
  let roll = random() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < weights.length; i++) if ((roll -= weights[i]) < 0) return i + 1;
  // Rounding can leave a sliver of the roll. Give it to the last item this rider can get.
  return position === 1 ? 7 : position > Math.floor((count * 2) / 3) ? 5 : 7;
}
/**
 * Mines float on the displaced surface. Torpedoes run just under the natural swell, so they stay
 * visible and can reach a hull on a crest, but pass beneath the steeper waves raised by weapons.
 */
export function projectileHeight(
  effect: ItemEffect,
  time: number,
  surface: WaterProfile,
  age = effect.age,
): number {
  if (effect.kind !== 3)
    return waterHeight(effect.x, effect.z, time, { ...surface, pulses: undefined }) + TORPEDO_DEPTH;
  const sea = waterHeight(effect.x, effect.z, time, surface) + 0.7;
  if (!effect.launch || age >= MINE_TOSS_SECONDS) return sea;
  const progress = clamp(age / MINE_TOSS_SECONDS, 0, 1);
  const ease = progress * progress * (3 - 2 * progress);
  return (effect.launch.y + 1.4) * (1 - ease) + sea * ease + Math.sin(progress * Math.PI) * 2.3;
}
export const canUseItem = (r: Racer) => !r.finished && r.recovery.phase === 'riding';
export class Pickups {
  readonly boxes: Pickup[];
  state: PickupState;
  waterTime = 0;
  get surface(): WaterProfile {
    return {
      wave: this.track.wave,
      waveZones: this.track.waveZones,
      shore: this.track.shore,
      // Wave pulses are limited, so the ice comes first.
      pulses: this.glacier
        ? [calvingWave(this.waterTime), ...this.state.effects]
        : this.state.effects,
      pulseTime: this.waterTime,
    };
  }
  private readonly torpedoContact: ReturnType<typeof createTorpedoCollider>;
  private readonly glacier: boolean;
  private readonly keepLine: boolean;
  private nextId = 1;
  private wakeClock = new Map<number, number>();
  constructor(
    readonly track: Track,
    readonly enabled: boolean,
    private random = Math.random,
  ) {
    this.torpedoContact = createTorpedoCollider(track);
    this.glacier = courseStyle(track.id).showpieces.includes('glacier');
    this.keepLine = !!courseStyle(track.id).pickups.keepLine;
    this.boxes = enabled ? pickupRows(track) : [];
    this.state = { cooldowns: this.boxes.map(() => 0), effects: [] };
  }
  /**
   * The crate a rival rides for: free by the time they get there, and not taken by someone closer.
   * Only the rear half of the field does this. With everyone at it, rivals spread over the lanes
   * instead of racing each other, and they are armed all the time.
   */
  aim(r: Racer, racers: readonly Racer[]): Pickup | undefined {
    if (!this.enabled || this.keepLine || r.item || r.wet === 0 || r.onRamp) return;
    const speed = Math.max(8, Math.hypot(r.vx, r.vz)),
      ahead = (q: Racer, box: Pickup) =>
        (box.x - q.x) * Math.sin(q.yaw) + (box.z - q.z) * Math.cos(q.yaw);
    let best: Pickup | undefined,
      least = Infinity;
    this.boxes.forEach((box, index) => {
      const along = ahead(r, box);
      if (along < 4 || along > AIM_RANGE || this.state.cooldowns[index] > along / speed) return;
      const side = Math.abs((box.x - r.x) * Math.cos(r.yaw) - (box.z - r.z) * Math.sin(r.yaw));
      // Close to the line they ride anyway.
      if (side > along * 0.2) return;
      const contested = racers.some((q) => {
        if (q === r || q.item || !canUseItem(q)) return false;
        const lead = ahead(q, box);
        return lead > 0 && lead < along && Math.hypot(box.x - q.x, box.z - q.z) < lead * 1.05;
      });
      const cost = side + (contested ? 12 : 0);
      if (cost < least) [least, best] = [cost, box];
    });
    if (best && racePosition(r, racers, this.track) > racers.length / 2) return best;
  }
  use(r: Racer, pressed: boolean) {
    const edge = pressed && !r.itemPressed;
    r.itemPressed = pressed;
    if (!this.enabled || !edge || !r.item || r.itemReadyIn > 0 || !canUseItem(r)) return;
    const item = r.item;
    r.item = 0;
    if (item === 4 || item === 5) {
      r.boost = item === 4 ? 2.5 : 4;
      r.boostPower = item === 4 ? 1.65 : 2.8;
      return;
    }
    if (item === 7) {
      r.shield = SHIELD_SECONDS;
      return;
    }
    const back = item === 3 || item === 6;
    const effect = this.add(
      item === 6 ? 5 : item,
      r.id,
      r.x + Math.sin(r.yaw) * (back ? -1.3 : 4),
      r.z + Math.cos(r.yaw) * (back ? -1.3 : 4),
      r.yaw + (back ? Math.PI : 0),
    );
    if (item === 3 || item === 6)
      effect.launch = {
        y: r.y,
        vx: r.vx - (item === 3 ? Math.sin(r.yaw) * (2.3 / MINE_TOSS_SECONDS) : 0),
        vz: r.vz - (item === 3 ? Math.cos(r.yaw) * (2.3 / MINE_TOSS_SECONDS) : 0),
      };
  }
  private add(kind: number, owner: number, x: number, z: number, yaw: number) {
    // Dropped effects expire early at the cap; the simulation and wire size stay bounded.
    if (this.state.effects.length >= MAX_EFFECTS) this.state.effects.shift();
    const effect: ItemEffect = { id: this.nextId++, kind, owner, x, z, yaw, age: 0, hit: 0 };
    this.state.effects.push(effect);
    return effect;
  }
  step(dt: number, time: number, racers: Racer[]) {
    this.waterTime = time;
    if (!this.enabled) return;
    for (const r of racers) r.shield = Math.max(0, r.shield - dt);
    const active = racers.filter(canUseItem);
    this.state.cooldowns = this.state.cooldowns.map((t) => Math.max(0, t - dt));
    this.boxes.forEach((box, index) => {
      if (this.state.cooldowns[index] > 0) return;
      const r = active.find(
        (r) =>
          !r.item &&
          Math.hypot(r.x - box.x, r.z - box.z) < 3 &&
          Math.abs(r.y - waterHeight(box.x, box.z, time, this.track) - 1) < 3,
      );
      if (!r) return;
      r.item = rollItem(racePosition(r, racers, this.track), racers.length, this.random);
      r.itemReadyIn = ITEM_REVEAL_SECONDS;
      this.state.cooldowns[index] = RESPAWN;
    });
    for (const r of active) {
      const next = (this.wakeClock.get(r.id) ?? 0) - dt;
      if (r.boost > 0 && r.boostPower > 2 && next <= 0) {
        this.add(5, r.id, r.x - Math.sin(r.yaw) * 5, r.z - Math.cos(r.yaw) * 5, r.yaw + Math.PI);
        this.wakeClock.set(r.id, 0.7);
      } else this.wakeClock.set(r.id, next);
    }
    for (const effect of [...this.state.effects]) {
      // A wake only shoves nearby hulls at release. Its travelling crest is ordinary water.
      if (effect.kind === 5 && effect.age === 0) this.wave(effect, active);
      effect.age += dt;
      if (effect.kind === 5 && effect.launch) {
        const release = Math.min(dt, Math.max(0, 0.3 - (effect.age - dt)));
        effect.x += effect.launch.vx * release;
        effect.z += effect.launch.vz * release;
      }
      if (effect.kind <= 3) this.projectile(effect, dt, time, active);
      else if (effect.kind === 4) this.wave(effect, active);
    }
    this.state.effects = this.state.effects.filter(
      (e) => e.age < (e.kind === 3 ? 18 : e.kind === 4 ? 1.1 : e.kind === 5 ? 2 : 4),
    );
  }
  private projectile(e: ItemEffect, dt: number, time: number, racers: Racer[]) {
    const oldX = e.x,
      oldZ = e.z;
    if (e.kind === 2) {
      const target = racers
        .filter((r) => r.id !== e.owner)
        .map((r) => ({
          r,
          distance: Math.hypot(r.x - e.x, r.z - e.z),
          turn: angle(Math.atan2(r.x - e.x, r.z - e.z) - e.yaw),
        }))
        .filter((t) => t.distance < 95 && Math.abs(t.turn) < 1.15)
        .sort((a, b) => a.distance - b.distance)[0];
      if (target) e.yaw += clamp(target.turn, -dt * 1.3, dt * 1.3);
    }
    if (e.kind !== 3) {
      e.x += Math.sin(e.yaw) * 58 * dt;
      e.z += Math.cos(e.yaw) * 58 * dt;
    }
    if (e.kind === 3 && e.launch) {
      const flight = Math.min(dt, Math.max(0, MINE_TOSS_SECONDS - (e.age - dt)));
      e.x += e.launch.vx * flight;
      e.z += e.launch.vz * flight;
    }
    if (e.kind === 3 && e.age < 0.65) return;
    const from = { x: oldX, z: oldZ };
    let contact = e.kind === 3 ? null : this.torpedoContact(from, e);
    let victim: Racer | undefined;
    for (const r of racers) {
      if (
        (r.id === e.owner && e.kind !== 3) ||
        // A mine floats, so a craft can pass beneath it.
        (e.kind === 3 && submerged(r, waterHeight(r.x, r.z, time, this.surface))) ||
        Math.abs(r.y - projectileHeight(e, time, this.surface)) > (e.kind === 3 ? 4 : 1.25)
      )
        continue;
      const hit = segmentCircleHit(from, e, r, e.kind === 3 ? 3.5 : 1.3);
      if (hit !== null && (contact === null || hit <= contact)) {
        contact = hit;
        victim = r;
      }
    }
    if (
      e.kind === 3 &&
      (!gatePointClear(e.x, e.z, this.track.land) ||
        this.track.obstacles.some((o) => Math.hypot(e.x - o.x, e.z - o.z) < o.radius + 1))
    )
      contact = Math.min(contact ?? 1, 1);
    if (contact !== null) {
      const blocked = !!victim && victim.shield > 0;
      if (blocked) victim!.shield = 0;
      else if (victim) this.strike(victim, e);
      e.x = oldX + (e.x - oldX) * contact;
      e.z = oldZ + (e.z - oldZ) * contact;
      e.kind = 4;
      delete e.launch;
      e.age = 0;
      // The shield also takes the blast that follows, or it would be spent for nothing.
      e.hit = blocked ? 1 << victim!.id : 0;
    }
  }
  /** A direct hit costs about half the rider's speed and knocks the stern round. */
  private strike(r: Racer, e: ItemEffect) {
    r.vx *= 0.5;
    r.vz *= 0.5;
    r.boost = 0;
    const side = (e.x - r.x) * Math.cos(r.yaw) - (e.z - r.z) * Math.sin(r.yaw);
    spin(r, side > 0 ? -1.9 : 1.9);
    r.rollVelocity += side > 0 ? -2 : 2;
    r.body.impact = Math.max(r.body.impact, 9);
  }
  private wave(e: ItemEffect, racers: Racer[]) {
    for (const r of racers) {
      if (e.hit & (1 << r.id) || (e.kind === 5 && r.id === e.owner)) continue;
      // The initial wake shove and travelling explosion shockwave require hull contact.
      // Buoyancy owns vertical lift; neither can kick an airborne or ramp-supported rider.
      if (r.wet === 0 || r.onRamp || r.shield > 0) continue;
      // They run along the surface and pass over anyone who has ducked under it.
      if (submerged(r, waterHeight(r.x, r.z, this.waterTime, this.track))) continue;
      const dx = r.x - e.x,
        dz = r.z - e.z;
      const d = Math.hypot(dx, dz);
      const along = dx * Math.sin(e.yaw) + dz * Math.cos(e.yaw);
      const side = dx * Math.cos(e.yaw) - dz * Math.sin(e.yaw);
      if (
        e.kind === 4
          ? Math.abs(d - e.age * 23) > 3 || d > 22
          : Math.abs(wakeFront(along, side, e.age)) > 3 || Math.abs(side) > wakeWidth(e.age)
      )
        continue;
      e.hit |= 1 << r.id;
      const power = e.kind === 4 ? 1 - d / 30 : 0.75;
      const nx = e.kind === 4 ? dx / (d || 1) : Math.sin(e.yaw);
      const nz = e.kind === 4 ? dz / (d || 1) : Math.cos(e.yaw);
      const before = Math.hypot(r.vx, r.vz);
      r.vx += nx * 12 * power;
      r.vz += nz * 12 * power;
      if (e.kind === 4) {
        // A blast throws a moving craft off line. It must not push the rider in front along the course.
        const after = Math.hypot(r.vx, r.vz);
        const keep = Math.min(1, Math.max(before, 8) / after);
        r.vx *= keep;
        r.vz *= keep;
      }
      r.rollVelocity += clamp(side || nx, -1, 1) * power;
    }
  }
}
