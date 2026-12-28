import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Landform } from './course-layout';
import { box, dark, glowing } from './geometry';
import type { ShoreField } from './shore';
import type { Point, Track } from './tracks';

const SODIUM = 0xffa347,
  LAMP_SPACING = 34;
/** The bays that spill, west to east, and how far the water lands from the dam's face. */
const BAYS = [-52, -14, 24, 62, 100, 138, 176],
  BAY_WIDTH = 30,
  THROW = 9;

const concrete = new T.MeshStandardMaterial({
  color: 0x59605f,
  roughness: 0.95,
  flatShading: true,
});
const steel = new T.MeshStandardMaterial({
  color: 0x37474f,
  roughness: 0.5,
  metalness: 0.5,
  flatShading: true,
});

export interface Lamp extends Point {
  y: number;
  /** Away from the wall, over the water. */
  nx: number;
  nz: number;
}
const damOf = (track: Track) => track.land.find((land) => land.name === 'Dam')!;

/** A dark bar without the glowing outline that `box` draws. */
function plain(parent: T.Group, w: number, h: number, d: number, x: number, y: number, z: number) {
  const bar = new T.Mesh(new T.BoxGeometry(w, h, d), dark);
  bar.position.set(x, y, z);
  parent.add(bar);
}

/** Lamp posts along every wall that faces ridden water. */
export function damLamps(track: Track): Lamp[] {
  const route = track.points.filter((_, i) => i % 6 === 0);
  return track.land.flatMap((land) =>
    land.outline.flatMap((a, i) => {
      const b = land.outline[(i + 1) % land.outline.length],
        length = Math.hypot(b.x - a.x, b.z - a.z);
      if (length < 40 || land.name === 'Dam') return [];
      const tx = (b.x - a.x) / length,
        tz = (b.z - a.z) / length,
        count = Math.floor(length / LAMP_SPACING);
      return Array.from({ length: count }, (_, n) => {
        const along = (length * (n + 0.5)) / count;
        return { x: a.x + tx * along, z: a.z + tz * along, y: land.height, nx: tz, nz: -tx };
      }).filter((lamp) =>
        route.some(
          (p) =>
            Math.hypot(p.x - lamp.x, p.z - lamp.z) < 48 &&
            (p.x - lamp.x) * lamp.nx + (p.z - lamp.z) * lamp.nz > 8,
        ),
      );
    }),
  );
}

/**
 * Lamplight and churned water for every cell of the shore grid, two values from 0 to 1 each.
 * Each source paints only the cells near it, which keeps this under a frame on a phone.
 */
export function damWater(track: Track, field: ShoreField): Float32Array {
  const cells = new Float32Array(field.width * field.height * 2);
  const paint = (
    [x0, x1]: number[],
    [z0, z1]: number[],
    channel: 0 | 1,
    value: (x: number, z: number, before: number) => number,
  ) => {
    const column = (x: number) =>
        T.MathUtils.clamp(Math.round((x - field.x) / field.spacing), 0, field.width - 1),
      row = (z: number) =>
        T.MathUtils.clamp(Math.round((z - field.z) / field.spacing), 0, field.height - 1);
    for (let j = row(z0); j <= row(z1); j++)
      for (let i = column(x0); i <= column(x1); i++) {
        const at = (j * field.width + i) * 2 + channel;
        cells[at] = value(field.x + i * field.spacing, field.z + j * field.spacing, cells[at]);
      }
  };
  for (const lamp of damLamps(track)) {
    const x0 = lamp.x + lamp.nx * 5,
      z0 = lamp.z + lamp.nz * 5;
    paint([x0 - 22, x0 + 22], [z0 - 22, z0 + 22], 0, (x, z, before) =>
      Math.min(1, before + Math.exp(-((x - x0) ** 2 + (z - z0) ** 2) / 90)),
    );
  }
  const foot = damOf(track).outline[2].z + THROW - 3;
  for (const bay of BAYS)
    paint([bay - 28, bay + 28], [foot - THROW, foot + 95], 1, (x, z, before) => {
      const beside = Math.max(0, Math.abs(x - bay) - BAY_WIDTH / 2 + 2),
        away = Math.max(0, z - foot);
      return Math.max(before, Math.exp(-((beside / 7) ** 2) - (away / 44) ** 2));
    });
  // The turbines let their water out under the hall's east side.
  paint([118, 226], [-306, -138], 1, (x, z, before) =>
    Math.max(before, 0.42 * Math.exp(-(Math.hypot((x - 172) / 34, (z + 222) / 52) ** 4))),
  );
  return cells;
}

