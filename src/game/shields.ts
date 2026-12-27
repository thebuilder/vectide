import * as T from 'three';
import type { Racer } from './physics';
import { SHIELD_SECONDS } from './pickups';

const POP_SECONDS = 0.35;

/** A bubble of light round every shielded craft. It bursts outward when it takes a hit. */
export class Shields {
  readonly group = new T.Group();
  private geometry = new T.IcosahedronGeometry(1, 3);
  private bubbles = new Map<number, { mesh: T.Mesh; left: number; pop: number }>();
  onPop: (r: Racer) => void = () => {};

  update(racers: readonly Racer[], time: number, dt: number, reduced: boolean) {
    for (const r of racers) {
      let bubble = this.bubbles.get(r.id);
      if (!bubble) {
        if (r.shield <= 0) continue;
        const mesh = new T.Mesh(this.geometry, createMaterial());
        this.group.add(mesh);
        this.bubbles.set(r.id, (bubble = { mesh, left: 0, pop: 0 }));
      }
      // A shield that ends early was hit. One that runs out just fades.
      if (r.shield <= 0 && bubble.left > 0.25) {
        bubble.pop = POP_SECONDS;
        this.onPop(r);
      }
      bubble.left = r.shield;
      bubble.pop = r.shield > 0 ? 0 : Math.max(0, bubble.pop - dt);
      const { mesh } = bubble,
        uniforms = (mesh.material as T.ShaderMaterial).uniforms,
        burst = bubble.pop > 0 ? 1 - bubble.pop / POP_SECONDS : 0;
      mesh.visible = r.shield > 0 || bubble.pop > 0;
      if (!mesh.visible) continue;
      const grow = r.shield > 0 ? T.MathUtils.smoothstep(SHIELD_SECONDS - r.shield, 0, 0.2) : 1;
      mesh.position.set(r.x, r.y + 0.75, r.z);
      mesh.rotation.y = r.yaw + r.air.yaw;
      mesh.scale.set(1.45, 1.6, 2.35).multiplyScalar(grow * (1 + burst * 0.5));
      // It flickers for the last second and a half as a warning.
      const ending =
        r.shield > 0 && r.shield < 1.5 && !reduced ? 0.55 + 0.45 * Math.sin(time * 26) : 1;
      uniforms.uAmount.value = ending * (1 - burst);
      uniforms.uFlash.value = bubble.pop > 0 ? 1 : 0;
      uniforms.uTime.value = reduced ? 0 : time;
    }
  }
  clear() {
    for (const { mesh } of this.bubbles.values()) {
      this.group.remove(mesh);
      (mesh.material as T.Material).dispose();
    }
    this.bubbles.clear();
  }
  dispose() {
    this.clear();
    this.geometry.dispose();
  }
}

const createMaterial = () =>
  new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    uniforms: { uAmount: { value: 1 }, uFlash: { value: 0 }, uTime: { value: 0 } },
    vertexShader: `
      varying vec3 vNormal, vView, vLocal;
      void main() {
        vec4 view = modelViewMatrix * vec4(position, 1.);
        vLocal = position;
        vNormal = normalMatrix * normal;
        vView = -view.xyz;
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: `
      uniform float uAmount, uFlash, uTime;
      varying vec3 vNormal, vView, vLocal;
      void main() {
        float rim = 1. - abs(dot(normalize(vNormal), normalize(vView)));
        // Bands of light climb the bubble, the same way the course gates glow.
        float band = smoothstep(.86, 1., sin(vLocal.y * 9. - uTime * 3.));
        float glow = .012 + .62 * rim * rim * rim * rim + .09 * band + uFlash * .22;
        gl_FragColor = vec4(vec3(.26, .62, 1.) * glow, uAmount);
      }`,
  });
