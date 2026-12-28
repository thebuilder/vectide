import * as T from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { auroraUniforms } from './aurora';
import { CALVING, calvingAt } from './calving';
import { iceGLSL, noGlint } from './ice-shader';
import type { Landform, Sluice } from './course-layout';
import { noiseGLSL } from './dam';
import { DriftIce, type Pancake } from './drift-ice';
import { clamp, seededRandom, swell } from './math';
import type { Racer } from './physics';
import { shoreDistance, shoreGLSL } from './shore';
import { SLUICE_DRAFT } from './sluice';
import type { Point, Track } from './tracks';
import { waterGLSL, type WaterProfile } from './water';
import { pulseGLSL } from './water-pulses';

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
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vIce, vIceUp, vIceData; varying float vIceSea;
        ${iceGLSL}`,
      )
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
          iceBody+=vec3(.16,.26,.29)*close*smoothstep(.76,.9,iceNoise(vIce*17.).x+.12*(band-.5))*iceSide;
        }
        // Clear blue bands of refrozen water between the layers.
        iceBody=mix(iceBody,vec3(.01,.24,.42),.6*iceSide*smoothstep(.66,.78,band));
        // Low ice is young and clear. Thick clear ice swallows red first, which leaves turquoise.
        float young=(1.-smoothstep(1.5,7.,vIceSea))*(1.-.6*iceClouds(vIce));
        iceBody=mix(iceBody,vec3(.012,.19,.25)*(.35+1.1*broad.x+.6*(melt.x-.5))+vec3(.02,.11,.13)*band*iceSide,.85*young);
        // Gas froze on its way up, in stacks of flat bubbles at two depths.
        if(iceNear>0.) {
          vec3 into=refract(-iceEye,normalize(vIceUp),1./1.31);
          float gas=.7*iceGas(vIce+into*.35)+.45*iceGas(vIce*.7+into*.9+40.);
          iceBody+=vec3(.12,.3,.33)*gas*young*iceNear*(1.-.6*depth);
        }
        iceBody*=1.+close*grain*(.55+.45*iceSide);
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
        // On the flat floes the wind has drawn it out into long drifts with bare ice between.
        vec2 along=vec2(vIce.x*.42+vIce.z*.91,vIce.x*.91-vIce.z*.42);
        float bank=iceNoise(vec3(along.x*.055,3.,along.y*.2)).x*.62+iceNoise(vec3(along.x*.2,7.,along.y*.75)).x*.3+fine.x*.1;
        float low=1.-smoothstep(4.,7.,vIceSea);
        float edge=.012+fwidth(bank);
        float swept=smoothstep(-edge,edge,bank-.5)*smoothstep(.75,.95,vIceUp.y)*vIceData.z;
        snow=mix(snow,swept,low);
        snowColor=mix(snowColor,vec3(.74,.85,.92)*(.72+.5*drift),low*swept);
        // Bare, wind-polished ice shows through on the flat tops.
        float polished=smoothstep(.56,.72,broad.x+.25*(drift-.5))*smoothstep(.8,.97,vIceUp.y)*(1.-low);
        snow*=1.-.25*polished;
        // Swell keeps the lowest part wet and clear.
        float wetLine=1.-smoothstep(.15,1.15+.5*melt.x,vIceSea);
        snow*=1.-wetLine;
        iceBody=mix(iceBody,vec3(.015,.27,.33),.6*wetLine);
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
      .replace('#include <lights_fragment_end>', noGlint)
      .replace(
        '#include <emissivemap_fragment>',
        `
        vec3 iceNormal=inverseTransformDirection(normal,viewMatrix);
        float iceRim=pow(1.-clamp(dot(iceNormal,iceEye),0.,1.),3.);
        // Light that entered elsewhere leaves through clefts and thin edges, always blue.
        totalEmissiveRadiance+=(1.-snow)*(vec3(.0,.055,.1)*depth+vec3(.0,.05,.056)*wetLine+vec3(.0,.03,.034)*young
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
export function paint(positions: number[], depths: number[], height: number, snow = 1) {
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

/** How high the surface is away from the edge. Pressure has pushed it up into low humps. */
export function iceTop({ height, outline, x: cx, z: cz }: Landform, x: number, z: number) {
  const rough = 0.42 * swell(x, z, 30, 1) + 0.34 * swell(x, z, 12, 2);
  // The glacier front steps down toward both ends.
  if (height > 20) {
    const half = Math.max(...outline.map((p) => p.x)) - cx,
      end = half - Math.abs(x - cx);
    return height * (0.42 + 0.4 * T.MathUtils.smoothstep(end, -4, 58) + rough);
  }
  // A berg has rolled at some point: a peak on one side, and a long slope down to the other.
  if (height > 6) {
    const long = Math.max(...outline.map((p) => p.z)) - cz,
      side = Math.sin(cx) > 0 ? 1 : -1,
      along = (side * (z - cz)) / long;
    const peak = Math.exp(-(((along - 0.42) / 0.3) ** 2)),
      shoulder = Math.exp(-(((along + 0.35) / 0.24) ** 2));
    return height * (0.3 + 1.15 * peak + 0.4 * shoulder + rough * 0.85);
  }
  return height - 0.35 + 1.15 * swell(x, z, 11, 3) + 0.4 * swell(x, z, 4.5, 4);
}

/**
 * The waterline always stays on the collision outline, and everything above it leans inward. Low
 * floes have a broken edge: every few meters another piece, sunk, lifted or pushed back. Tall ice
 * breaks into columns, with bays between the parts that still stand out.
 */
export function iceGeometry(land: Landform, seed: number): T.BufferGeometry {
  const { outline, height } = land,
    tall = height > 6,
    step = tall ? 5 : 2.1;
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
      split = i % 2 ? noise(i, 2) : 0.15 * noise(i, 2);
    const at = (inset: number, y: number, depth = 0) => {
      const d = Math.min(inset, reach * 0.62);
      return { x: x + nx * d, y, z: z + nz * d, depth };
    };
    // Rings toward the middle follow the humps of the surface.
    const inner = (share: number) => {
      const [px, pz] = [x + (land.x - x) * share, z + (land.z - z) * share];
      return { x: px, y: iceTop(land, px, pz), z: pz, depth: 0 };
    };
    if (tall) {
      // Neighboring columns lean together in towers, with a gap down to the wall between them.
      const tower = Math.floor(i / 5 + 0.6 * Math.sin(i * 0.21)),
        crown = (iceTop(land, x, z) / height) * (0.74 + 0.42 * noise(tower, 3)),
        bay = Math.min(reach * 0.28, 12) * Math.max(0, swell(x, z, 24, 6) * 1.5 - 0.5);
      return [
        at(0.4, -2.5),
        at(0, 0.1),
        at(0.7 + 0.8 * jag + 0.35 * bay, 1.2 + 0.05 * bay, 0.2),
        at(0.4 + 3.4 * split + 0.8 * bay, height * (0.28 + 0.1 * jag), split),
        at(1.2 + 4.6 * split + bay, height * (0.58 + 0.12 * jag) * (0.4 + 0.6 * crown), split),
        at(
          2.2 + 4.8 * split + 2 * jag + 1.2 * bay,
          height * (0.9 + 0.16 * jag) * crown,
          split * 0.6,
        ),
        inner(0.2 + 0.04 * jag),
        inner(0.42),
        inner(0.7),
      ];
    }
    // Two to five columns make one piece of the edge.
    const piece = Math.floor(i / 3.4 + 0.9 * Math.sin(i * 0.33 + seed)),
      lift = noise(piece, 3),
      back = 2.6 * noise(piece, 4) ** 1.6,
      lean = (noise(piece, 5) - 0.5) * 0.5 * Math.sin(i * 1.7),
      top = height * (0.42 + 0.78 * lift) + lean + 0.16 * jag;
    return [
      at(0.3, -2.5),
      at(0, 0.1),
      // What broke off left a ledge just above the water.
      at(0.2 + 0.55 * back, 0.3 + 0.3 * jag, 0.1),
      at(0.12 + back + 0.35 * split, 0.45 + 0.3 * jag, 0.6 * split),
      at(back + 0.5 * split, top * 0.72, 0.45 * split),
      at(back + 0.25 + 0.4 * jag, top),
      at(back + 1.3 + 0.9 * jag, top * 0.55 + iceTop(land, x, z) * 0.45),
      inner(0.5),
      inner(0.76),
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
  const top = { x: land.x, y: iceTop(land, land.x, land.z), z: land.z, depth: 0 };
  // Outlines run either way round, so the winding follows the first one.
  const [p, q] = edge,
    flip = (q.x - p.x) * p.nz - (q.z - p.z) * p.nx < 0;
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
  const long = width + 7,
    tall = height + SLUICE_DRAFT,
    box = new T.BoxGeometry(long, tall, thickness - 1, 18, 5, 12).toNonIndexed();
  box.translate(0, tall / 2 - SLUICE_DRAFT, 0);
  const at = box.getAttribute('position'),
    positions: number[] = [],
    depths: number[] = [];
  for (let i = 0; i < at.count; i++) {
    const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)],
      up = (y + SLUICE_DRAFT) / tall,
      // The ends run into the floes on both sides, where they get narrower and lower.
      end = T.MathUtils.smoothstep(Math.abs(x), width * 0.47, long / 2),
      bite = swell(x + 40, y * 2 + z * 0.4, 2.6, 7) * (0.35 + up),
      hump = swell(x + 9, z + 9, 4.2, 8);
    positions.push(
      x * (1 - 0.06 * up * up),
      // Never lower than the way through is closed, apart from the ends.
      y + up ** 3 * (1.3 * hump * (1 - end) - 0.9 * end),
      z * (1 - 0.34 * end) - Math.sign(z) * Math.min(Math.abs(z), 0.95 * bite),
    );
    depths.push(clamp(bite * 0.7 - 0.1, 0, 0.6));
  }
  bridge.add(new T.Mesh(paint(positions, depths, height), material));
  bridge.add(diveGlow(width, (thickness - 1) / 2 + 0.06, 0x7fe6d0));
  return bridge;
}

/**
 * The way under is for riders to find, so nothing points at it. The water below only glows a
 * little where light comes through from the other side.
 */
function diveGlow(width: number, out: number, color: T.ColorRepresentation) {
  const glow = new T.Group(),
    strip = new T.PlaneGeometry(width * 0.86, 1.5, 12, 4),
    at = strip.getAttribute('position'),
    tint = new T.Color(color),
    colors: number[] = [];
  for (let i = 0; i < at.count; i++) {
    const side = 1 - Math.abs(at.getX(i)) / (width * 0.43),
      low = 0.5 - at.getY(i) / 1.5,
      light = 0.34 * T.MathUtils.smoothstep(side, 0, 0.6) * low * low;
    colors.push(tint.r * light, tint.g * light, tint.b * light);
  }
  strip.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  const material = new T.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
  });
  for (const face of [-1, 1]) {
    const light = new T.Mesh(strip, material);
    light.position.set(0, 0.45, face * out);
    glow.add(light);
  }
  return glow;
}

