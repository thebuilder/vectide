import * as T from 'three';
import type { Racer } from './physics';

const LINES = 22,
  REACH = 17;

/** Short lines of torn spray that run back past the rider while a rival's slipstream pulls. */
export class AirStream {
  readonly object: T.Mesh<T.BufferGeometry, T.ShaderMaterial>;
  private travel = 0;
  constructor() {
    const corner: number[] = [],
      seed: number[] = [],
      index: number[] = [];
    for (let i = 0; i < LINES; i++) {
      for (const [across, end] of [
        [-1, 0],
        [1, 0],
        [-1, 1],
        [1, 1],
      ])
        corner.push(across, end, 0);
      // Golden-ratio steps spread the lines evenly around the rider without a visible pattern.
      for (let n = 0; n < 4; n++) seed.push((i * 0.618) % 1, (i * 0.7549) % 1, (i * 0.5698) % 1);
      const v = i * 4;
      index.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(corner, 3));
    geometry.setAttribute('seed', new T.Float32BufferAttribute(seed, 3));
    geometry.setIndex(index);
    this.object = new T.Mesh(
      geometry,
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: T.DoubleSide,
        uniforms: {
          uCenter: { value: new T.Vector3() },
          uForward: { value: new T.Vector3(0, 0, 1) },
          uTravel: { value: 0 },
          uAmount: { value: 0 },
        },
        vertexShader: `
          attribute vec3 seed;
          uniform vec3 uCenter, uForward;
          uniform float uTravel, uAmount;
          varying float vAlpha, vAcross;
          void main() {
            float run = fract(seed.x - uTravel / ${REACH.toFixed(1)} * (.85 + .3 * seed.z));
            float along = mix(-7., 10., run) + position.y * (.7 + .9 * seed.z);
            // Leave the middle clear so nothing crosses the rider or the water ahead.
            float angle = mix(-.15, 3.29, seed.y), radius = 1.9 + 1.5 * seed.z;
            vec3 right = vec3(uForward.z, 0., -uForward.x);
            vec3 at = uCenter + uForward * along + right * cos(angle) * radius
              + vec3(0., .7 + sin(angle) * radius * .8, 0.);
            vec4 view = viewMatrix * vec4(at, 1.);
            vec3 flow = mat3(viewMatrix) * uForward;
            view.xyz += normalize(cross(flow, view.xyz) + vec3(0., 1e-9, 0.)) * position.x * .013;
            vAcross = position.x;
            vAlpha = uAmount * smoothstep(0., .25, run) * (1. - smoothstep(.7, 1., run))
              * (.35 + .65 * position.y);
            gl_Position = projectionMatrix * view;
          }`,
        fragmentShader: `
          varying float vAlpha, vAcross;
          void main() {
            gl_FragColor = vec4(vec3(.78, .95, .97), vAlpha * .3 * (1. - vAcross * vAcross));
          }`,
      }),
    );
    this.object.name = 'air-stream';
    this.object.frustumCulled = false;
    this.object.visible = false;
    this.object.renderOrder = 2;
  }
  update(r: Racer, amount: number, dt: number) {
    const speed = Math.hypot(r.vx, r.vz),
      uniforms = this.object.material.uniforms;
    this.object.visible = amount > 0.05 && speed > 1;
    if (!this.object.visible) return;
    this.travel += (speed * 0.6 + 8) * dt;
    uniforms.uTravel.value = this.travel;
    uniforms.uAmount.value = amount;
    uniforms.uCenter.value.set(r.x, r.y, r.z);
    uniforms.uForward.value.set(r.vx / speed, 0, r.vz / speed);
  }
  dispose() {
    this.object.geometry.dispose();
    this.object.material.dispose();
  }
}
