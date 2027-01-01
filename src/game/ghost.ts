import * as T from 'three';
import { createJet, animateJet } from './jets';
import { angle, createRacer, type Racer } from './physics';
import type { Track } from './tracks';
import { dark } from './geometry';

const RATE = 10,
  MAX_SECONDS = 180,
  /** Centimeters and hundredths of a radian keep a lap near 25 KB as text. */
  SCALE = 100;
const POSE = ['x', 'y', 'z', 'yaw', 'pitch', 'roll', 'steer', 'lean'] as const;
const TURNS = new Set<string>(['yaw', 'pitch', 'roll']);
const FIELDS = POSE.length + 2;

export interface Ghost {
  /** Ten poses a second, one after the other: the craft's own pose, then its stunt rotation. */
  poses: number[];
  /** Time at every gate, for the gap. */
  splits: number[];
}

export class GhostRecorder {
  private poses: number[] = [];
  private splits: number[] = [];
  sample(r: Racer, time: number) {
    const next = this.poses.length / FIELDS / RATE;
    if (time < next || time > MAX_SECONDS) return;
    for (const key of POSE) this.poses.push(Math.round(r[key] * SCALE));
    this.poses.push(Math.round(r.air.pitch * SCALE), Math.round(r.air.yaw * SCALE));
  }
  split(time: number) {
    this.splits.push(Math.round(time * 1000) / 1000);
  }
  /** Nothing for a run too long to store, because a ghost that stops halfway helps nobody. */
  finish(time: number): Ghost | undefined {
    return time <= MAX_SECONDS ? { poses: this.poses, splits: this.splits } : undefined;
  }
}

export function parseGhost(text: string | null): Ghost | undefined {
  try {
    const value = JSON.parse(text ?? '');
    const numbers = (list: unknown, limit: number) =>
      Array.isArray(list) && list.length > 0 && list.length <= limit && list.every(Number.isFinite);
    if (
      numbers(value?.poses, (MAX_SECONDS * RATE + 1) * FIELDS) &&
      value.poses.length % FIELDS === 0 &&
      numbers(value?.splits, 200)
    )
      return { poses: value.poses, splits: value.splits };
  } catch {
    // Unreadable data counts as no ghost.
  }
}

/** Moves `r` to where the ghost was at this time. Returns false once its lap is over. */
export function poseGhost(ghost: Ghost, r: Racer, time: number): boolean {
  const last = ghost.poses.length / FIELDS - 1,
    at = Math.max(0, time * RATE);
  if (at >= last) return false;
  const row = Math.floor(at),
    t = at - row;
  const read = (field: number, turning: boolean) => {
    const a = ghost.poses[row * FIELDS + field] / SCALE,
      b = ghost.poses[(row + 1) * FIELDS + field] / SCALE;
    return a + (turning ? angle(b - a) : b - a) * t;
  };
  const speed = (field: number) =>
    ((ghost.poses[(row + 1) * FIELDS + field] - ghost.poses[row * FIELDS + field]) / SCALE) * RATE;
  POSE.forEach((key, i) => (r[key] = read(i, TURNS.has(key))));
  r.air.pitch = read(POSE.length, true);
  r.air.yaw = read(POSE.length + 1, true);
  r.vx = speed(0);
  r.vy = speed(1);
  r.vz = speed(2);
  return true;
}

/** A recorded lap as an outline of light. It touches nothing and leaves no wake. */
export class GhostCraft {
  readonly object = createJet('#ffffff');
  readonly racer: Racer;
  private material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    uniforms: { uAmount: { value: 1 }, uColor: { value: new T.Color(0.52, 0.92, 1) } },
    vertexShader: `
      varying vec3 vNormal, vView;
      void main() {
        vec4 view = modelViewMatrix * vec4(position, 1.);
        vNormal = normalMatrix * normal;
        vView = -view.xyz;
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: `
      uniform float uAmount;
      uniform vec3 uColor;
      varying vec3 vNormal, vView;
      void main() {
        float rim = 1. - abs(dot(normalize(vNormal), normalize(vView)));
        gl_FragColor = vec4(uColor * (.1 + .7 * rim * rim), uAmount);
      }`,
  });
  constructor(
    private ghost: Ghost,
    track: Track,
    color?: string,
  ) {
    // The color as written, because the shader adds it straight to the picture.
    if (color) this.material.uniforms.uColor.value.setStyle(color, T.LinearSRGBColorSpace);
    this.racer = createRacer(track, 0);
    const old = new Set<T.Material>();
    this.object.traverse((o) => {
      // The engine plume drives its own colors. It stays hidden, because a ghost has no throttle.
      if (!(o instanceof T.Mesh) || o.parent?.name === 'jet-exhaust') return;
      for (const m of [o.material].flat()) if (m !== dark) old.add(m);
      o.material = this.material;
    });
    old.forEach((m) => {
      if (m instanceof T.MeshStandardMaterial) m.map?.dispose();
      m.dispose();
    });
    this.object.name = 'ghost';
  }
  update(time: number, dt: number, player: Racer) {
    const r = this.racer;
    this.object.visible = poseGhost(this.ghost, r, time);
    if (!this.object.visible) return;
    this.object.position.set(r.x, r.y, r.z);
    this.object.rotation.set(0, r.yaw + r.air.yaw, 0);
    this.object.rotateX(-r.pitch - r.air.pitch);
    this.object.rotateZ(r.roll);
    animateJet(this.object, r, dt, 0);
    // Fade where it would cover the rider's own craft.
    this.material.uniforms.uAmount.value = T.MathUtils.smoothstep(
      Math.hypot(r.x - player.x, r.z - player.z),
      1.5,
      7,
    );
    this.object.visible = this.material.uniforms.uAmount.value > 0.02;
  }
  /** Seconds behind the ghost at this gate. Negative means ahead. */
  gap(gate: number, time: number): number | undefined {
    const split = this.ghost.splits[gate];
    return split === undefined ? undefined : time - split;
  }
  dispose() {
    this.object.traverse((o) => {
      if (!(o instanceof T.Mesh || o instanceof T.LineSegments)) return;
      o.geometry.dispose();
      for (const m of [o.material].flat()) if (m !== dark) m.dispose();
    });
    this.material.dispose();
  }
}