/** Thin pancakes of ice that ride on the swell. `drift-ice.ts` moves them. */
function createDrift(track: Track, water: T.ShaderMaterial) {
  const drift = new DriftIce(track);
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
  const mesh = new T.InstancedMesh(pancake, material, drift.pieces.length);
  mesh.name = 'drift ice';
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const place = new T.Object3D();
  // The lean goes outside the turn, so a piece tips away from the blow and not along its own axis.
  place.rotation.order = 'XZY';
  const put = (piece: Pancake, i: number, still: boolean) => {
    const { x, z, size, yaw, leanX, leanZ } = piece;
    place.position.set(x, 0, z);
    place.rotation.set(still ? 0 : -leanZ, yaw, still ? 0 : leanX);
    place.scale.set(size, 1, size * (0.7 + 0.3 * Math.sin(i)));
    place.updateMatrix();
    mesh.setMatrixAt(i, place.matrix);
  };
  drift.pieces.forEach((piece, i) => put(piece, i, true));
  return {
    mesh,
    drift,
    update(t: number, surface: WaterProfile, racers: readonly Racer[], reducedMotion: boolean) {
      const before = drift.pieces.map((p) => p.awake);
      drift.update(t, surface, racers);
      drift.pieces.forEach((piece, i) => {
        if (!before[i] && !piece.awake) return;
        put(piece, i, reducedMotion);
        mesh.instanceMatrix.needsUpdate = true;
      });
    },
  };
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
  const loose = createDrift(track, water);
  group.add(loose.mesh);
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
    random = seededRandom(23),
    seeds = Float32Array.from({ length: PUFFS * 4 }, random);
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
    /** Loose ice hit in the last update. */
    get hits() {
      return loose.drift.hits;
    },
    update(
      t: number,
      player: Point,
      surface: WaterProfile,
      racers: readonly Racer[],
      reducedMotion: boolean,
    ) {
      loose.update(t, surface, racers, reducedMotion);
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
