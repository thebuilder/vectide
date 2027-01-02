import { courseStyle } from './course-style';
import { clamp, seededRandom } from './math';
import type { Racer } from './physics';
import { shoreDistance } from './shore';
import type { Point, Track } from './tracks';
import { waterHeight, type WaterProfile } from './water';

const STEP = 1 / 60,
  /** Longer jumps in time are a restart or a rewind, not movement. */
  LONGEST = 0.25,
  /** The hull as two circles, this far fore and aft of the middle. */
  HULL = 0.95,
  HULL_OFFSET = 0.85,
  /** The bow wave nudges ice this far from the hull. */
  WASH = 3.2,
  /** Water stops a flat piece fast at first, then lets it glide. */
  DRAG = 0.3,
  DRAG_SQUARED = 0.09,
  /** The eddies between the floes bring a piece back over a minute or so. */
  RETURN = 0.35,
  ROCK = 5,
  ROCK_DAMPING = 0.2;

export interface Pancake extends Point {
  size: number;
  /** Where it floats when nobody has been near. */
  home: Point;
  vx: number;
  vz: number;
  yaw: number;
  spin: number;
  /** Lean toward +x and +z, in radians. */
  leanX: number;
  leanZ: number;
  rockX: number;
  rockZ: number;
  awake: boolean;
}
export interface IceHit extends Point {
  racer: number;
  /** From 0 to 1. */
  strength: number;
}
type Craft = Pick<Racer, 'id' | 'x' | 'y' | 'z' | 'vx' | 'vz' | 'yaw'>;

/** Scatters flat ice between the course and the floes beyond it, never in the way of the course. */
function scatter(track: Track) {
  const spots: Pancake[] = [],
    random = seededRandom(7),
    route = track.points.filter((_, i) => i % 4 === 0);
  for (let i = 0; i < 1400 && spots.length < 190; i++) {
    const from = route[Math.floor(random() * route.length)],
      bearing = random() * Math.PI * 2,
      away = 13 + random() ** 2 * 60,
      x = from.x + Math.sin(bearing) * away,
      z = from.z + Math.cos(bearing) * away,
      size = 0.7 + random() ** 2 * 2.3;
    if (shoreDistance(x, z, track.shore) < size + 1.5) continue;
    if (route.some((p) => Math.hypot(p.x - x, p.z - z) < 12 + size)) continue;
    if (track.ramps.some((p) => Math.hypot(p.x - x, p.z - z) < 22)) continue;
    if (spots.some((p) => Math.hypot(p.x - x, p.z - z) < p.size + size)) continue;
    const rest = { vx: 0, vz: 0, spin: 0, leanX: 0, leanZ: 0, rockX: 0, rockZ: 0, awake: false };
    spots.push({ x, z, size, home: { x, z }, yaw: spots.length * 2.4, ...rest });
  }
  // Nothing floats where the orcas come up for air.
  const lanes = courseStyle(track.id).orcas ?? [];
  return spots.filter((p) => lanes.every((lane) => beside(lane, p) > 7 + p.size));
}
/** Meters from the way the orcas swim. The pod starts behind it and dives beyond its end. */
function beside({ from, to }: { from: Point; to: Point }, p: Point) {
  const length = Math.hypot(to.x - from.x, to.z - from.z),
    [dx, dz] = [(to.x - from.x) / length, (to.z - from.z) / length],
    along = clamp((p.x - from.x) * dx + (p.z - from.z) * dz, -12, length + 8);
  return Math.hypot(p.x - from.x - dx * along, p.z - from.z - dz * along);
}

/**
 * Loose ice that craft push out of the way. It is only for show, like the gate buoys: it never
 * slows a craft down, so every rider online can run their own.
 */
