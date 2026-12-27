import * as T from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { auroraGLSL, auroraUniforms } from './aurora';
import { CALVING, calvingAt } from './calving';
import type { Landform, Sluice } from './course-layout';
import { diveSign, noiseGLSL } from './dam';
import { clamp } from './math';
import { shoreDistance, shoreGLSL } from './shore';
import { SLUICE_DRAFT } from './sluice';
import type { Point, Track } from './tracks';
import { waterGLSL } from './water';
import { pulseGLSL } from './water-pulses';

/** Value noise in space. The first number is the value, the rest its slope. */
const iceGLSL = `
  varying vec3 vIce, vIceUp, vIceData; varying float vIceSea;
  ${auroraGLSL}
  float iceHash(vec3 p) {
    p=fract(p*vec3(.1031,.1030,.0973)+.13);
    p+=dot(p,p.yzx+33.33);
    return fract((p.x+p.y)*p.z);
  }
  vec4 iceNoise(vec3 p) {
    vec3 i=floor(p),f=fract(p),u=f*f*(3.-2.*f),d=6.*f*(1.-f);
    float a=iceHash(i),b=iceHash(i+vec3(1.,0.,0.)),c=iceHash(i+vec3(0.,1.,0.)),e=iceHash(i+vec3(1.,1.,0.));
    float g=iceHash(i+vec3(0.,0.,1.)),h=iceHash(i+vec3(1.,0.,1.)),k=iceHash(i+vec3(0.,1.,1.)),l=iceHash(i+1.);
    float k1=b-a,k2=c-a,k3=g-a,k4=a-b-c+e,k5=a-c-g+k,k6=a-b-g+h,k7=-a+b+c-e+g-h-k+l;
    return vec4(a+k1*u.x+k2*u.y+k3*u.z+k4*u.x*u.y+k5*u.y*u.z+k6*u.z*u.x+k7*u.x*u.y*u.z,
      d*vec3(k1+k4*u.y+k6*u.z+k7*u.y*u.z,k2+k5*u.z+k4*u.x+k7*u.z*u.x,k3+k6*u.x+k5*u.y+k7*u.x*u.y));
  }
  float noise1(float x) {
    float i=floor(x),f=fract(x); f=f*f*(3.-2.*f);
    return mix(iceHash(vec3(i,3.,7.)),iceHash(vec3(i+1.,3.,7.)),f);
  }
  // Fractures are nearly flat sheets. Each runs for a while, stops, and starts again elsewhere.
  float iceSheet(vec3 p, vec3 across, float gap, float width) {
    float at=dot(p,across)/gap+iceNoise(p*.13+across*9.).x*.62;
    float sheet=floor(at+.5),away=abs(at-sheet)*gap;
    float runs=iceNoise(p*.3+sheet*vec3(3.7,1.3,5.1)).x;
    float open=smoothstep(.56,.76,runs);
    float blur=max(fwidth(at)*gap,.001);
    return open*(1.-smoothstep(width*open,width*open+blur*1.5,away))*min(1.,width*2./blur);
  }
  float iceCracks(vec3 p, float width) {
    return max(iceSheet(p,normalize(vec3(.8,.35,.5)),6.3,width),
      max(iceSheet(p,normalize(vec3(-.55,.6,.6)),7.9,width),
        iceSheet(p,normalize(vec3(.2,.9,-.7)),9.1,width*.7)));
  }
`;

/**
 * Glacier ice. The mesh only carries how high a spot is, how deep in a cleft it lies and how much
 * snow it can hold. The shader adds melt channels, layers, fractures below the surface and snow.
 */