/** Concrete that is pale at the top and dark with weed at the waterline. */
export function wallGeometry(land: Landform) {
  const [a, , b] = land.outline,
    height = land.height + 4;
  const geometry = new T.BoxGeometry(b.x - a.x, height, b.z - a.z, 1, 6, 1).toNonIndexed();
  geometry.translate(land.x, land.height - height / 2, land.z);
  const position = geometry.getAttribute('position'),
    normal = geometry.getAttribute('normal'),
    weed = new T.Color('#141f1d'),
    wall = new T.Color('#4a5150'),
    top = new T.Color('#5d6462'),
    color = new T.Color();
  const colors = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    if (normal.getY(i) > 0.5) color.copy(top);
    else color.lerpColors(weed, wall, T.MathUtils.smoothstep(position.getY(i), 0.4, 3.4));
    color.toArray(colors, i * 3);
  }
  geometry.setAttribute('color', new T.BufferAttribute(colors, 3));
  return geometry;
}

/** Buttresses, parapets, lamps and the buildings. All of it stands on or against the walls. */
export function addDamScenery(parent: T.Group, track: Track, lamps = damLamps(track)) {
  const lit = glowing(SODIUM, 1.5),
    window = glowing(0xffb768, 0.55),
    cool = glowing(track.accent, 0.9);
  for (const land of track.land) {
    const [a, , c] = land.outline,
      width = c.x - a.x,
      length = c.z - a.z,
      long = Math.max(width, length),
      upright = length > width;
    // A curb along the top edge, and shallow buttresses that stay inside the collision outline's reach.
    for (const side of [-1, 1]) {
      const x = land.x + (upright ? (side * (width - 0.8)) / 2 : 0),
        z = land.z + (upright ? 0 : (side * (length - 0.8)) / 2);
      const curb = new T.Mesh(
        new T.BoxGeometry(upright ? 0.8 : width, 0.9, upright ? length : 0.8),
        concrete,
      );
      curb.position.set(x, land.height + 0.45, z);
      parent.add(curb);
      if (land.name === 'Dam') continue;
      const count = Math.floor(long / 17);
      for (let i = 0; i < count; i++) {
        const along = long * ((i + 0.5) / count - 0.5);
        const rib = new T.Mesh(
          new T.BoxGeometry(upright ? 0.5 : 1.8, land.height + 3.6, upright ? 1.8 : 0.5),
          concrete,
        );
        rib.position.set(
          upright ? land.x + (side * (width + 0.4)) / 2 : land.x + along,
          land.height / 2 - 1.9,
          upright ? land.z + along : land.z + (side * (length + 0.4)) / 2,
        );
        parent.add(rib);
      }
    }
  }
  for (const lamp of lamps) {
    const arm = new T.Group();
    arm.position.set(lamp.x - lamp.nx * 0.8, lamp.y, lamp.z - lamp.nz * 0.8);
    arm.rotation.y = Math.atan2(lamp.nx, lamp.nz);
    const pole = new T.Mesh(new T.CylinderGeometry(0.12, 0.2, 7, 5), steel);
    pole.position.y = 3.5;
    const reach = new T.Mesh(new T.BoxGeometry(0.16, 0.16, 3), steel);
    reach.position.set(0, 6.9, 1.4);
    const hood = new T.Mesh(new T.BoxGeometry(0.75, 0.2, 1.5), dark);
    hood.position.set(0, 6.95, 2.8);
    const bulb = new T.Mesh(new T.BoxGeometry(0.55, 0.14, 1.2), lit);
    bulb.position.set(0, 6.8, 2.8);
    arm.add(pole, reach, hood, bulb);
    parent.add(arm);
  }
  const named = (name: string) => track.land.find((land) => land.name === name)!;
  // The turbine hall: a long, low building with a row of tall windows down each side.
  const hall = named('Turbine hall');
  box(parent, 46, 15, 140, hall.x, hall.height + 7.5, hall.z, track.accent, concrete);
  box(parent, 50, 1.6, 144, hall.x, hall.height + 15.8, hall.z, track.accent, dark);
  for (let i = 0; i < 10; i++)
    box(
      parent,
      46.4,
      8.5,
      5.5,
      hall.x,
      hall.height + 7.4,
      hall.z - 60 + i * 13.3,
      0xffc987,
      window,
    );
  const power = named('Powerhouse');
  box(parent, 130, 24, 20, power.x, power.height + 12, power.z, track.accent, concrete);
  box(parent, 134, 1.4, 23, power.x, power.height + 24.7, power.z, track.accent, dark);
  for (let i = 0; i < 9; i++)
    box(parent, 7, 14, 20.4, power.x - 56 + i * 14, power.height + 12, power.z, 0xffc987, window);
  // Glazing bars, so the windows read as tall panes and not as blank panels.
  for (let i = 0; i < 9; i++)
    for (const [x, y, w, h] of [
      [-1.2, 12, 0.3, 14],
      [1.2, 12, 0.3, 14],
      [0, 8.6, 7, 0.3],
      [0, 13, 7, 0.3],
    ])
      plain(parent, w, h, 20.8, power.x - 56 + i * 14 + x, power.height + y, power.z);
  for (let i = 0; i < 10; i++)
    for (const [z, y, h, d] of [
      [-0.9, 7.4, 8.5, 0.3],
      [0.9, 7.4, 8.5, 0.3],
      [0, 8.6, 0.3, 5.5],
    ])
      plain(parent, 46.8, h, d, hall.x, hall.height + y, hall.z - 60 + i * 13.3 + z);
  // Line towers carry the power away along both outer walls.
  for (const name of ['West wall', 'East wall']) {
    const wall = named(name);
    for (const z of [-330, -170, -10]) {
      for (const [x, y, w, h] of [
        [-2.6, 13, 0.6, 26],
        [2.6, 13, 0.6, 26],
        [0, 33, 0.8, 16],
        [0, 27, 17, 0.7],
        [0, 34, 12, 0.6],
      ])
        box(parent, w, h, 0.6, wall.x + x, wall.height + y, z, track.accent, steel);
      box(parent, 0.9, 0.9, 0.9, wall.x, wall.height + 41.6, z, 0xff5146, glowing(0xff5146, 2));
    }
  }
  // The dam itself: piers between the bays, a road along the crest and a gatehouse at each end.
  const dam = damOf(track),
    face = Math.max(...dam.outline.map((p) => p.z));
  for (let i = 0; i <= BAYS.length; i++) {
    const x = (BAYS[i] ?? BAYS[i - 1] + 38) - 19;
    box(parent, 6, dam.height + 9, 11, x, (dam.height + 1) / 2, face + 1.5, track.accent, concrete);
    box(parent, 1.6, 0.7, 1.6, x, dam.height + 5.4, face + 3, SODIUM, lit);
  }
  box(parent, 280, 1.6, 9, 62, dam.height + 7, face - 5, track.accent, concrete);
  box(parent, 280, 0.35, 0.4, 62, dam.height + 8, face - 0.4, track.accent, cool);
  for (const x of [-88, 212]) {
    box(parent, 20, 24, 20, x, dam.height + 12, face - 12, track.accent, concrete);
    box(parent, 20.4, 3, 20.4, x, dam.height + 17, face - 12, 0xffc987, window);
  }
}

