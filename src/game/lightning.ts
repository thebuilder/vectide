import * as T from 'three';

/** Strikes are never closer together than this, and each has two pulses at most. */
export const STRIKE_GAP = 7;
const SLOT = 11,
  SHOWN = 0.62,
  SOUND_SPEED = 343;

const hash = (n: number) => {
  const x = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return x - Math.floor(x);
};

/** Strike times depend on the clock alone, so everyone in an online race hears the same storm. */
export function strikeAt(time: number) {
  const slot = Math.floor(time / SLOT);
  const at = slot * SLOT + hash(slot) * (SLOT - STRIKE_GAP);
  return { slot, at, age: time - at };
}

/** A leader stroke that fades, and one weaker return stroke. */
export function flashLevel(age: number) {
  if (age < 0 || age > SHOWN) return 0;
  const pulse = (start: number, fade: number) =>
    age < start ? 0 : Math.min(1, (age - start) / 0.03, Math.exp((0.05 - age + start) / fade));
  return Math.max(pulse(0, 0.11), 0.55 * pulse(0.26, 0.14));
}

const TRUNK = 26,
  BRANCHES = 5,
  TWIG = 9,
  SEGMENTS = TRUNK + BRANCHES * TWIG;

export interface Viewer {
  x: number;
  z: number;
  yaw: number;
}

export function createLightning() {
  const position = new T.BufferAttribute(new Float32Array(SEGMENTS * 12), 3),
    other = new T.BufferAttribute(new Float32Array(SEGMENTS * 12), 3),
    edge = new T.BufferAttribute(new Float32Array(SEGMENTS * 8), 2);
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', position);
  geometry.setAttribute('other', other);
  geometry.setAttribute('edge', edge);
  geometry.setIndex(
    Array.from({ length: SEGMENTS }, (_, i) => [0, 1, 2, 2, 1, 3].map((n) => i * 4 + n)).flat(),
  );
  const material = new T.ShaderMaterial({
    uniforms: { uLevel: { value: 0 } },
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
    vertexShader: `
      attribute vec3 other;
      attribute vec2 edge;
      varying float vEdge, vPower;
      void main() {
        vec4 here = viewMatrix * vec4(position,1.), there = viewMatrix * vec4(other,1.);
        // Each segment turns to face the camera and stays visible from far away.
        vec2 along = normalize(there.xy/there.z - here.xy/here.z + vec2(1e-6));
        float wide = max(2.4, -here.z*.02);
        here.xy += vec2(-along.y,along.x) * edge.x * edge.y * wide;
        // A slight overlap closes the outside of each bend.
        here.xy -= along * .12 * wide;
        vEdge = edge.x;
        vPower = abs(edge.y);
        gl_Position = projectionMatrix * here;
      }`,
    fragmentShader: `
      uniform float uLevel;
      varying float vEdge, vPower;
      void main() {
        float d = abs(vEdge);
        float core = 1.-smoothstep(.07,.2,d);
        float halo = pow(1.-d,3.);
        gl_FragColor = vec4((vec3(4.2,4.6,5.2)*core + vec3(.32,.5,1.)*halo*.6)*uLevel*vPower, 1.);
      }`,
  });
  const bolt = new T.Mesh(geometry, material);
  bolt.name = 'lightning';
  bolt.frustumCulled = false;
  bolt.renderOrder = 2;
  bolt.visible = false;
  let shape = -1,
    heard = -1;
  const foot = new T.Vector3();
  const build = (slot: number, viewer: Viewer) => {
    let n = slot * 97;
    const random = () => hash(++n);
    // Far ahead and off to one side, clear of the racing line and inside the view.
    const bearing = viewer.yaw + (random() < 0.5 ? -1 : 1) * (0.12 + random() * 0.38);
    const away = 300 + random() * 130;
    foot.set(viewer.x + Math.sin(bearing) * away, -2, viewer.z + Math.cos(bearing) * away);
    let segment = 0;
    const line = (from: T.Vector3, to: T.Vector3, steps: number, jag: number, power: number) => {
      const points = [from.clone()];
      for (let i = 1; i < steps; i++) {
        const p = from.clone().lerp(to, i / steps);
        const free = Math.sin((i / steps) * Math.PI) * 0.6 + 0.4;
        p.x += (random() - 0.5) * jag * free;
        p.y += (random() - 0.5) * jag * 0.45;
        p.z += (random() - 0.5) * jag * free;
        points.push(p);
      }
      points.push(to.clone());
      for (let i = 0; i < steps; i++, segment++)
        for (let corner = 0; corner < 4; corner++) {
          const first = corner < 2,
            here = points[i + (first ? 0 : 1)],
            there = points[i + (first ? 1 : 0)];
          const taper = power * (1 - ((i + (first ? 0 : 1)) / steps) * (power < 1 ? 0.8 : 0));
          const side = corner % 2 ? 1 : -1;
          position.setXYZ(segment * 4 + corner, here.x, here.y, here.z);
          other.setXYZ(segment * 4 + corner, there.x, there.y, there.z);
          // The far end looks back along the segment, so its sign turns left and right around.
          edge.setXY(segment * 4 + corner, side, first ? taper : -taper);
        }
      return points;
    };
    const cloud = new T.Vector3(
      foot.x + (random() - 0.5) * 90,
      215,
      foot.z + (random() - 0.5) * 90,
    );
    const trunk = line(cloud, foot, TRUNK, 19, 1);
    for (let i = 0; i < BRANCHES; i++) {
      const from = trunk[4 + Math.floor(random() * 15)];
      const reach = 24 + random() * 38;
      const to = new T.Vector3(
        from.x + (random() - 0.5) * 2 * reach,
        Math.max(4, from.y - reach * (0.5 + random() * 0.6)),
        from.z + (random() - 0.5) * 2 * reach,
      );
      line(from, to, TWIG, 9, 0.5);
    }
    position.needsUpdate = other.needsUpdate = edge.needsUpdate = true;
  };
  return {
    object: bolt,
    foot,
    /** Thunder, once the sound has covered the distance. */
    onThunder: undefined as ((distance: number) => void) | undefined,
    /** Returns how strongly the strike lights the scene, from 0 to 1. */
    update(time: number, viewer: Viewer, reducedMotion = false) {
      const { slot, age } = strikeAt(time);
      if (slot !== shape && age >= 0) {
        shape = slot;
        build(slot, viewer);
        // Joining or resuming in the middle of a slot must not replay old thunder.
        heard = age > 1 ? slot : slot - 1;
      }
      const distance = Math.hypot(viewer.x - foot.x, viewer.z - foot.z);
      if (shape === slot && heard !== slot && age > distance / SOUND_SPEED) {
        heard = slot;
        this.onThunder?.(distance);
      }
      const level = reducedMotion ? 0 : flashLevel(age);
      bolt.visible = level > 0.01;
      material.uniforms.uLevel.value = level;
      return level;
    },
  };
}
