import * as T from 'three';
import type { MusicSpectrum, Spectrum } from './spectrum';
import { nearestPoint, type Point, type Track } from './tracks';

const LENGTH = 104,
  /** Body units to metres. */
  SCALE = 1.35,
  JOINTS = 40,
  /** One joint sits ahead of the body so the head has something to steer by. */
  SPACING = LENGTH / (JOINTS - 4),
  /** Cruising speed in m/s, close to a rider's. */
  CRUISE = 22,
  /** Where the dragon is in its circuit when the rider crosses the line. */
  PHASE = 0.6;

/**
 * The flight runs against the race, so riders meet the head instead of chasing the tail.
 * It drops over open water and clears the 41 m dock cranes everywhere else.
 */
const route = new T.CatmullRomCurve3(
  [
    [257, 24, 150],
    [258, 20, 110],
    [257, 21, 66],
    [238, 33, 30],
    [196, 50, 12],
    [164, 34, -30],
    [160, 26, -82],
    [118, 27, -128],
    [58, 30, -134],
    [20, 25, -112],
    [17, 21, -66],
    [18, 24, -14],
    [6, 38, 34],
    [-34, 34, 66],
    [-40, 28, 108],
    [0, 36, 142],
    [50, 50, 150],
    [104, 56, 160],
    [172, 46, 170],
    [226, 34, 178],
  ].map(([x, y, z]) => new T.Vector3(x, y, z)),
  true,
  'centripetal',
);
export const CIRCUIT = route.getLength();

/** Where the body is, `behind` body units back from the nose, `flown` metres into the circuit. */
export function dragonPoint(flown: number, behind: number, time = 0, target = new T.Vector3()) {
  route.getPointAt(T.MathUtils.euclideanModulo((flown - behind * SCALE) / CIRCUIT, 1), target);
  // Waves travel down the body from the neck and grow toward the tail.
  const swing = T.MathUtils.smoothstep(behind, 2, 40);
  target.y += Math.sin(behind * 0.17 - time * 2.4) * 3.2 * swing;
  target.x += Math.cos(behind * 0.11 - time * 1.7) * 2 * swing;
  target.z += Math.sin(behind * 0.11 - time * 1.7) * 2 * swing;
  return target;
}

/** Equal and opposite progress brings the two together in the same two straights every lap. */
export const meetingPoint = (progress: number, phase = PHASE) => (phase + progress) * CIRCUIT;

