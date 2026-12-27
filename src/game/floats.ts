import * as T from 'three';
import { clamp } from './math';
import type { Racer } from './physics';
import type { Gate } from './tracks';
import { waterHeight, type WaterProfile } from './water';

/** Three gates are on show at most, with a float at each end. */
export const MAX_FLOATS = 6;
const STEP = 1 / 60,
  /** Longer jumps in time are a restart or a rewind, not movement. */
  LONGEST = 0.25,
  /** Heave, in radians per second. A float this light answers the sea quickly and overshoots. */
  HEAVE = 6.2,
  HEAVE_DAMPING = 0.26,
  /** The mast rocks slower than the float bobs. */
  ROCK = 2.5,
  ROCK_DAMPING = 0.17,
  LEAN_LIMIT = 0.36,
  /** Above 1, because a tall mast swings past the slope that the float itself sits on. */
  SWAY = 1.9,
  /** The mooring line lets a float wander this far, in meters. */
  SLACK = 1.8,
  MOORING = 1.5,
  MOORING_DAMPING = 0.35;

type Craft = Pick<Racer, 'x' | 'y' | 'z' | 'vx' | 'vz'>;

/** One moored float: it heaves, leans and drifts, and craft that pass close push it about. */
export class Float {
  y = 0;
  vy = 0;
  /** How far the mast leans toward +x and +z, in radians. */
  leanX = 0;
  leanZ = 0;
  private rockX = 0;
  private rockZ = 0;
  /** Offset from the mooring. */
  dx = 0;
  dz = 0;
  private driftX = 0;
  private driftZ = 0;
  /** How much the water around it is churned up, from 0 to 1. */
  stir = 0;
  /** Set for one update when it slaps down hard. */
  slap = 0;
  private rest = 0;
  private time?: number;
  constructor(
    readonly x: number,
    readonly z: number,
  ) {}
  /** Sit still on the water, wherever that is now. */
  settle(time: number, surface: WaterProfile) {
    this.vy = this.leanX = this.leanZ = this.rockX = this.rockZ = 0;
    this.dx = this.dz = this.driftX = this.driftZ = this.stir = this.slap = 0;
    this.y = waterHeight(this.x, this.z, time, surface);
    this.time = time;
  }
  update(time: number, surface: WaterProfile, craft: readonly Craft[]) {
    const elapsed = this.time === undefined ? -1 : time - this.time;
    this.slap = 0;
    if (elapsed < 0 || elapsed > LONGEST) return this.settle(time, surface);
    if (elapsed === 0) return;
    const steps = Math.ceil(elapsed / STEP),
      dt = elapsed / steps,
      x = this.x + this.dx,
      z = this.z + this.dz,
      // The surface is sampled once a frame and moved along between the steps.
      before = waterHeight(x, z, this.time!, surface),
      sea = waterHeight(x, z, time, surface),
      rise = clamp((sea - before) / elapsed, -12, 12),
      slopeX = clamp(
        (waterHeight(x + 2, z, time, surface) - waterHeight(x - 2, z, time, surface)) / 4,
        -1,
        1,
      ),
      slopeZ = clamp(
        (waterHeight(x, z + 2, time, surface) - waterHeight(x, z - 2, time, surface)) / 4,
        -1,
        1,
      );
    for (let i = 1; i <= steps; i++)
      this.step(dt, before + rise * dt * i, rise, slopeX, slopeZ, craft);
    this.time = time;
  }
  private step(
    dt: number,
    sea: number,
    rise: number,
    slopeX: number,
    slopeZ: number,
    craft: readonly Craft[],
  ) {
    let pushX = 0,
      pushZ = 0,
      hit = 0;
    for (const r of craft) {
      const ox = this.x + this.dx - r.x,
        oz = this.z + this.dz - r.z,
        away = Math.hypot(ox, oz);
      if (away > 7 || Math.abs(r.y - this.y) > 2.2) continue;
      const speed = Math.min(1.3, Math.hypot(r.vx, r.vz) / 24),
        near = (1 - away / 7) ** 2,
        // The bow wave shoves it aside. A hull that reaches it also drags it along.
        shove = (near * 26 * speed) / Math.max(away, 0.5),
        drag = away < 2.2 ? 1.5 : 0;
      pushX += ox * shove + r.vx * drag;
      pushZ += oz * shove + r.vz * drag;
      hit = Math.max(hit, near * speed * 1.6);
    }
    this.vy +=
      ((sea - this.y) * HEAVE * HEAVE - (this.vy - rise) * 2 * HEAVE_DAMPING * HEAVE + hit * 14) *
      dt;
    this.y += this.vy * dt;
    // Waves carry a float down their face, and the mooring brings it back.
    this.driftX +=
      (pushX - slopeX * 5 - this.dx * MOORING ** 2 - this.driftX * 2 * MOORING_DAMPING * MOORING) *
      dt;
    this.driftZ +=
      (pushZ - slopeZ * 5 - this.dz * MOORING ** 2 - this.driftZ * 2 * MOORING_DAMPING * MOORING) *
      dt;
    this.dx += this.driftX * dt;
    this.dz += this.driftZ * dt;
    const reach = Math.hypot(this.dx, this.dz);
    if (reach > SLACK) {
      // The line goes taut: no farther out, and the outward speed is gone.
      const nx = this.dx / reach,
        nz = this.dz / reach,
        out = Math.max(0, this.driftX * nx + this.driftZ * nz);
      this.dx = nx * SLACK;
      this.dz = nz * SLACK;
      this.driftX -= nx * out;
      this.driftZ -= nz * out;
    }
    // It tries to stand square to the water, and a shove at the waterline tips the mast.
    this.rockX +=
      ((-slopeX * SWAY - this.leanX) * ROCK ** 2 -
        this.rockX * 2 * ROCK_DAMPING * ROCK +
        pushX * 0.13) *
      dt;
    this.rockZ +=
      ((-slopeZ * SWAY - this.leanZ) * ROCK ** 2 -
        this.rockZ * 2 * ROCK_DAMPING * ROCK +
        pushZ * 0.13) *
      dt;
    this.leanX += this.rockX * dt;
    this.leanZ += this.rockZ * dt;
    const lean = Math.hypot(this.leanX, this.leanZ);
    if (lean > LEAN_LIMIT) {
      this.leanX *= LEAN_LIMIT / lean;
      this.leanZ *= LEAN_LIMIT / lean;
      this.rockX *= 0.8;
      this.rockZ *= 0.8;
    }
    const plunge = rise - this.vy,
      busy = clamp(
        Math.abs(plunge) * 0.3 +
          Math.hypot(this.rockX, this.rockZ) * 0.6 +
          Math.hypot(this.driftX, this.driftZ) * 0.18 +
          hit,
        0,
        1,
      );
    // Foam gathers fast and takes a while to dissolve.
    this.stir += (busy - this.stir) * (1 - Math.exp(-dt * (busy > this.stir ? 7 : 0.9)));
    this.rest = Math.max(0, this.rest - dt);
    if (this.rest === 0 && (hit > 0.75 || (plunge > 1.7 && this.y < sea))) {
      this.slap = clamp(Math.max(hit * 0.4, plunge * 0.12), 0.12, 0.4);
      this.rest = 0.8;
    }
  }
}

