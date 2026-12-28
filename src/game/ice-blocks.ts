import * as T from 'three';
import { auroraUniforms } from './aurora';
import { iceGLSL, noGlint } from './ice-shader';
import { iceTop } from './ice';
import type { Landform } from './course-layout';
import { seededRandom } from './math';
import type { Steps } from './steps';
import type { Point, Track } from './tracks';

/**
 * Pressure ridges: plates that the pack has broken and pushed up on end. Each plate is a list of
 * planes, so the shader can follow a ray through it from face to face. What that ray loses on the
 * way is what makes thick ice turquoise. The idea comes from the ice in thebuilder/afterimage.
 */
const SHAPES = 6,
  MOST_PLANES = 16;

interface Plate {
  planes: T.Vector4[];
  /** Corners and the normal of each face. */
  faces: { normal: T.Vector3; corners: T.Vector3[] }[];
}

function plate(random: () => number, chunky: boolean): Plate {
  const planes: T.Vector4[] = [];
  const put = (x: number, y: number, z: number, w: number) => {
    const length = Math.hypot(x, y, z);
    planes.push(new T.Vector4(x / length, y / length, z / length, w));
  };
  const thick = chunky ? 0.32 + random() * 0.14 : 0.1 + random() * 0.09,
    skew = () => (random() - 0.5) * 0.14;
  put(skew(), skew(), 1, thick);
  put(skew(), skew(), -1, thick);
  const sides = 5 + Math.floor(random() * 2),
    start = random() * 6.28;
  for (let i = 0; i < sides; i++) {
    const angle = start + ((i + (random() - 0.5) * 0.6) / sides) * 6.283;
    put(Math.cos(angle), Math.sin(angle), (random() - 0.5) * 0.7, 0.55 + random() * 0.45);
  }
  // Knocked off corners.
  for (let i = 0; i < 5; i++) {
    const angle = random() * 6.283;
    put(
      Math.cos(angle),
      Math.sin(angle),
      (random() < 0.5 ? -1 : 1) * (0.7 + random() * 1.4),
      0.46 + random() * 0.22,
    );
  }
  return { planes, faces: solid(planes) };
}

