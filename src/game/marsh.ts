import * as T from 'three';
import type { Landform } from './course-layout';
import { scan } from './intro';
import { seededRandom, swell } from './math';
import { shoreDistance } from './shore';
import type { Track } from './tracks';

/**
 * How high the grass stands above the tide. It depends on the place alone, so neighboring pieces of
 * land make one marsh.
 */
export function marshTop(land: Landform, x: number, z: number) {
  const rise = 1.1 + 1.7 * swell(x, z, 42, 1) + 0.6 * swell(x, z, 13, 2);
  return land.height < 2 ? rise * 0.62 : rise;
}

/** Distance from the middle of the land to its nearest side. */
export const reachOf = (land: Landform) =>
  Math.min(
    ...land.outline.map((p, i) => {
      const q = land.outline[(i + 1) % land.outline.length];
      return (
        Math.abs((q.x - p.x) * (land.z - p.z) - (q.z - p.z) * (land.x - p.x)) /
        Math.max(0.01, Math.hypot(q.x - p.x, q.z - p.z))
      );
    }),
  );

/** Whether a point lies on the land, at least this far from its edge. Outlines are convex and clockwise. */
export const onLand = (land: Landform, x: number, z: number, margin = 0) =>
  land.outline.every((p, i) => {
    const q = land.outline[(i + 1) % land.outline.length],
      [dx, dz] = [q.x - p.x, q.z - p.z];
    return dx * (z - p.z) - dz * (x - p.x) >= margin * Math.hypot(dx, dz);
  });

/** Points along the outline, each with the direction that leads inland. */
export function shoreline(land: Landform, step: number) {
  return land.outline.flatMap((p, i) => {
    const q = land.outline[(i + 1) % land.outline.length],
      length = Math.hypot(q.x - p.x, q.z - p.z),
      count = Math.max(1, Math.round(length / step)),
      nx = -(q.z - p.z) / Math.max(0.01, length),
      nz = (q.x - p.x) / Math.max(0.01, length),
      side = Math.sign((land.x - p.x) * nx + (land.z - p.z) * nz) || 1;
    return Array.from({ length: count }, (_, j) => ({
      x: p.x + ((q.x - p.x) * j) / count,
      z: p.z + ((q.z - p.z) * j) / count,
      nx: nx * side,
      nz: nz * side,
    }));
  });
}

/** From the wet foot of the bank to the middle: mud, turf, then meadow in patches. */
const PALETTE = {
  mud: ['#141d2b', '#232c3c', '#3a3a48'],
  sand: ['#3c3340', '#9a6a4e', '#d79a5e'],
  turf: ['#c98a3a', '#b5702f'],
  meadow: ['#1e6a58', '#23795a', '#2f8a5c', '#8f7f36', '#6b3f63'],
};
const palette = Object.fromEntries(
  Object.entries(PALETTE).map(([name, colors]) => [name, colors.map((c) => new T.Color(c))]),
) as Record<keyof typeof PALETTE, T.Color[]>;

/** How far it is from a point on the shore straight across the land to the other side. */
function across(land: Landform, x: number, z: number, nx: number, nz: number) {
  let far = Infinity;
  land.outline.forEach((p, i) => {
    const q = land.outline[(i + 1) % land.outline.length],
      [dx, dz] = [q.x - p.x, q.z - p.z],
      // Positive where the line runs out of the land through this side.
      out = nx * dz - nz * dx,
      away = (p.x - x) * dz - (p.z - z) * dx;
    if (out > 1e-6) far = Math.min(far, Math.max(0, away / out));
  });
  return Number.isFinite(far) ? far : 0;
}