export function iceMaterial() {
  const material = new T.MeshStandardMaterial({
    name: 'ice',
    vertexColors: true,
    roughness: 0.3,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
    side: T.DoubleSide,
  });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, auroraUniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vIce, vIceUp, vIceData; varying float vIceSea;',
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        // Taken before the piece moves, so the pattern stays on a block while it falls.
        vIce=position; vIceUp=normal; vIceData=color;
        vIceSea=(modelMatrix*vec4(position,1.)).y;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${iceGLSL}`)
      .replace(
        '#include <color_fragment>',
        `
        vec3 iceView=normalize(vViewPosition);
        vec3 iceEye=inverseTransformDirection(iceView,viewMatrix);
        float iceAway=length(vViewPosition);
        float iceNear=1.-smoothstep(30.,110.,iceAway);
        float iceSide=1.-abs(vIceUp.y);
        vec4 broad=iceNoise(vIce*vec3(.11,.07,.11));
        // Meltwater cuts channels straight down the walls.
        vec4 melt=iceNoise(vIce*vec3(1.15,.1,1.15)+vec3(broad.x*2.,0.,broad.x*2.));
        vec4 fine=iceNoise(vIce*vec3(3.4,.9,3.4));
        // Each year of snowfall is one layer, tilted a little by the flow.
        float layer=vIce.y*.62+broad.x*3.4+vIce.x*.018;
        float band=noise1(layer)*.65+noise1(layer*3.7)*.35;
        float depth=clamp(vIceData.y+.35*(melt.x-.5)*iceSide,0.,1.);
        vec3 iceBody=mix(vec3(.022,.15,.28),vec3(.36,.57,.68),clamp(vIceData.x*.8-.05+.24*band+.25*(broad.x-.5),0.,1.));
        iceBody=mix(iceBody,vec3(.006,.13,.34),.88*depth);
        iceBody*=(.7+.42*band+.3*(fine.x-.5)+.5*(melt.x-.5))*(1.-.35*depth);
        // Up close the layers split into thin sheets, with bubbles trapped between them.
        float close=1.-smoothstep(9.,34.,iceAway);
        float grain=0.;
        if(close>0.) {
          grain=(noise1(layer*13.+fine.x*1.5)-.5)*.7+(iceNoise(vIce*vec3(11.,7.,11.)).x-.5)*.8;
          iceBody*=1.+close*grain*(.55+.45*iceSide);
          iceBody+=vec3(.16,.26,.29)*close*smoothstep(.76,.9,iceNoise(vIce*17.).x+.12*(band-.5))*iceSide;
        }
        // Clear blue bands of refrozen water between the layers.
        iceBody=mix(iceBody,vec3(.01,.24,.42),.6*iceSide*smoothstep(.66,.78,band));
        // Fractures lie at two depths and slide against each other as you ride past.
        vec3 inward=vIce-iceEye*1.4;
        float cracks=iceCracks(vIce,.018);
        float inner=iceCracks(inward*.8+17.,.07);
        iceBody=mix(iceBody,vec3(.3,.62,.74),.36*inner*(1.-depth)*iceNear);
        iceBody=mix(iceBody,vec3(.66,.86,.9),.5*cracks*iceNear);
        // Snow lies where it can, thins out toward the edges, and catches in the cracks.
        float drift=iceNoise(vIce*vec3(.42,.42,.42)+3.).x*.6+fine.x*.4;
        float snow=smoothstep(.62,.86,vIceUp.y+.34*(drift-.5))*vIceData.z;
        snow=max(snow,.8*smoothstep(.62,.8,drift+vIceUp.y*.35)*smoothstep(.25,.6,vIceUp.y)*vIceData.z);
        vec3 snowColor=mix(vec3(.4,.55,.68),vec3(.72,.82,.88),smoothstep(.25,.8,drift));
        // The top of a wall is packed snow that has not turned to ice yet.
        float cap=vIceData.x+.16*(drift-.5)+.1*(melt.x-.5);
        snow=max(snow,smoothstep(.83,.93,cap)*vIceData.z*.92);
        // Bare, wind-polished ice shows through on the flat tops.
        float polished=smoothstep(.56,.72,broad.x+.25*(drift-.5))*smoothstep(.8,.97,vIceUp.y);
        snow*=1.-.72*polished;
        // Swell keeps the lowest part wet and clear.
        float wetLine=1.-smoothstep(.15,1.15+.5*melt.x,vIceSea);
        snow*=1.-wetLine;
        iceBody=mix(iceBody,vec3(.02,.36,.44),.75*wetLine);
        diffuseColor.rgb=mix(iceBody,snowColor,snow);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `float roughnessFactor=mix(.16+.3*fine.x+.2*melt.x,.95,snow);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `
        vec3 iceSlope=melt.yzw*vec3(1.15,.1,1.15)*.2*iceSide+fine.yzw*vec3(3.4,.9,3.4)*.035*iceNear;
        iceSlope=mix(iceSlope,fine.yzw*vec3(.05,.0,.05),snow);
        iceSlope-=vIceUp*dot(iceSlope,vIceUp);
        normal=normalize(normal-(viewMatrix*vec4(iceSlope,0.)).xyz*faceDirection);`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `
        vec3 iceNormal=inverseTransformDirection(normal,viewMatrix);
        float iceRim=pow(1.-clamp(dot(iceNormal,iceEye),0.,1.),3.);
        // Light that entered elsewhere leaves through clefts and thin edges, always blue.
        totalEmissiveRadiance+=(1.-snow)*(vec3(.0,.055,.1)*depth+vec3(.0,.09,.1)*wetLine
          +vec3(.0,.03,.045)*vIceData.x);
        vec3 glow=auroraGlow(iceNormal);
        totalEmissiveRadiance+=glow*mix(.1+.1*depth,.34,snow)*(.4+.6*max(0.,iceNormal.y*.5+.5));
        totalEmissiveRadiance+=auroraLight(reflect(-iceEye,iceNormal))*(1.-snow)*(.07+.7*iceRim);
        // A few flakes face the light and sparkle when the camera moves.
        vec3 flake=floor(vIce*9.);
        float spark=step(.985,iceHash(flake))*pow(.5+.5*sin(iceHash(flake+5.)*60.+dot(iceEye,vec3(23.,17.,29.))*3.),24.);
        totalEmissiveRadiance+=snow*spark*vec3(.5,.75,.8)*(1.-smoothstep(14.,38.,iceAway));`,
      );
  };
  material.customProgramCacheKey = () => 'glacier-ice';
  return material;
}

/** Stores what the shader needs in the vertex color: height share, cleft depth and snow cover. */
function paint(positions: number[], depths: number[], height: number, snow = 1) {
  const raw = new T.BufferGeometry();
  raw.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  // Gentle bends are round and real edges stay sharp.
  const geometry = toCreasedNormals(raw, 0.42);
  const data = new Float32Array(positions.length);
  for (let i = 0; i < depths.length; i++)
    data.set([clamp(positions[i * 3 + 1] / Math.max(3, height), 0, 1), depths[i], snow], i * 3);
  geometry.setAttribute('color', new T.BufferAttribute(data, 3));
  return geometry;
}

/**
 * Low floes are flat with a worn edge. Tall ice breaks into columns. The waterline always stays on
 * the collision outline, and everything above it leans inward.
 */
export function iceGeometry(land: Landform, seed: number): T.BufferGeometry {
  const { outline, height } = land,
    tall = height > 6,
    step = tall ? 5 : 4;
  const reach = Math.min(
    ...outline.map((p, i) => {
      const q = outline[(i + 1) % outline.length];
      return (
        Math.abs((q.x - p.x) * (land.z - p.z) - (q.z - p.z) * (land.x - p.x)) /
        Math.max(0.01, Math.hypot(q.x - p.x, q.z - p.z))
      );
    }),
  );
  const edge = outline.flatMap((p, i) => {
    const q = outline[(i + 1) % outline.length],
      length = Math.hypot(q.x - p.x, q.z - p.z),
      count = Math.max(1, Math.round(length / step)),
      nx = -(q.z - p.z) / Math.max(0.01, length),
      nz = (q.x - p.x) / Math.max(0.01, length);
    // Whichever side the center is on is the inside.
    const side = Math.sign((land.x - p.x) * nx + (land.z - p.z) * nz) || 1;
    return Array.from({ length: count }, (_, j) => ({
      x: p.x + ((q.x - p.x) * j) / count,
      z: p.z + ((q.z - p.z) * j) / count,
      nx: nx * side,
      nz: nz * side,
    }));
  });
  const noise = (i: number, salt: number) => {
    const n = Math.sin(i * 127.1 + salt * 311.7 + seed * 74.7) * 43758.5453;
    return n - Math.floor(n);
  };
  const columns = edge.map(({ x, z, nx, nz }, i) => {
    const jag = noise(i, 1),
      split = i % 2 ? noise(i, 2) : 0.15 * noise(i, 2),
      broad = 0.5 + 0.5 * Math.sin(i * 0.37 + seed * 2.1),
      // Neighboring columns lean together in towers, with a gap down to the wall between them.
      tower = Math.floor(i / 5 + 0.6 * Math.sin(i * 0.21)),
      crown = 0.84 + 0.3 * noise(tower, 3);
    const at = (inset: number, y: number, depth = 0) => {
      const d = Math.min(inset, reach * 0.62);
      return { x: x + nx * d, y, z: z + nz * d, depth };
    };
    return tall
      ? [
          at(0.4, -2.5),
          at(0, 0.1),
          at(0.7 + 0.8 * jag, 1.2, 0.2),
          at(0.4 + 3.4 * split, height * (0.3 + 0.08 * jag), split),
          at(1.2 + 4.6 * split, height * (0.6 + 0.12 * jag), split),
          at(
            2.2 + 4.8 * split + 2 * jag,
            height * (0.86 + 0.14 * jag * broad) * crown,
            split * 0.6,
          ),
          at(reach * (0.3 + 0.12 * jag), height * (0.96 + 0.2 * broad * jag) * (0.4 + 0.6 * crown)),
          at(reach * 0.6, height * (1.02 + 0.16 * broad)),
        ]
      : [
          at(0.3, -2.5),
          at(0, 0.1),
          at(0.4 + 0.2 * jag, 0.7, 0.1),
          at(0.1 + 0.3 * split, height * 0.66, 0.4 * split),
          at(0.35 + 0.8 * jag * split, height - 0.1),
          at(Math.min(reach * 0.45, 1.8 + 1.2 * jag), height + 0.22 * broad),
        ];
  });
  const positions: number[] = [],
    depths: number[] = [];
  type Corner = (typeof columns)[number][number];
  const triangle = (...corners: Corner[]) => {
    for (const { x, y, z, depth } of corners) {
      positions.push(x, y, z);
      depths.push(depth);
    }
  };
  const top = { x: land.x, y: height * (tall ? 1.14 : 1) + 0.15, z: land.z, depth: 0 };
  // Outlines run either way round, so the winding follows the first one.
  const [p, q] = edge,
    flip = (q.x - p.x) * p.nz - (q.z - p.z) * p.nx > 0;
  const face = (a: Corner, b: Corner, c: Corner) => (flip ? triangle(a, c, b) : triangle(a, b, c));
  columns.forEach((column, i) => {
    const next = columns[(i + 1) % columns.length];
    for (let ring = 0; ring < column.length - 1; ring++) {
      face(column[ring], column[ring + 1], next[ring]);
      face(next[ring], column[ring + 1], next[ring + 1]);
    }
    face(column[column.length - 1], top, next[next.length - 1]);
  });
  return paint(positions, depths, height);
}

/** A bridge of ice across the lead. It hangs just into the water, so the only way on is under. */
export function addIceBridges(parent: T.Group, track: Track, material: T.Material) {
  for (const sluice of track.sluices ?? []) parent.add(createBridge(sluice, material));
}
function createBridge(sluice: Sluice, material: T.Material) {
  const bridge = new T.Group();
  bridge.name = 'ice bridge';
  bridge.position.set(sluice.x, 0, sluice.z);
  bridge.rotation.y = Math.atan2(sluice.tx, sluice.tz);
  const { width, thickness, height } = sluice;
  const box = new T.BoxGeometry(
    width + 3,
    height + SLUICE_DRAFT,
    thickness - 1,
    7,
    3,
    4,
  ).toNonIndexed();
  box.translate(0, (height - SLUICE_DRAFT) / 2, 0);
  const at = box.getAttribute('position'),
    positions: number[] = [];
  for (let i = 0; i < at.count; i++) {
    const x = at.getX(i),
      y = at.getY(i),
      z = at.getZ(i);
    // Only the top is uneven. The faces stay flat for the signs.
    const rise = y > height - 0.1 ? 0.35 * Math.sin(x * 0.9 + 1) * Math.cos(z * 0.6) - 0.25 : 0;
    positions.push(x, y + rise, z);
  }
  bridge.add(
    new T.Mesh(
      paint(
        positions,
        positions.filter((_, i) => i % 3 === 0).map(() => 0),
        height,
      ),
      material,
    ),
  );
  bridge.add(diveSign(width, (thickness - 1) / 2 + 0.06, [2.15], 0.55));
  return bridge;
}

/** Thin pancakes of ice that ride on the swell between the course and the floes beyond it. */
function createDrift(track: Track, water: T.ShaderMaterial) {
  const spots: (Point & { size: number })[] = [];
  let seed = 7;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const route = track.points.filter((_, i) => i % 4 === 0);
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
    spots.push({ x, z, size });
  }
  // Pancake ice has a raised rim from bumping into its neighbors.
  const pancake = new T.LatheGeometry(
      [
        [0.9, -0.22],
        [1, 0.1],
        [0.94, 0.27],
        [0.82, 0.24],
        [0.7, 0.13],
        [0, 0.12],
      ].map(([x, y]) => new T.Vector2(x, y)),
      14,
    ),
    at = pancake.getAttribute('position'),
    tint = new Float32Array(at.count * 3),
    rim = new T.Color('#cfe2ea'),
    middle = new T.Color('#6fa3bb');
  for (let i = 0; i < at.count; i++) {
    const angle = Math.atan2(at.getZ(i), at.getX(i)),
      radius = Math.hypot(at.getX(i), at.getZ(i)),
      r = radius * (0.86 + 0.14 * Math.sin(angle * 3 + 1));
    at.setXYZ(i, Math.cos(angle) * r, at.getY(i) + 0.05, Math.sin(angle) * r);
    (radius > 0.75 ? rim : middle).toArray(tint, i * 3);
  }
  pancake.setAttribute('color', new T.BufferAttribute(tint, 3));
  pancake.computeVertexNormals();
  const material = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.6,
    side: T.DoubleSide,
  });
  const { uTime, uAmplitude, uShore, uShoreBounds, uPulseCount, uPulses, uPulseKinds } =
    water.uniforms;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uTime,
      uAmplitude,
      uShore,
      uShoreBounds,
      uPulseCount,
      uPulses,
      uPulseKinds,
    });
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime, uAmplitude;
        ${waterGLSL(track)}
        ${pulseGLSL}
        ${shoreGLSL}`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        // The same surface as the sea mesh, so the ice bends with it and never sinks in.
        vec2 sea = (instanceMatrix*vec4(transformed,1.)).xz;
        transformed.y += coastalHeight(heightAt(sea)*uAmplitude+pulseHeightAt(sea),shoreAt(sea),sea);`,
      );
  };
  material.customProgramCacheKey = () => `drift-ice:${track.id}`;
  const mesh = new T.InstancedMesh(pancake, material, spots.length);
  mesh.name = 'drift ice';
  mesh.frustumCulled = false;
  const place = new T.Object3D();
  spots.forEach(({ x, z, size }, i) => {
    place.position.set(x, 0, z);
    place.rotation.y = i * 2.4;
    place.scale.set(size, 1, size * (0.7 + 0.3 * Math.sin(i)));
    place.updateMatrix();
    mesh.setMatrixAt(i, place.matrix);
  });
  return mesh;
}

const BLOCK = { width: 24, height: 21, depth: 9, base: 12 };
/** How high the bottom of the falling block is, and how far it leans, after the crack. */
export function blockPose(age: number) {
  const { falls, lands } = CALVING,
    { base, height } = BLOCK;
  if (age < falls) return { y: base, lean: 0 };
  if (age < lands) {
    const share = (age - falls) / (lands - falls);
    return { y: base * (1 - share * share), lean: 0.42 * share * share };
  }
  // It plunges, bobs up and rolls, then drifts under.
  const t = age - lands,
    float = -height * 0.72,
    settle = float * (1 - Math.exp(-t * 1.5) * Math.cos(t * 1.7));
  return {
    y: settle - 14 * T.MathUtils.smoothstep(t, 5, 10),
    lean: 0.42 + 0.5 * (1 - Math.exp(-t * 0.9)) + 0.08 * Math.sin(t * 1.3),
  };
}

export function createGlacier(track: Track, water: T.ShaderMaterial) {
  const material = iceMaterial();
  const group = new T.Group();
  group.name = 'glacier';
  group.add(createDrift(track, water));
  const front = Math.max(
    ...track.land.find((land) => land.name === 'Glacier')!.outline.map((p) => p.z),
  );
  const { width, height, depth } = BLOCK;
  const rough = new T.BoxGeometry(width, height, depth, 6, 5, 2).toNonIndexed(),
    at = rough.getAttribute('position'),
    positions: number[] = [],
    depths: number[] = [];
  for (let i = 0; i < at.count; i++) {
    const [x, y, z] = [at.getX(i), at.getY(i) + height / 2, at.getZ(i)];
    // Offsets depend on the point alone, so shared corners stay together.
    const wild = (salt: number) => {
      const n = Math.sin(x * 12.9 + y * 7.8 + z * 37.7 + salt) * 43758.5;
      return n - Math.floor(n) - 0.5;
    };
    const taper = 1 - 0.16 * (y / height);
    positions.push(x * taper + wild(1) * 1.6, y + wild(2) * 1.8, z * taper + wild(3) * 1.7);
    depths.push(0.35 + 0.4 * (0.5 + wild(4)));
  }
  const block = new T.Mesh(paint(positions, depths, height, 0.5), material);
  block.name = 'falling ice';
  // The colors are painted for ice standing in water, and this piece starts high up.
  const tilt = new T.Group();
  tilt.add(block);
  group.add(tilt);

  // Chips and powder while it falls, then the splash.
  const PUFFS = 420,
    seeds = new Float32Array(PUFFS * 4);
  let seed = 23;
  for (let i = 0; i < seeds.length; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    seeds[i] = seed / 4294967296;
  }
  const quad = new T.PlaneGeometry(1, 1),
    cloud = new T.InstancedBufferGeometry();
  cloud.index = quad.index;
  cloud.setAttribute('position', quad.getAttribute('position'));
  cloud.setAttribute('uv', quad.getAttribute('uv'));
  cloud.setAttribute('aSeed', new T.InstancedBufferAttribute(seeds, 4));
  cloud.instanceCount = PUFFS;
  const uAge = { value: -1 };
  const splash = new T.Mesh(
    cloud,
    new T.ShaderMaterial({
      uniforms: { uAge },
      transparent: true,
      depthWrite: false,
      vertexShader: `
        attribute vec4 aSeed;
        uniform float uAge;
        varying vec2 vUv;
        varying float vFade, vSeed, vShare, vSolid;
        void main() {
          bool powder = aSeed.w < .34;
          // A few pieces stay solid. They are thrown further than the spray.
          bool chip = fract(aSeed.w*37.) < .22;
          float start = powder ? ${CALVING.falls.toFixed(2)}*aSeed.x*2.2 : ${CALVING.lands.toFixed(2)}+aSeed.x*.35;
          float age = uAge-start;
          float life = powder ? 2.2 : 1.7+1.5*aSeed.y;
          float side = (aSeed.z-.5)*2.;
          vec3 p, v;
          if(powder) {
            p = vec3(side*12.,${BLOCK.base}.+20.*aSeed.y,4.);
            v = vec3(side*2.,-1.-3.*aSeed.y,3.+3.*aSeed.y);
          } else {
            p = vec3(side*12.,0.,5.);
            v = vec3(side*(5.+9.*aSeed.y),(9.+17.*aSeed.y)*(1.-.45*abs(side)),4.+13.*fract(aSeed.y*7.));
          }
          if(chip) v *= 1.25;
          p += v*age; p.y -= .5*9.8*age*age*(powder && !chip ? .3 : 1.);
          float share = clamp(age/life,0.,1.);
          vec4 view = viewMatrix*modelMatrix*vec4(p,1.);
          float size = chip ? .25+.75*aSeed.y*aSeed.y : powder ? 3.+7.*share : 3.5+12.*share;
          float spin = aSeed.x*6.28+(chip ? uAge*(aSeed.y-.5)*9. : (aSeed.y-.5)*share*1.5);
          view.xy += mat2(cos(spin),sin(spin),-sin(spin),cos(spin))*position.xy*size;
          vUv = uv;
          vSeed = aSeed.x*61.;
          vShare = share;
          vSolid = chip ? 1. : 0.;
          vFade = step(0.,age)*step(age,life)*smoothstep(0.,.08,share)*(1.-smoothstep(chip ? .85 : .3,1.,share))
                  *smoothstep(-2.5,.5,p.y)*smoothstep(4.,18.,-view.z);
          gl_Position = projectionMatrix*view;
        }`,
      fragmentShader: `
        varying vec2 vUv;
        varying float vFade, vSeed, vShare, vSolid;
        ${noiseGLSL}
        void main() {
          vec2 p = vUv*2.-1.;
          if(vSolid>.5) {
            // Two flat facets of a broken piece.
            if(abs(p.x)*.8+abs(p.y+p.x*.3)>.8) discard;
            gl_FragColor = vec4(p.x+p.y*.5>0. ? vec3(.62,.84,.93) : vec3(.24,.5,.66),step(.02,vFade));
            return;
          }
          // Spray starts dense and tears into threads as it spreads.
          float body = noise(p*2.1+vSeed)*.55+noise(p*5.3+vSeed*1.7)*.3+noise(p*12.+vSeed)*.15;
          float cover = smoothstep(.12+.3*vShare,.75,(1.-length(p))*1.15+(body-.5)*1.1);
          float alpha = cover*vFade*.34;
          if(alpha<.004) discard;
          gl_FragColor = vec4(mix(vec3(.2,.4,.48),vec3(.6,.79,.85),body*1.25),alpha);
        }`,
    }),
  );
  splash.name = 'ice splash';
  splash.frustumCulled = false;
  splash.renderOrder = 2;
  group.add(splash);

  let heard = -1;
  const glacier = {
    group,
    /** Called once as the crack opens. */
    onCrack: (_distance: number) => {},
    update(t: number, player: Point) {
      const { slot, x, age } = calvingAt(t);
      // A new block works its way out of the wall before each fall.
      const out = T.MathUtils.smoothstep(age, -3, 0);
      tilt.visible = age > -3 && age < 13;
      const { y, lean } = blockPose(age),
        shake = age > 0 && age < CALVING.falls ? Math.sin(t * 70) * 0.12 * age : 0;
      tilt.position.set(
        x + shake,
        y,
        front - 8.5 + 6 * out + 7 * T.MathUtils.smoothstep(age, 1.2, 3.4),
      );
      tilt.rotation.x = lean;
      splash.position.set(x, 0, front);
      uAge.value = age;
      splash.visible = age > 0 && age < 6.5;
      if (age >= 0 && age < 0.4 && heard !== slot)
        glacier.onCrack(Math.hypot(player.x - x, player.z - front));
      if (age >= 0) heard = slot;
    },
  };
  return glacier;
}