const UP = new T.Vector3(0, 1, 0),
  axis = new T.Vector3(),
  yaw = new T.Quaternion();
/** Lean an upright model toward +x and +z after turning it to face `heading`. */
function pose(target: T.Object3D, leanX: number, leanZ: number, heading: number) {
  const angle = Math.hypot(leanX, leanZ);
  if (angle > 1e-6)
    target.quaternion.setFromAxisAngle(axis.set(leanZ / angle, 0, -leanX / angle), angle);
  else target.quaternion.identity();
  target.quaternion.multiply(yaw.setFromAxisAngle(UP, heading));
}

/** The two floats of a gate, and the finish arch that rests on both of them. */
export class GateFloats {
  readonly floats: Float[];
  private headings: number[];
  constructor(
    private gate: Gate,
    private group: T.Group,
    private posts: T.Object3D[],
    private arch?: T.Object3D,
  ) {
    this.floats = posts.map(
      (post) => new Float(gate.x + post.position.x, gate.z + post.position.z),
    );
    this.headings = posts.map((post) => post.rotation.y);
  }
  update(time: number, surface: WaterProfile, craft: readonly Craft[], still: boolean) {
    const { gate, group, floats, posts, arch } = this;
    group.position.y = arch ? 0 : waterHeight(gate.x, gate.z, time, surface);
    for (const float of floats)
      if (still) float.settle(time, surface);
      else float.update(time, surface, craft);
    if (!arch) {
      floats.forEach((float, i) => {
        posts[i].position.set(
          float.x + float.dx - gate.x,
          float.y - group.position.y,
          float.z + float.dz - gate.z,
        );
        pose(posts[i], float.leanX, float.leanZ, this.headings[i]);
      });
      return;
    }
    // One rigid frame: the floats set its height at each end, and share their lean and drift.
    const [a, b] = floats,
      dx = (a.dx + b.dx) / 2,
      dz = (a.dz + b.dz) / 2,
      heel = ((a.leanX + b.leanX) * gate.tx + (a.leanZ + b.leanZ) * gate.tz) * 0.35,
      roll = Math.asin(clamp((a.y - b.y) / gate.width, -0.5, 0.5)),
      leanX = gate.tx * heel - gate.tz * roll,
      leanZ = gate.tz * heel + gate.tx * roll;
    arch.position.set(dx, (a.y + b.y) / 2, dz);
    pose(arch, leanX, leanZ, 0);
    floats.forEach((float, i) => {
      posts[i].position.set(float.x + dx - gate.x, float.y, float.z + dz - gate.z);
      pose(posts[i], leanX, leanZ, this.headings[i]);
    });
  }
}