/** Lights in body space: x across, y up, z metres back from the nose. */
function formation() {
  const position: number[] = [],
    color: number[] = [],
    size: number[] = [];
  const violet = new T.Color('#8a4dff'),
    pink = new T.Color('#ff4fc3'),
    mint = new T.Color('#86fadd'),
    gold = new T.Color('#ffc766'),
    white = new T.Color('#ffffff');
  const light = (x: number, y: number, z: number, tint: T.Color, scale = 1) => {
    position.push(x, y, z);
    color.push(tint.r, tint.g, tint.b);
    size.push(scale);
  };
  const mixed = new T.Color();
  const girth = (z: number) =>
    2.5 *
    T.MathUtils.smoothstep(z, 5, 24) ** 0.5 *
    (1 - 0.94 * T.MathUtils.smoothstep(z, 48, LENGTH));
  // Body: staggered rings, so the lights read as scales.
  for (let ring = 0, z = 9; z < LENGTH; ring++, z += 0.78) {
    const r = Math.max(1.05 * (1 - z / LENGTH) + 0.12, girth(z)),
      count = Math.max(3, Math.round(r * 5.6));
    for (let i = 0; i < count; i++) {
      const a = ((i + (ring % 2) / 2) / count) * Math.PI * 2;
      const belly = Math.sin(a) < -0.45;
      mixed.copy(violet).lerp(pink, 0.5 + 0.5 * Math.sin(z * 0.09));
      light(Math.cos(a) * r * 0.86, Math.sin(a) * r, z, belly ? gold : mixed, belly ? 0.85 : 0.8);
    }
    // A ragged mane along the spine, tallest behind the head.
    if (ring % 2 === 0) {
      const crest = 1.1 + 2.1 * Math.exp(-(z - 9) / 16) + (ring % 4 === 0 ? 0.7 : 0);
      for (let h = 0.35; h < crest * (1 - (z / LENGTH) * 0.45); h += 0.55)
        light(0, r + h, z + h * 0.75, mint, 0.95);
    }
  }
  for (const side of [-1, 1]) {
    // Skull and long jaws, narrowing to the nose.
    for (let z = 0; z <= 9; z += 0.6) {
      const wide = 0.75 + 1.35 * T.MathUtils.smoothstep(z, 1, 7);
      const brow = 0.7 + 1.7 * T.MathUtils.smoothstep(z, 3, 7.5);
      light(side * wide, 0.35, z, pink);
      light(side * wide * 0.62, brow, z, pink);
      light(side * wide * 0.2, brow + 0.25, z, violet);
      // The lower jaw hangs open and closes toward the throat.
      if (z > 1.2) {
        light(side * wide * 0.72, -0.7 - (9 - z) * 0.2, z, gold);
        light(side * wide * 0.3, -0.95 - (9 - z) * 0.2, z, gold);
      }
      if (z > 0.6 && z < 5.4 && Math.round(z / 0.6) % 2 === 0)
        light(side * wide * 0.8, -0.25, z, white, 0.8);
    }
    light(side * 1.35, 1.7, 5.4, white, 2.6);
    light(side * 0.5, 1.15, 0.2, mint, 1.2);
    // Swept antlers with one tine.
    for (let i = 0; i < 13; i++) {
      const n = i / 12;
      light(side * (1.1 + 2.1 * n), 2.4 + 3.3 * n - n * n * 0.8, 7 + 6.5 * n, white, 1.05);
      if (i < 5) light(side * (2.1 + i * 0.3), 4.1 + i * 0.5, 10 - i * 0.15, white, 0.9);
    }
    // Whiskers trail from the nose.
    for (let i = 0; i < 26; i++) {
      const n = i / 25;
      light(
        side * (0.9 + 4.6 * Math.sqrt(n)),
        0.4 + Math.sin(n * 7) * 0.9,
        0.6 + 15 * n,
        mint,
        0.95 - n * 0.4,
      );
    }
    // Short legs, folded back in flight, with three claws each.
    for (const hip of [27, 60]) {
      const r = girth(hip);
      for (let i = 0; i < 7; i++)
        light(side * (r * 0.8 + i * 0.36), -r * 0.6 - i * 0.42, hip + i * 0.3, violet, 1);
      for (let i = 0; i < 6; i++)
        light(
          side * (r * 0.8 + 2.4 - i * 0.1),
          -r * 0.6 - 2.6 - i * 0.12,
          hip + 2 + i * 0.55,
          pink,
        );
      for (const claw of [-0.6, 0, 0.6])
        for (let i = 0; i < 3; i++)
          light(
            side * (r * 0.8 + 1.8 + claw),
            -r * 0.6 - 3.3 - i * 0.12,
            hip + 5.2 + i * 0.4,
            gold,
            0.9,
          );
    }
    // A forked tail fin.
    for (let i = 0; i < 16; i++)
      light(side * i * 0.17, Math.sin((i / 15) * Math.PI) * 0.8, LENGTH - 3 + i * 0.5, mint, 1);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(color, 3));
  geometry.setAttribute('size', new T.Float32BufferAttribute(size, 1));
  return geometry;
}

