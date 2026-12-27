import * as T from 'three';

const DROPS = 1500,
  SPAN = 46;

/** Rain in a box that travels with the camera. Streaks tilt with the camera's own speed. */
export class Rain {
  readonly object: T.LineSegments<T.BufferGeometry, T.ShaderMaterial>;
  private last = new T.Vector3();
  private velocity = new T.Vector3();
  constructor() {
    const seeds = new Float32Array(DROPS * 6),
      tips = new Float32Array(DROPS * 2);
    for (let i = 0; i < DROPS; i++) {
      const seed = [Math.random(), Math.random(), Math.random()];
      seeds.set([...seed, ...seed], i * 6);
      tips.set([0, 1], i * 2);
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.BufferAttribute(seeds, 3));
    geometry.setAttribute('tip', new T.BufferAttribute(tips, 1));
    this.object = new T.LineSegments(
      geometry,
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: {
          uTime: { value: 0 },
          uDrift: { value: new T.Vector3() },
        },
        vertexShader: `
          attribute float tip;
          uniform float uTime;
          uniform vec3 uDrift;
          varying float vAlpha;
          const vec3 FALL = vec3(5., -27., 3.);
          void main() {
            vec3 world = position * ${SPAN}. + FALL * uTime;
            world = mod(world - cameraPosition, ${SPAN}.) - ${SPAN / 2}. + cameraPosition;
            float away = length(world - cameraPosition);
            // A streak covers the drop's path relative to the lens during one exposure.
            world += (FALL - uDrift) * tip * .021;
            vAlpha = smoothstep(2., 6., away) * (1. - smoothstep(12., ${SPAN / 2}., away)) * (.25 + .75 * tip);
            gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
          }`,
        fragmentShader: `
          varying float vAlpha;
          void main() { gl_FragColor = vec4(.55, .72, .82, vAlpha * .34); }`,
      }),
    );
    this.object.name = 'rain';
    this.object.frustumCulled = false;
    this.object.renderOrder = 3;
  }
  update(camera: T.Vector3, time: number, dt: number) {
    if (dt > 0) {
      const step = camera.clone().sub(this.last);
      // A camera cut is not motion.
      if (step.length() < 60 * Math.max(dt, 1 / 60))
        this.velocity.lerp(step.divideScalar(dt), 1 - Math.exp(-dt * 6));
      else this.velocity.set(0, 0, 0);
      this.last.copy(camera);
    }
    this.object.material.uniforms.uTime.value = time;
    this.object.material.uniforms.uDrift.value.copy(this.velocity);
  }
}