export const noiseGLSL = `
  float hash(vec2 p) {
    vec3 q = fract(p.xyx*vec3(.1031,.1030,.0973));
    q += dot(q,q.yzx+33.33);
    return fract((q.x+q.y)*q.z);
  }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
  }`;

/** The same numbers every time, from 0 to 1. */
const lottery = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};

/** Where the falls hit: clumps of water thrown up and out, falling back into the boil. */
function createPlunge(z: number, uTime: { value: number }) {
  const CLUMPS = 420,
    random = lottery(97),
    seeds = new Float32Array(CLUMPS * 4).map(random),
    quad = new T.PlaneGeometry(1, 1),
    splash = new T.InstancedBufferGeometry();
  splash.index = quad.index;
  splash.setAttribute('position', quad.getAttribute('position'));
  splash.setAttribute('uv', quad.getAttribute('uv'));
  splash.setAttribute('aSeed', new T.InstancedBufferAttribute(seeds, 4));
  splash.instanceCount = CLUMPS;
  const plunge = new T.Mesh(
    splash,
    new T.ShaderMaterial({
      uniforms: { uTime },
      transparent: true,
      depthWrite: false,
      vertexShader: `
        attribute vec4 aSeed;
        uniform float uTime;
        varying vec2 vUv;
        varying float vLife, vSeed;
        void main() {
          float seconds = 1.1+.8*aSeed.y;
          float turn = uTime/seconds+aSeed.z;
          float life = fract(turn), t = life*seconds;
          // Every throw starts somewhere else, at its own strength.
          float throwOf = fract(sin(floor(turn)*12.9898+aSeed.w*78.233)*43758.5453);
          float bay = floor(aSeed.x*${BAYS.length}.);
          float strong = .45+.55*throwOf;
          vec3 p = vec3(${BAYS[0]}.+bay*38.+(fract(aSeed.x*${BAYS.length}.+throwOf)-.5)*${BAY_WIDTH - 2}.,
                        -.3+strong*(6.+5.*aSeed.y)*t-4.9*t*t,
                        ${z.toFixed(1)}+strong*(1.+7.*aSeed.w)*t);
          p.x += (aSeed.z-.5)*5.*t;
          vec4 view = viewMatrix*vec4(p,1.);
          float size = (1.3+2.6*aSeed.w)*(.55+1.1*life);
          float a = aSeed.z*6.2832+(aSeed.y-.5)*2.*t;
          view.xy += mat2(cos(a),sin(a),-sin(a),cos(a))*position.xy*size;
          vUv = uv;
          vLife = life;
          vSeed = aSeed.w*40.+throwOf*9.;
          gl_Position = projectionMatrix*view;
        }`,
      fragmentShader: `
        varying vec2 vUv;
        varying float vLife, vSeed;
        ${noiseGLSL}
        void main() {
          vec2 q = vUv-.5;
          float torn = noise(vUv*4.+vSeed)*.6+noise(vUv*10.+vSeed)*.4;
          // A clump comes apart into drops as it goes.
          float body = 1.-length(q)*2.-(.25+.75*vLife)*(1.-torn)*.9;
          float cover = smoothstep(0.,.12,body)*smoothstep(0.,.08,vLife)*(1.-smoothstep(.75,1.,vLife));
          if (cover < .01) discard;
          gl_FragColor = vec4(mix(vec3(.3,.45,.48),vec3(.56,.7,.72),torn+q.y*.6),cover*.85);
        }`,
    }),
  );
  plunge.name = 'plunge';
  plunge.frustumCulled = false;
  plunge.renderOrder = 1;
  return plunge;
}