/** The faces of the body behind all planes. */
function solid(planes: T.Vector4[]): Plate['faces'] {
  const normals = planes.map((p) => new T.Vector3(p.x, p.y, p.z)),
    corners: { at: T.Vector3; on: Set<number> }[] = [],
    matrix = new T.Matrix3();
  for (let i = 0; i < planes.length; i++)
    for (let j = i + 1; j < planes.length; j++)
      for (let k = j + 1; k < planes.length; k++) {
        const [a, b, c] = [normals[i], normals[j], normals[k]];
        matrix.set(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
        if (Math.abs(matrix.determinant()) < 1e-4) continue;
        const at = new T.Vector3(planes[i].w, planes[j].w, planes[k].w).applyMatrix3(
          matrix.invert(),
        );
        if (normals.some((n, x) => n.dot(at) > planes[x].w + 1e-4)) continue;
        let corner = corners.find((o) => o.at.distanceToSquared(at) < 1e-7);
        if (!corner) corners.push((corner = { at, on: new Set() }));
        for (const x of [i, j, k]) corner.on.add(x);
      }
  return normals.flatMap((normal, x) => {
    const face = corners.filter((c) => c.on.has(x)).map((c) => c.at);
    if (face.length < 3) return [];
    const middle = face.reduce((sum, p) => sum.add(p), new T.Vector3()).divideScalar(face.length),
      u = face[0].clone().sub(middle).normalize(),
      v = new T.Vector3().crossVectors(normal, u),
      turn = (p: T.Vector3) => {
        const d = p.clone().sub(middle);
        return Math.atan2(d.dot(v), d.dot(u));
      };
    return [{ normal, corners: face.sort((a, b) => turn(a) - turn(b)) }];
  });
}

export interface Block extends Point {
  y: number;
  size: number;
  shape: number;
  turn: T.Quaternion;
  seed: number;
  /** Where the snow it stands in begins. */
  foot: number;
}

/** How far a spot is from the edge of the ice around it. Negative outside. */
const inside = ({ outline, x: cx, z: cz }: Landform, x: number, z: number) =>
  Math.min(
    ...outline.map((p, i) => {
      const q = outline[(i + 1) % outline.length],
        side = (x: number, z: number) => (q.x - p.x) * (z - p.z) - (q.z - p.z) * (x - p.x);
      return (side(x, z) * Math.sign(side(cx, cz))) / Math.hypot(q.x - p.x, q.z - p.z);
    }),
  );

/** Where the plates stand. All of it is inside the collision outlines, so nothing sticks out. */
export function iceBlocks(track: Track): Block[] {
  const random = seededRandom(41),
    blocks: Block[] = [],
    turn = new T.Euler();
  const add = (x: number, z: number, top: number, size: number, sunk: number, along?: number) => {
    const chip = along === undefined;
    if (chip) turn.set(random() * 6.28, random() * 6.28, random() * 6.28);
    // Large plates stand on edge along the ridge and lean on each other.
    else
      turn.set(
        -0.35 + (random() - 0.5) * 1.3,
        along + (random() - 0.5) * 1.7,
        random() * 6.28,
        'YXZ',
      );
    blocks.push({
      x,
      z,
      y: top + size * sunk,
      size,
      shape: chip ? 3 + Math.floor(random() * 3) : Math.floor(random() * 3.6),
      turn: new T.Quaternion().setFromEuler(turn),
      seed: random(),
      foot: top,
    });
  };
  for (const land of track.land) {
    const tall = land.height > 6;
    if (tall) {
      // Fallen pieces lie at the foot of the high ice.
      land.outline.forEach((p, i) => {
        const q = land.outline[(i + 1) % land.outline.length],
          length = Math.hypot(q.x - p.x, q.z - p.z);
        for (let d = 3; d < length; d += 5 + random() * 13) {
          const x = p.x + ((q.x - p.x) * d) / length,
            z = p.z + ((q.z - p.z) * d) / length,
            size = 1 + random() ** 2 * 2.4,
            pull = (size * 0.9) / Math.max(1, Math.hypot(land.x - x, land.z - z));
          add(
            x + (land.x - x) * pull,
            z + (land.z - z) * pull,
            0,
            size,
            0.1 + random() * 0.3,
            Math.atan2(q.x - p.x, q.z - p.z) + Math.PI / 2,
          );
        }
      });
      continue;
    }
    // Crumbs on the ledge along the water.
    land.outline.forEach((p, i) => {
      const q = land.outline[(i + 1) % land.outline.length],
        length = Math.hypot(q.x - p.x, q.z - p.z);
      for (let d = random() * 3; d < length; d += 0.6 + random() ** 2 * 7) {
        const x = p.x + ((q.x - p.x) * d) / length,
          z = p.z + ((q.z - p.z) * d) / length,
          chip = 0.14 + random() ** 3 * 0.6,
          pull = (chip + 0.3 + random()) / Math.max(1, Math.hypot(land.x - x, land.z - z));
        add(x + (land.x - x) * pull, z + (land.z - z) * pull, 0.25, chip, 0.3);
      }
    });
    const xs = land.outline.map((p) => p.x),
      zs = land.outline.map((p) => p.z),
      box = {
        x: (Math.min(...xs) + Math.max(...xs)) / 2,
        z: (Math.min(...zs) + Math.max(...zs)) / 2,
        w: Math.max(...xs) - Math.min(...xs),
        l: Math.max(...zs) - Math.min(...zs),
      },
      upright = box.l > box.w,
      long = upright ? box.l : box.w,
      wide = upright ? box.w : box.l,
      // One ridge down the middle of a narrow floe, or one along each side of a wide one.
      lanes = wide < 22 ? [0] : [wide / 2 - 8, 8 - wide / 2];
    for (const lane of lanes) {
      const phase = random() * 6.28,
        sway = wide < 22 ? 1.6 : 2.4;
      for (let at = -long / 2 + 8; at < long / 2 - 8; at += 0.8) {
        // Piles with gaps between them, so a rider can look across to the next leg.
        const pile = Math.sin(at * 0.115 + phase) + 0.45 * Math.sin(at * 0.31 + phase * 2),
          high = T.MathUtils.smoothstep(pile, -0.25, 0.95);
        const off = lane + sway * Math.sin(at * 0.07 + phase * 1.7),
          x = box.x + (upright ? off : at) + (random() - 0.5) * 2.4,
          z = box.z + (upright ? at : off) + (random() - 0.5) * 2.4,
          size = (0.55 + random() * 0.8) * (0.6 + 1.9 * high);
        const clear = (x: number, z: number, size: number) =>
          inside(land, x, z) > size + 0.6 &&
          track.sluices!.every((s) => Math.hypot(s.x - x, s.z - z) > s.width * 0.9 + size);
        if (high > 0.02 && random() < 0.55 + 0.4 * high && clear(x, z, size))
          add(
            x,
            z,
            iceTop(land, x, z) - 0.3,
            size,
            0.12 + random() * 0.34,
            upright ? Math.PI / 2 : 0,
          );
        for (let n = 0; n < 2; n++) {
          const chip = 0.12 + random() ** 2 * 0.42,
            cx = x + (random() + random() - 1) * 5,
            cz = z + (random() + random() - 1) * 5;
          if (random() < 0.25 + 0.75 * high && clear(cx, cz, chip))
            add(cx, cz, iceTop(land, cx, cz) - 0.1, chip, 0.25);
        }
      }
    }
  }
  // Rubble along the top of each bridge.
  for (const { x, z, tx, tz, width, thickness, height } of track.sluices ?? [])
    for (let i = 0; i < 34; i++) {
      const across = (random() - 0.5) * width,
        along = (random() - 0.5) * (thickness - 4);
      add(
        x + tx * along - tz * across,
        z + tz * along + tx * across,
        height + 0.4,
        0.16 + random() ** 2 * 0.6,
        0.2,
      );
    }
  return blocks;
}

/** One texel per plane, one row per shape. */
function planeTexture(plates: Plate[]) {
  const data = new Float32Array(MOST_PLANES * SHAPES * 4).fill(0);
  plates.forEach(({ planes }, row) => {
    for (let i = 0; i < MOST_PLANES; i++)
      (planes[i] ?? new T.Vector4(0, 0, 1, 99)).toArray(data, (row * MOST_PLANES + i) * 4);
  });
  const texture = new T.DataTexture(data, MOST_PLANES, SHAPES, T.RGBAFormat, T.FloatType);
  texture.needsUpdate = true;
  return texture;
}

function blockMaterial(planes: T.DataTexture) {
  const material = new T.MeshStandardMaterial({ name: 'ice blocks', roughness: 0.2 });
  const varyings = `
    varying vec3 vLocal;
    flat varying vec3 vFace, vEye;
    flat varying vec4 vTurn;
    flat varying vec3 vKind;
    varying float vHeight;
    vec3 turned(vec4 q, vec3 v) { return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v); }`;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, auroraUniforms, { uPlanes: { value: planes } });
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec4 aLocal, aTurn, aKind;
        ${varyings}`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vLocal=aLocal.xyz; vTurn=aTurn;
        // Shape, size and seed.
        vKind=vec3(aLocal.w,aKind.w,fract(aKind.w*91.7+aKind.x*.37+aKind.z*.61));
        vHeight=aKind.y;
        vec4 back=vec4(-aTurn.xyz,aTurn.w);
        vFace=turned(back,normal);
        // The camera as the plate sees it. All corners of a plate agree on it.
        vEye=turned(back,cameraPosition-(position-turned(aTurn,aLocal.xyz)*aKind.w))/aKind.w;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform highp sampler2D uPlanes;
        ${varyings}
        ${iceGLSL}
        // What a meter of this ice takes out of the light.
        const vec3 SOAK=vec3(.62,.115,.085);
        vec4 planeAt(int i) { return texelFetch(uPlanes,ivec2(i,int(vKind.x+.5)),0); }
        // How far a ray gets before it leaves, and through which face.
        float leave(vec3 p, vec3 d, out vec3 n) {
          float t=1e3; n=vec3(0.,0.,1.);
          for(int i=0;i<${MOST_PLANES};i++) {
            vec4 plane=planeAt(i);
            if(plane.w>50.) break;
            float s=dot(plane.xyz,d);
            if(s<1e-4) continue;
            float h=max(plane.w-dot(plane.xyz,p),0.)/s;
            if(h<t) { t=h; n=plane.xyz; }
          }
          return t;
        }
        // A broken face is never flat: it has shallow scoops.
        vec3 scooped(vec3 p, vec3 n, float amount) {
          vec4 dent=iceNoise(p*vKind.y*1.1+vKind.z*40.);
          return normalize(n+dent.yzw*.16*amount);
        }
        // The night around the ice: curtains above, a faint sky, pale floe below.
        vec3 night(vec3 local) {
          vec3 ray=turned(vTurn,local);
          return auroraLight(ray)*1.5+mix(vec3(.05,.15,.18),vec3(.012,.05,.075),smoothstep(-.35,.25,ray.y));
        }
        vec3 through(vec3 from, vec3 ray, vec3 face, vec3 glow, float detail) {
          vec3 d=refract(ray,face,1./1.31),p=from,got=vec3(0.),left=vec3(1.);
          float thick=.75+.7*fract(vKind.z*7.31),way=0.;
          vec3 split=normalize(fract(vec3(12.9,78.2,37.7)*(vKind.z+.13)*3.7)-.5);
          for(int j=0;j<3;j++) {
            vec3 n; float t=leave(p,d,n),far=t*vKind.y;
            vec3 middle=p+d*t*.5;
            // Clouds of tiny bubbles hold some of the light that comes in from above.
            float cloud=iceNoise(middle*vKind.y*.8+vKind.z*23.).x;
            float haze=.05+.75*smoothstep(.45,.8,cloud);
            float above=smoothstep(-.7,.8,turned(vTurn,middle).y);
            got+=left*exp(-SOAK*thick*(way+far*.5))*(1.-exp(-haze*far*.6))*(vec3(.055,.2,.24)*(.35+.65*above)+glow*1.1);
            if(j==0&&detail>0.) {
              // One old break runs through the plate. It opened in tongues, with bubbles along it.
              float slope=dot(split,d),at=((fract(vKind.z*5.7)-.5)*.5-dot(split,p))/(abs(slope)<1e-3?1e-3:slope);
              if(at>0.&&at<t) {
                vec3 spot=(p+d*at)*vKind.y+vKind.z*17.;
                float open=iceNoise(spot*.9).x+(iceNoise(spot*2.7).x-.5)*.4-.5;
                float film=smoothstep(0.,.03,open)*(.12+.7*exp(-max(open,0.)*22.))*(.4+.6*(1.-abs(slope)));
                vec3 cell=spot*5.,pick=floor(cell);
                float bubble=iceHash(pick);
                film=max(film,step(.86,bubble)*(1.-smoothstep(.12,.34*bubble,length(fract(cell)-.5))));
                got+=left*film*detail*exp(-SOAK*thick*(way+at*vKind.y))*(vec3(.2,.36,.4)+glow);
                left*=1.-film*detail*.5;
              }
            }
            way+=far; left*=exp(-haze*far*.5);
            p+=d*t;
            n=scooped(p,n,.8*detail);
            if(dot(n,d)<.05) n=normalize(n+d*.3);
            vec3 away=refract(d,-n,1.31);
            if(dot(away,away)>0.) {
              float pass=1.-(.02+.98*pow(max(1.-dot(away,n),0.),5.));
              got+=left*pass*night(away)*exp(-SOAK*thick*way);
              left*=1.-pass;
              if(left.y<.05) break;
            }
            d=reflect(d,n);
          }
          return got+left*exp(-SOAK*thick*way)*vec3(.03,.16,.2);
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `
        float iceFar=length(vViewPosition),detail=1.-smoothstep(28.,60.,iceFar);
        vec3 ray=normalize(vLocal-vEye);
        vec3 face=scooped(vLocal,vFace,.6+.4*detail);
        if(dot(face,ray)>-.02) face=normalize(face-ray*(dot(face,ray)+.03));
        vec3 worldFace=turned(vTurn,face);
        vec3 glow=auroraGlow(vec3(0.,1.,0.));
        // Rims are crushed white, and frost feathers in from them.
        float brink=9.;
        for(int i=0;i<${MOST_PLANES};i++) {
          vec4 plane=planeAt(i);
          if(plane.w>50.) break;
          float c=dot(plane.xyz,vFace);
          if(c<.9999) brink=min(brink,(plane.w-dot(plane.xyz,vLocal))/sqrt(1.-c*c));
        }
        brink*=vKind.y;
        vec3 skin=vLocal*vKind.y+vKind.z*31.;
        float crumb=iceNoise(skin*4.1).x,patchy=iceNoise(skin*.8).x;
        float pixel=length(fwidth(vLocal))*vKind.y;
        float rim=(1.-smoothstep(0.,.02+.16*max(crumb-.3,0.)+pixel,brink))*(.4+.6*crumb);
        float rime=.55*smoothstep(.5,.85,patchy+(crumb-.5)*.5+.22*(1.-smoothstep(0.,.5,brink)));
        // Snow lies on whatever looks up, and has drifted against the foot.
        float up=turned(vTurn,vFace).y;
        float snow=smoothstep(.55,.72,up+(patchy-.5)*.8+(crumb-.5)*.35);
        if(vKind.y>.6) snow=max(snow,1.-smoothstep(0.,.18,vHeight-.1-.7*max(patchy-.3,0.)-.12*crumb));
        float white=clamp(max(max(rim*.8,rime),snow),0.,1.);
        vec3 inner=through(vLocal,ray,face,glow,detail);
        diffuseColor.rgb=mix(vec3(.3,.5,.6),vec3(.62,.74,.82),snow)*white;`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(.14,.95,white);')
      .replace(
        '#include <normal_fragment_maps>',
        'normal=normalize((viewMatrix*vec4(worldFace,0.)).xyz);',
      )
      .replace('#include <lights_fragment_end>', noGlint)
      .replace(
        '#include <emissivemap_fragment>',
        `
        float bend=.02+.98*pow(1.-max(-dot(ray,face),0.),5.);
        totalEmissiveRadiance+=(1.-white*.85)*(inner*(1.-bend)+night(reflect(ray,face))*bend);
        totalEmissiveRadiance+=white*auroraGlow(worldFace)*.34;`,
      );
  };
  material.customProgramCacheKey = () => 'ice-blocks';
  return material;
}

/** Meshes of nearby plates, small enough to leave out when they are behind the camera. */
/** One mesh per area, with a pause between them so the menu keeps moving. */
export function* iceBlockSteps(track: Track): Steps<T.Group> {
  const random = seededRandom(5),
    plates = Array.from({ length: SHAPES }, (_, i) => plate(random, i >= 3)),
    material = blockMaterial(planeTexture(plates)),
    group = new T.Group();
  group.name = 'ice blocks';
  const areas = new Map<string, Block[]>();
  for (const block of iceBlocks(track)) {
    const key = `${Math.round(block.x / 110)},${Math.round(block.z / 110)}`;
    const area = areas.get(key);
    if (area) area.push(block);
    else areas.set(key, [block]);
  }
  for (const blocks of areas.values()) {
    yield;
    const data = {
        position: [] as number[],
        normal: [] as number[],
        aLocal: [] as number[],
        aTurn: [] as number[],
        aKind: [] as number[],
      },
      index: number[] = [],
      p = new T.Vector3();
    for (const { x, y, z, size, shape, turn, foot } of blocks)
      for (const { normal, corners } of plates[shape].faces) {
        const first = data.position.length / 3,
          n = normal.clone().applyQuaternion(turn);
        for (const corner of corners) {
          p.copy(corner).applyQuaternion(turn).multiplyScalar(size);
          data.position.push(x + p.x, y + p.y, z + p.z);
          data.normal.push(n.x, n.y, n.z);
          data.aLocal.push(corner.x, corner.y, corner.z, shape);
          data.aTurn.push(turn.x, turn.y, turn.z, turn.w);
          // The height above the snow it stands in, between two numbers for the seed.
          data.aKind.push(x, y + p.y - foot, z, size);
        }
        for (let i = 1; i + 1 < corners.length; i++) index.push(first, first + i, first + i + 1);
      }
    const geometry = new T.BufferGeometry();
    for (const [name, values] of Object.entries(data))
      geometry.setAttribute(
        name,
        new T.Float32BufferAttribute(values, name.startsWith('a') ? 4 : 3),
      );
    geometry.setIndex(index);
    const mesh = new T.Mesh(geometry, material);
    mesh.name = 'ice blocks';
    group.add(mesh);
  }
  return group;
}