const material = (uniforms: Record<string, T.IUniform>, reflected: boolean) =>
  new T.ShaderMaterial({
    uniforms,
    defines: { SCALE: SCALE.toFixed(2), ...(reflected ? { REFLECTED: '' } : {}) },
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: `
      attribute vec3 color;
      attribute float size;
      uniform vec3 uJoints[${JOINTS}];
      uniform float uTime, uMotion, uLow, uBeatAge, uScale;
      varying vec3 vColor;
      void main() {
        // Bend the straight formation along the joints, using the curve's own tangent.
        float at = clamp(position.z / ${SPACING.toFixed(5)} + 1., 1., ${JOINTS - 3}.999);
        int i = int(at);
        float t = at - float(i);
        vec3 a = uJoints[i-1], b = uJoints[i], c = uJoints[i+1], d = uJoints[i+2];
        vec3 center = .5*((2.*b)+(c-a)*t+(2.*a-5.*b+4.*c-d)*t*t+(3.*b-a-3.*c+d)*t*t*t);
        vec3 back = normalize(.5*((c-a)+2.*(2.*a-5.*b+4.*c-d)*t+3.*(3.*b-a-3.*c+d)*t*t));
        vec3 side = normalize(cross(vec3(0.,1.,0.), back));
        vec3 up = cross(back, side);
        // Past the last joint the tail fin carries on straight.
        float beyond = max(0., position.z - ${LENGTH}.);
        vec3 world = center + (side*position.x + up*position.y + back*beyond) * SCALE;
        // Drones never hold perfectly still.
        vec3 seed = position*vec3(12.9,78.2,37.7);
        world += .07*uMotion*sin(uTime*vec3(2.1,2.7,1.9) + seed);
        float breath = .5+.5*sin(position.z*.16 - uTime*2.6);
        float front = uBeatAge*85. - position.z;
        float beat = smoothstep(0.,3.,front)*exp(-max(front,0.)*.09)*step(uBeatAge,1.6);
        float power = 1.35 + .3*breath*uMotion + .5*uLow*breath + 1.5*beat;
        float grow = 1.;
        #ifdef REFLECTED
          // Mirror the light in the sea, then place it where that ray meets the surface.
          // Real waves then hide parts of it, and hulls and docks pass in front.
          vec3 mirror = vec3(world.x, -world.y, world.z);
          float reach = (cameraPosition.y - .25) / max(.01, cameraPosition.y - mirror.y);
          float away = reach*length(mirror.xz - cameraPosition.xz);
          mirror.xz += vec2(sin(uTime*1.7+seed.x+world.z), cos(uTime*1.3+seed.y+world.x))
                     * uMotion * min(3., .02*length(mirror.xz - cameraPosition.xz));
          world = mix(cameraPosition, mirror, reach);
          power *= .2*smoothstep(6., 40., away);
          grow = 2.1;
        #endif
        vec4 view = viewMatrix * vec4(world, 1.);
        gl_Position = projectionMatrix * view;
        #ifdef REFLECTED
          // The sprite is as large as the light it mirrors, not as the nearer water point.
          float pixels = 1.15*size*grow*uScale*reach / max(.1, -view.z);
        #else
          float pixels = 1.15*size*uScale / max(.1, -view.z);
        #endif
        gl_PointSize = clamp(pixels, 1.6, 64.);
        // Below that size a light gets dimmer instead of smaller.
        vColor = color*power*min(1., pixels/1.6 + .12);
      }`,
    fragmentShader: `
      varying vec3 vColor;
      void main() {
        float d = length(gl_PointCoord-.5)*2.;
        float core = 1.-smoothstep(.18,.5,d);
        float halo = (1.-smoothstep(0.,1.,d));
        gl_FragColor = vec4(vColor*(core*1.25+halo*halo*.5), 1.);
      }`,
  });

/** A drone display over the port: hundreds of lights flying in formation as one dragon. */
export function createLightDragon(track: Track) {
  const group = new T.Group();
  group.name = 'light-dragon';
  const joints = Array.from({ length: JOINTS }, () => new T.Vector3());
  const uniforms = {
    uJoints: { value: joints },
    uTime: { value: 0 },
    uMotion: { value: 1 },
    uLow: { value: 0 },
    uBeatAge: { value: 99 },
    uScale: { value: 600 },
  };
  const geometry = formation(),
    size = new T.Vector2();
  for (const reflected of [false, true]) {
    const lights = new T.Points(geometry, material(uniforms, reflected));
    lights.name = reflected ? 'dragon-reflection' : 'dragon-lights';
    lights.frustumCulled = false;
    lights.renderOrder = 2;
    lights.onBeforeRender = (renderer, _scene, camera) => {
      const target = renderer.getRenderTarget();
      const height = target ? target.height : renderer.getDrawingBufferSize(size).y;
      uniforms.uScale.value = (height * camera.projectionMatrix.elements[5]) / 2;
    };
    group.add(lights);
  }
  let beat = 0,
    beatAt = -99,
    flown = -1,
    last = 0;
  return {
    group,
    update(
      time: number,
      rider: Point,
      bands: Spectrum,
      music?: MusicSpectrum,
      reducedMotion = false,
    ) {
      const target = meetingPoint(nearestPoint(track, rider) / track.points.length);
      const dt = time - last;
      last = time;
      if (flown < 0 || dt < 0 || dt > 1) flown = target;
      else {
        // It eases toward the meeting, so a crash or a reset never makes it jump.
        const lag =
          T.MathUtils.euclideanModulo(target - flown + CIRCUIT / 2, CIRCUIT) - CIRCUIT / 2;
        flown += T.MathUtils.clamp(CRUISE + lag * 0.5, 9, 40) * dt;
      }
      // With reduced motion the body stays rigid and unlit by the beat while it glides past.
      const t = reducedMotion ? 0 : time;
      joints.forEach((joint, i) => dragonPoint(flown, (i - 1) * SPACING, t, joint));
      if (music && music.beat !== beat) {
        beat = music.beat;
        beatAt = time;
      }
      if (time < beatAt) beatAt = -99;
      uniforms.uTime.value = t;
      uniforms.uMotion.value = reducedMotion ? 0 : 1;
      uniforms.uLow.value = reducedMotion ? 0 : bands.low;
      uniforms.uBeatAge.value = reducedMotion || !music ? 99 : time - beatAt;
    },
  };
}