export class DriftIce {
  readonly pieces: Pancake[];
  /** Contacts since the last update, one per piece at most. */
  hits: IceHit[] = [];
  private touching = new Set<Pancake>();
  private time?: number;
  constructor(private track: Track) {
    this.pieces = scatter(track);
  }
  private settle() {
    this.touching.clear();
    this.pieces.forEach((p, i) =>
      Object.assign(p, p.home, {
        yaw: i * 2.4,
        ...{ vx: 0, vz: 0, spin: 0, leanX: 0, leanZ: 0, rockX: 0, rockZ: 0 },
        awake: true,
      }),
    );
  }
  update(time: number, surface: WaterProfile, craft: readonly Craft[]) {
    const elapsed = this.time === undefined ? 0 : time - this.time;
    this.hits = [];
    this.time = time;
    if (elapsed < 0 || elapsed > LONGEST) return this.settle();
    if (elapsed === 0) return;
    // A craft in the air passes over the ice.
    const low = craft.filter((r) => r.y - waterHeight(r.x, r.z, time, surface) < 1.6),
      steps = Math.ceil(elapsed / STEP),
      dt = elapsed / steps;
    for (let i = steps - 1; i >= 0; i--) {
      for (const r of low) this.push(r, i * dt, dt);
      for (const p of this.pieces) if (p.awake) this.move(p, dt);
    }
  }
  /** `behind` is how long before the end of this update the step takes place. */
  private push(r: Craft, behind: number, dt: number) {
    const cx = r.x - r.vx * behind,
      cz = r.z - r.vz * behind;
    for (const p of this.pieces) {
      if (Math.abs(p.x - cx) > 8 || Math.abs(p.z - cz) > 8) continue;
      // The part of the hull closest to the piece.
      const along = clamp(
          (p.x - cx) * Math.sin(r.yaw) + (p.z - cz) * Math.cos(r.yaw),
          -HULL_OFFSET,
          HULL_OFFSET,
        ),
        dx = p.x - cx - Math.sin(r.yaw) * along,
        dz = p.z - cz - Math.cos(r.yaw) * along,
        distance = Math.max(0.01, Math.hypot(dx, dz)),
        nx = dx / distance,
        nz = dz / distance,
        gap = distance - HULL - p.size * 0.9,
        closing = (r.vx - p.vx) * nx + (r.vz - p.vz) * nz;
      if (gap > WASH) {
        this.touching.delete(p);
        continue;
      }
      p.awake = true;
      if (gap > 0) {
        const wash = Math.min(1, Math.hypot(r.vx, r.vz) / 20) * (1 - gap / WASH) * 7 * dt;
        p.vx += nx * wash;
        p.vz += nz * wash;
        continue;
      }
      // Big pieces give way more slowly, and the hull rides up on them for a moment.
      const give = 1.25 / (1 + p.size * 0.16);
      p.x -= nx * gap * Math.min(1, dt * 14);
      p.z -= nz * gap * Math.min(1, dt * 14);
      if (closing <= 0) continue;
      p.vx += nx * closing * give;
      p.vz += nz * closing * give;
      // A blow off the middle turns it, and the near edge goes down.
      p.spin += ((r.vx * nz - r.vz * nx) * 0.16) / p.size;
      p.rockX -= (nx * Math.min(closing, 14) * 0.16) / p.size;
      p.rockZ -= (nz * Math.min(closing, 14) * 0.16) / p.size;
      if (this.touching.has(p) || closing < 1.5) continue;
      this.touching.add(p);
      this.hits.push({
        racer: r.id,
        x: p.x - nx * p.size,
        z: p.z - nz * p.size,
        strength: Math.min(1, (closing / 22) * (0.4 + p.size * 0.25)),
      });
    }
  }
  private move(p: Pancake, dt: number) {
    const speed = Math.hypot(p.vx, p.vz),
      slow = Math.exp(-dt * (DRAG + DRAG_SQUARED * speed)),
      hx = p.home.x - p.x,
      hz = p.home.z - p.z,
      home = Math.hypot(hx, hz),
      pull = (Math.min(1, home / 4) * RETURN * DRAG * dt) / Math.max(home, 0.01);
    p.vx = p.vx * slow + hx * pull;
    p.vz = p.vz * slow + hz * pull;
    p.spin = clamp(p.spin * Math.exp(-dt * 0.9), -5, 5);
    const x = p.x + p.vx * dt,
      z = p.z + p.vz * dt,
      room = shoreDistance(x, z, this.track.shore) - p.size * 0.9;
    if (room < 0 && room < shoreDistance(p.x, p.z, this.track.shore) - p.size * 0.9) {
      // It bumps against the fast ice and stays there.
      p.vx *= -0.25;
      p.vz *= -0.25;
    } else {
      p.x = x;
      p.z = z;
    }
    if (speed > 0.6)
      for (const q of this.pieces) {
        const dx = q.x - p.x,
          dz = q.z - p.z,
          reach = (p.size + q.size) * 0.95;
        if (q === p || Math.abs(dx) > reach || Math.abs(dz) > reach) continue;
        const distance = Math.hypot(dx, dz),
          closing = ((p.vx - q.vx) * dx + (p.vz - q.vz) * dz) / Math.max(distance, 0.01);
        if (distance >= reach || distance < 0.01 || closing <= 0) continue;
        // Ice is dull: they part with little bounce, and the heavier one moves less.
        const share = p.size ** 2 / (p.size ** 2 + q.size ** 2),
          blow = (closing * 1.2) / distance;
        q.vx += dx * blow * share;
        q.vz += dz * blow * share;
        p.vx -= dx * blow * (1 - share);
        p.vz -= dz * blow * (1 - share);
        q.awake = true;
      }
    p.yaw += p.spin * dt;
    p.rockX += (-p.leanX * ROCK ** 2 - p.rockX * 2 * ROCK_DAMPING * ROCK) * dt;
    p.rockZ += (-p.leanZ * ROCK ** 2 - p.rockZ * 2 * ROCK_DAMPING * ROCK) * dt;
    p.leanX = clamp(p.leanX + p.rockX * dt, -0.4, 0.4);
    p.leanZ = clamp(p.leanZ + p.rockZ * dt, -0.4, 0.4);
    const still =
      Math.abs(p.vx) + Math.abs(p.vz) + Math.abs(p.spin) + Math.abs(p.rockX) + Math.abs(p.rockZ);
    if (home < 0.3 && still < 0.12) p.awake = false;
  }
}