/** Rings of points, from under the waterline up over the bank and in to the middle. */
function marshRings(land: Landform, index: number) {
  return shoreline(land, 6).map(({ x, z, nx, nz }, i) => {
    // Narrow ends get a narrow bank. A fixed width would reach past the opposite shore.
    const squeeze = Math.min(1, (across(land, x, z, nx, nz) * 0.45) / WIDEST);
    const jag = swell(x, z, 7, 4),
      step = i % 2 ? 1.1 : 0;
    // Where two pieces overlap, one of them lies a little lower.
    const top = (px: number, pz: number) => marshTop(land, px, pz) - 0.06 * index;
    const at = (inland: number, share: number) => {
      const d = inland * squeeze,
        px = x + nx * d,
        pz = z + nz * d;
      // A pointed end runs out low over the water.
      return new T.Vector3(px, top(px, pz) * share * (0.25 + 0.75 * squeeze), pz);
    };
    const inner = (share: number) => {
      const px = x + (land.x - x) * share,
        pz = z + (land.z - z) * share;
      return new T.Vector3(px, top(px, pz), pz);
    };
    return [
      at(0, 0).setY(-2),
      at(0, 0).setY(0.06),
      at(0.9 + 1.3 * jag, 0.34),
      at(1.7 + 1.5 * jag + step, 0.78),
      at(4.4 + 2.2 * jag + step, 0.92),
      at(10 + 5 * jag, 1),
      inner(0.34),
      inner(0.55),
      inner(0.78),
    ];
  });
}
/** The furthest a ring lies from the shore. */
const WIDEST = 15;
/** Which ring is the edge of the bank. */
const LIP = 3;

/** The waterline lies on the collision outline, and a low bank stands behind it. */
export function marshGeometry(land: Landform, index: number): T.BufferGeometry {
  const rings = marshRings(land, index),
    sandy = /Sand|Lighthouse/.test(land.name),
    positions: number[] = [],
    colors: number[] = [];
  const triangle = (a: T.Vector3, b: T.Vector3, c: T.Vector3, ring: number, odd: number) => {
    const x = (a.x + b.x + c.x) / 3,
      z = (a.z + b.z + c.z) / 3,
      bank = sandy ? palette.sand : palette.mud;
    const color =
      ring < LIP
        ? bank[Math.min(2, ring)]
        : sandy && swell(x, z, 19, 6) > 0.4
          ? palette.sand[2 - (odd % 2)]
          : ring === LIP
            ? palette.turf[odd % 2]
            : palette.meadow[Math.min(4, Math.floor(swell(x, z, 24, 7) * 5.6))];
    const shade = 0.9 + 0.2 * swell(x, z, 6, 9);
    for (const p of [a, b, c]) {
      positions.push(p.x, p.y, p.z);
      colors.push(color.r * shade, color.g * shade, color.b * shade);
    }
  };
  const middle = new T.Vector3(land.x, marshTop(land, land.x, land.z) - 0.06 * index, land.z);
  rings.forEach((column, i) => {
    const next = rings[(i + 1) % rings.length];
    for (let ring = 0; ring < column.length - 1; ring++) {
      triangle(column[ring], column[ring + 1], next[ring], ring, i);
      triangle(next[ring], column[ring + 1], next[ring + 1], ring, i + 1);
    }
    triangle(column[column.length - 1], middle, next[next.length - 1], column.length, i);
  });
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** The height of the finished surface at any point of a piece of land, or nothing beside it. */
export function marshGround(land: Landform, index: number) {
  const at = marshGeometry(land, index).getAttribute('position'),
    cells = new Map<string, number[]>(),
    CELL = 8;
  for (let i = 0; i < at.count; i += 3) {
    const xs = [0, 1, 2].map((k) => Math.floor(at.getX(i + k) / CELL)),
      zs = [0, 1, 2].map((k) => Math.floor(at.getZ(i + k) / CELL));
    for (let x = Math.min(...xs); x <= Math.max(...xs); x++)
      for (let z = Math.min(...zs); z <= Math.max(...zs); z++) {
        const cell = cells.get(`${x},${z}`);
        if (cell) cell.push(i);
        else cells.set(`${x},${z}`, [i]);
      }
  }
  return (x: number, z: number) => {
    let height: number | undefined;
    for (const i of cells.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) ?? []) {
      const [ax, az, bx, bz, cx, cz] = [0, 1, 2].flatMap((k) => [at.getX(i + k), at.getZ(i + k)]),
        area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
      if (Math.abs(area) < 1e-6) continue;
      const v = ((x - ax) * (cz - az) - (cx - ax) * (z - az)) / area,
        w = ((bx - ax) * (z - az) - (x - ax) * (bz - az)) / area;
      if (v < 0 || w < 0 || v + w > 1) continue;
      const y = at.getY(i) * (1 - v - w) + at.getY(i + 1) * v + at.getY(i + 2) * w;
      height = Math.max(height ?? -Infinity, y);
    }
    return height;
  };
}

