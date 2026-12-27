import * as T from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

const START = 25,
  FULL = 44;

/**
 * Radial blur that starts just below flat-water top speed. Cruising stays sharp, so the
 * effect marks boosted riding. The pass is switched off entirely when it has nothing to add.
 */
export class SpeedPass extends ShaderPass {
  private amount = 0;
  constructor() {
    super(
      new T.ShaderMaterial({
        uniforms: {
          tDiffuse: { value: null },
          uAmount: { value: 0 },
          uCenter: { value: new T.Vector2(0.5, 0.54) },
        },
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
          }`,
        fragmentShader: `
          uniform sampler2D tDiffuse;
          uniform float uAmount;
          uniform vec2 uCenter;
          varying vec2 vUv;
          void main() {
            vec2 offset = vUv - uCenter;
            // The rider sits inside the clear middle of the frame.
            float reach = smoothstep(.2, .78, length(offset * vec2(1., .9)));
            vec2 stride = offset * reach * uAmount * .024;
            // Offset the sample ladder per pixel so the taps blend instead of ghosting.
            float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
            vec3 color = vec3(0.);
            for (int i = 0; i < 8; i++)
              color += texture2D(tDiffuse, vUv - stride * (float(i) + jitter)).rgb;
            gl_FragColor = vec4(color * .125, 1.);
          }`,
      }),
    );
    this.enabled = false;
  }
  update(speed: number, dt: number, reducedMotion: boolean) {
    const target = reducedMotion ? 0 : T.MathUtils.clamp((speed - START) / (FULL - START), 0, 1);
    this.amount += (target - this.amount) * (1 - Math.exp(-dt * 5));
    if (reducedMotion) this.amount = 0;
    this.enabled = this.amount > 0.01;
    this.uniforms.uAmount.value = this.amount;
  }
}