/** What moves: water over the seven bays, spray at their feet and the light under every lamp. */
export function createDam(track: Track) {
  const group = new T.Group();
  group.name = 'dam';
  const dam = damOf(track),
    face = Math.max(...dam.outline.map((p) => p.z)),
    uTime = { value: 0 },
    lamp = new T.Color(SODIUM);
  // The sheet follows the crest over, falls, and kicks out a little at the foot.
  const sheet = new T.PlaneGeometry(BAY_WIDTH + 3, 1, 10, 28),
    at = sheet.getAttribute('position');
  for (let i = 0; i < at.count; i++) {
    const down = 0.5 - at.getY(i),
      drop = down ** 1.55;
    at.setXYZ(i, at.getX(i), (dam.height + 1.5) * (1 - drop) - 1.5 * drop, THROW * down ** 0.7 - 1);
  }
  const falls = new T.Mesh(
    mergeGeometries(BAYS.map((x) => sheet.clone().translate(x, 0, face)))!,
    new T.ShaderMaterial({
      uniforms: { uTime, uLamp: { value: lamp }, uDeep: { value: new T.Color(track.water) } },
      transparent: true,
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vWorld;
        void main() {
          vUv = uv;
          vWorld = (modelMatrix*vec4(position,1.)).xyz;
          gl_Position = projectionMatrix*viewMatrix*vec4(vWorld,1.);
        }`,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uLamp, uDeep;
        varying vec2 vUv;
        varying vec3 vWorld;
        ${noiseGLSL}
        void main() {
          float down = 1.-vUv.y;
          // Falling water speeds up, so the pattern stretches toward the foot.
          float fall = pow(down,.62)*5.2 - uTime*.95;
          float sway = noise(vec2(vWorld.x*.12,fall*.4))*1.3;
          float ropes = noise(vec2(vWorld.x*.55+sway,fall*.8));
          float strands = noise(vec2(vWorld.x*1.9+sway*2.,fall*2.1+7.));
          float beads = noise(vec2(vWorld.x*5.5,fall*6.+3.));
          // Heavy lumps come down every so often, wider than the ropes around them.
          float surge = noise(vec2(vWorld.x*.16+4.,fall*.62+noise(vec2(vWorld.x*.3,3.))*1.5));
          float body = ropes*.42+strands*.28+beads*.15+surge*.15;
          float broken = smoothstep(.0,.8,down);
          float white = smoothstep(mix(.6,.24,broken),mix(.86,.62,broken),body);
          // Glassy over the crest, then torn into white. Lamps on the piers light the top.
          vec3 thin = mix(uDeep*1.6,vec3(.1,.2,.23),broken);
          vec3 color = mix(thin,mix(vec3(.3,.42,.45),vec3(.5,.62,.64),smoothstep(.45,.75,surge+beads*.2)),white);
          color += uLamp*(.1+.55*white)*exp(-down*3.2);
          color += vec3(.08,.12,.13)*smoothstep(.72,1.,down);
          // The sides fray, more so the longer the water has been falling.
          float side = min(vUv.x,1.-vUv.x)+(strands-.5)*.07*broken;
          float edge = smoothstep(0.,.03+.03*broken,side);
          gl_FragColor = vec4(color,edge*mix(.97,.8+.2*white,broken));
        }`,
    }),
  );
  falls.name = 'falls';
  group.add(falls);

  // Spray hangs in front of the dam and rolls out over the reservoir turn.
  const PUFFS = 240,
    seeds = new Float32Array(PUFFS * 3);
  const random = lottery(41);
  for (let i = 0; i < seeds.length; i++) seeds[i] = random();
  const cloud = new T.InstancedBufferGeometry();
  const quad = new T.PlaneGeometry(1, 1);
  cloud.index = quad.index;
  cloud.setAttribute('position', quad.getAttribute('position'));
  cloud.setAttribute('uv', quad.getAttribute('uv'));
  cloud.setAttribute('aSeed', new T.InstancedBufferAttribute(seeds, 3));
  cloud.instanceCount = PUFFS;
  const mist = new T.Mesh(
    cloud,
    new T.ShaderMaterial({
      uniforms: { uTime, uLamp: { value: lamp } },
      transparent: true,
      depthWrite: false,
      vertexShader: `
        attribute vec3 aSeed;
        uniform float uTime;
        varying vec2 vUv;
        varying float vFade, vHigh;
        void main() {
          float life = fract(aSeed.z + uTime*(.09+.07*aSeed.y));
          float bay = floor(aSeed.x*${BAYS.length}.);
          vec3 p = vec3(${BAYS[0]}. + bay*38. + (fract(aSeed.x*${BAYS.length}.)-.5)*${BAY_WIDTH}.,
                        1. + life*(6.+15.*aSeed.y), ${(face + THROW).toFixed(1)} - 1. + life*(8.+22.*aSeed.y));
          p.x += sin(uTime*.4+aSeed.y*20.)*2.5*life;
          vec4 view = viewMatrix*vec4(p,1.);
          float size = 7.+life*19.;
          view.xy += position.xy*size;
          vUv = uv;
          vHigh = p.y/22.;
          // Puffs thin out close to the camera instead of filling the screen.
          vFade = smoothstep(0.,.18,life)*(1.-smoothstep(.35,1.,life))*smoothstep(6.,30.,-view.z);
          gl_Position = projectionMatrix*view;
        }`,
      fragmentShader: `
        uniform vec3 uLamp;
        varying vec2 vUv;
        varying float vFade, vHigh;
        void main() {
          float d = length(vUv-.5)*2.;
          float puff = pow(max(0.,1.-d),1.6);
          vec3 color = mix(vec3(.34,.45,.48),uLamp*.62,smoothstep(.15,.9,vHigh)*.65);
          gl_FragColor = vec4(color,puff*vFade*.6);
        }`,
    }),
  );
  mist.name = 'spray';
  mist.frustumCulled = false;
  mist.renderOrder = 1;
  group.add(mist);

  group.add(createPlunge(face + THROW - 2, uTime));

  // A soft shaft under each lamp and a pool of light on the wall below it.
  const beams: T.BufferGeometry[] = [];
  for (const { x, y, z, nx, nz } of damLamps(track)) {
    const turn = Math.atan2(nx, nz);
    const pool = new T.PlaneGeometry(20, y + 1.5);
    pool.setAttribute('kind', new T.Float32BufferAttribute(new Array(4).fill(0), 1));
    pool.translate(0, (y + 1.5) / 2 - 1.5, 0.56);
    const shafts = [0, 1].map((side) => {
      const shaft = new T.PlaneGeometry(9, y + 7);
      shaft.setAttribute('kind', new T.Float32BufferAttribute(new Array(4).fill(1), 1));
      shaft.rotateY((side * Math.PI) / 2);
      return shaft.translate(0, (y + 7) / 2 - 0.2, 2);
    });
    for (const part of [pool, ...shafts]) beams.push(part.rotateY(turn).translate(x, 0, z));
  }
  const light = new T.Mesh(
    mergeGeometries(beams)!,
    new T.ShaderMaterial({
      uniforms: { uLamp: { value: lamp } },
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      blending: T.AdditiveBlending,
      vertexShader: `
        attribute float kind;
        varying vec2 vUv;
        varying float vKind;
        void main() {
          vUv = uv;
          vKind = kind;
          gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader: `
        uniform vec3 uLamp;
        varying vec2 vUv;
        varying float vKind;
        void main() {
          float across = abs(vUv.x-.5)*2.;
          float shaft = (1.-smoothstep(0.,1.,across/max(.05,1.04-vUv.y)))*pow(vUv.y,1.6)*.16;
          float pool = pow(max(0.,1.-length(vec2(across,(1.-vUv.y)*.9))),1.5)*.5;
          gl_FragColor = vec4(uLamp*mix(pool,shaft,vKind),1.);
        }`,
    }),
  );
  light.name = 'lamplight';
  light.renderOrder = 0.5;
  group.add(light);
  return {
    group,
    update(time: number, reducedMotion: boolean) {
      // Water still falls with reduced motion, only at a calmer pace.
      uTime.value = reducedMotion ? time * 0.35 : time;
    },
  };
}