/** A line of light along the edge of the bank, left out where one piece of land meets the next. */
export function marshEdge(land: Landform, index: number, track: Track): T.BufferGeometry {
  const rings = marshRings(land, index),
    points: T.Vector3[] = [];
  rings.forEach((column, i) => {
    const a = column[LIP],
      b = rings[(i + 1) % rings.length][LIP];
    if ([a, b].some((p) => shoreDistance(p.x, p.z, track.shore) < -6)) return;
    points.push(a.clone().setY(a.y + 0.04), b.clone().setY(b.y + 0.04));
  });
  return new T.BufferGeometry().setFromPoints(points);
}

/** Six broad blades, most of them with a plume on top, one meter tall. */
function tuft() {
  const random = seededRandom(61),
    positions: number[] = [],
    tall: number[] = [];
  const point = (x: number, y: number, z: number, h: number) => {
    positions.push(x, y, z);
    tall.push(h);
  };
  for (let i = 0; i < 6; i++) {
    const turn = random() * 6.283,
      far = 0.62 * Math.sqrt(random()),
      [x, z] = [Math.cos(i * 2.4) * far, Math.sin(i * 2.4) * far],
      [ux, uz] = [Math.cos(turn), Math.sin(turn)],
      height = 0.62 + 0.38 * random(),
      lean = 0.1 + 0.22 * random(),
      half = 0.075 + 0.03 * random();
    // Two triangles each: the blade, and a plume like a spearhead.
    const top = [x + uz * lean, height, z - ux * lean];
    point(x - ux * half, 0, z - uz * half, 0);
    point(x + ux * half, 0, z + uz * half, 0);
    point(top[0], top[1], top[2], height);
    if (i % 3 === 0) continue;
    point(top[0] - ux * 0.09, height * 0.86, top[2] - uz * 0.09, 2);
    point(top[0] + ux * 0.09, height * 0.86, top[2] + uz * 0.09, 2);
    point(top[0] + uz * 0.1, height * 1.2, top[2] - ux * 0.1, 2.3);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('aTall', new T.Float32BufferAttribute(tall, 1));
  return geometry;
}

export interface Reed {
  x: number;
  y: number;
  z: number;
  size: number;
}
/** Beds of reed along the water, with gaps, and loose tufts further in. */
export function reedSpots(track: Track): Reed[] {
  const random = seededRandom(37),
    route = track.points.filter((_, i) => i % 8 === 0),
    reeds: Reed[] = [];
  for (const [index, land] of track.land.entries()) {
    if (land.kind !== 'marsh') continue;
    const ground = marshGround(land, index);
    const reach = reachOf(land) * 0.72,
      sparse = /Sand|Lighthouse/.test(land.name) ? 0.72 : 0.36;
    for (const { x, z, nx, nz } of shoreline(land, 1.15)) {
      // Only what someone can ride past.
      const near = Math.min(...route.map((p) => Math.hypot(p.x - x, p.z - z)));
      if (near > 62) continue;
      const bed = swell(x, z, 21, 8);
      for (let row = 0; row < 3; row++) {
        const inland = Math.min(reach, 2.2 + row * 1.7 + 1.6 * random()),
          [px, pz] = [x + nx * inland + random() - 0.5, z + nz * inland + random() - 0.5],
          full = bed > sparse || (row === 2 && random() < 0.16);
        if (!full || random() < 0.18) continue;
        // The next side is close by at a pointed tip.
        if (!onLand(land, px, pz, 1)) continue;
        // Skip the seams where two pieces of land meet.
        if (shoreDistance(px, pz, track.shore) < -inland - 5) continue;
        // Rooted in the ground as it is drawn. The foot of the bank is too wet.
        const y = ground(px, pz);
        if (y === undefined || y < 0.35) continue;
        const thick = T.MathUtils.smoothstep(bed, sparse, sparse + 0.25);
        reeds.push({
          x: px,
          y: y - 0.12,
          z: pz,
          size: (1.3 + 1.9 * thick * random() + 0.4 * random()) * (land.height < 2 ? 1.15 : 1),
        });
      }
    }
  }
  return reeds;
}

const uniforms = { uTime: { value: 0 }, ...scan };
/** Reed beds in one mesh per area, so what lies behind the camera is left out. */
export function createReeds(track: Track, sun: T.Vector3) {
  const group = new T.Group();
  group.name = 'reeds';
  const material = new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: {
      ...uniforms,
      uSun: { value: sun },
      uHaze: { value: new T.Color(track.horizon) },
    },
    vertexShader: `
      attribute float aTall;
      attribute vec4 aSpot;
      attribute vec2 aKind;
      uniform float uTime, uIntroEnabled, uIntroRadius;
      uniform vec3 uIntroOrigin;
      varying float vTall, vKind, vAway;
      varying vec3 vRay;
      void main() {
        float c=cos(aKind.x), s=sin(aKind.x);
        vec3 p=vec3(position.x*c-position.z*s,position.y,position.x*s+position.z*c);
        p.xz*=.7+.3*aSpot.w; p.y*=aSpot.w;
        // Gusts run through a bed, so neighbors bend one after another.
        float gust=sin(uTime*1.3+aSpot.x*.13+aSpot.z*.09)*.5+sin(uTime*2.9+aSpot.x*.41-aSpot.z*.3+aKind.y*3.)*.22;
        float bend=p.y*p.y/aSpot.w;
        p.x-=bend*(.16+.12*gust); p.z+=bend*(.05+.07*gust);
        // Plants come up out of the ground as the course is filled in.
        float grown=1.-smoothstep(uIntroRadius-280.,uIntroRadius-80.,distance(aSpot.xyz,uIntroOrigin));
        p*=mix(1.,grown,uIntroEnabled);
        vec4 world=vec4(aSpot.xyz+p,1.);
        vTall=aTall; vKind=aKind.y;
        vRay=world.xyz-cameraPosition; vAway=length(vRay);
        gl_Position=projectionMatrix*viewMatrix*world;
      }`,
    fragmentShader: `
      uniform vec3 uSun, uHaze;
      varying float vTall, vKind, vAway;
      varying vec3 vRay;
      void main() {
        // Flat colors like the rest of the plants, with plumes that hold the light.
        vec3 color=mix(vec3(.012,.07,.07),mix(vec3(.05,.24,.15),vec3(.42,.2,.05),step(.52,vKind)),smoothstep(0.,.9,vTall));
        float through=pow(max(0.,dot(normalize(vRay),uSun)),2.);
        if(vTall>1.5) color=mix(vec3(.95,.42,.2),vec3(1.25,.78,.36),smoothstep(2.,2.3,vTall))*(.75+.6*through);
        color=mix(color,uHaze*.3,1.-exp(-vAway*.0011));
        gl_FragColor=vec4(color,1.);
      }`,
  });
  const areas = new Map<string, Reed[]>();
  for (const reed of reedSpots(track)) {
    const key = `${Math.round(reed.x / 90)},${Math.round(reed.z / 90)}`,
      area = areas.get(key);
    if (area) area.push(reed);
    else areas.set(key, [reed]);
  }
  const shape = tuft();
  for (const reeds of areas.values()) {
    const geometry = new T.InstancedBufferGeometry();
    for (const name of ['position', 'aTall']) geometry.setAttribute(name, shape.getAttribute(name));
    geometry.setAttribute(
      'aSpot',
      new T.InstancedBufferAttribute(
        Float32Array.from(reeds.flatMap(({ x, y, z, size }) => [x, y, z, size])),
        4,
      ),
    );
    geometry.setAttribute(
      'aKind',
      new T.InstancedBufferAttribute(
        Float32Array.from(
          reeds.flatMap(({ x, z }) => [(x * 7.3 + z * 3.1) % 6.28, swell(x, z, 9, 5)]),
        ),
        2,
      ),
    );
    geometry.instanceCount = reeds.length;
    const box = new T.Box3().setFromPoints(reeds.map(({ x, y, z }) => new T.Vector3(x, y, z)));
    geometry.boundingSphere = box.getBoundingSphere(new T.Sphere());
    geometry.boundingSphere.radius += 4;
    group.add(new T.Mesh(geometry, material));
  }
  return {
    group,
    update(time: number, reducedMotion: boolean) {
      uniforms.uTime.value = reducedMotion ? 0 : time;
    },
  };
}
