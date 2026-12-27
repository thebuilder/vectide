import type { Landform } from './course-layout';

export interface ShoreField {
  x: number;
  z: number;
  width: number;
  height: number;
  spacing: number;
  distance: Float32Array;
  /** How much the nearest shore is a dock wall instead of a beach, from 0 to 1. */
  wall: Float32Array;
}
const SPACING = 4,
  REACH = 32;
/** Signed distance to the authored collision polygons, cached once on the water vertex grid. */
export function createShoreField(land: readonly Landform[]): ShoreField | undefined {
  if (!land.length) return;
  const points = land.flatMap((l) => l.outline);
  const x = Math.floor((Math.min(...points.map((p) => p.x)) - REACH) / SPACING) * SPACING;
  const z = Math.floor((Math.min(...points.map((p) => p.z)) - REACH) / SPACING) * SPACING;
  const width = Math.ceil((Math.max(...points.map((p) => p.x)) + REACH - x) / SPACING) + 1;
  const height = Math.ceil((Math.max(...points.map((p) => p.z)) + REACH - z) / SPACING) + 1;
  const distance = new Float32Array(width * height),
    wall = new Float32Array(width * height);
  for (let row = 0; row < height; row++)
    for (let col = 0; col < width; col++) {
      const px = x + col * SPACING,
        pz = z + row * SPACING;
      let beach = REACH,
        dock = REACH;
      for (const l of land) {
        let inside = true,
          edge = Infinity;
        for (let i = 0; i < l.outline.length; i++) {
          const a = l.outline[i],
            b = l.outline[(i + 1) % l.outline.length];
          const dx = b.x - a.x,
            dz = b.z - a.z;
          const along = Math.max(
            0,
            Math.min(1, ((px - a.x) * dx + (pz - a.z) * dz) / (dx * dx + dz * dz)),
          );
          edge = Math.min(edge, Math.hypot(px - a.x - dx * along, pz - a.z - dz * along));
          if (dx * (pz - a.z) - dz * (px - a.x) < 0) inside = false;
        }
        if (l.kind === 'dock') dock = Math.min(dock, inside ? -edge : edge);
        else beach = Math.min(beach, inside ? -edge : edge);
      }
      distance[row * width + col] = Math.min(beach, dock);
      // Blend over a few meters, so the water has no seam where a dock meets a beach.
      wall[row * width + col] = Math.max(0, Math.min(1, 0.5 + (beach - dock) / 10));
    }
  return { x, z, width, height, spacing: SPACING, distance, wall };
}
/** Reads one of the field's grids between its points, the same way the water shader does. */
function sample(grid: 'distance' | 'wall', x: number, z: number, field: ShoreField): number {
  const u = (x - field.x) / field.spacing,
    v = (z - field.z) / field.spacing;
  if (u < 0 || v < 0 || u > field.width - 1 || v > field.height - 1)
    return grid === 'distance' ? REACH : 0;
  const col = Math.min(field.width - 2, Math.floor(u)),
    row = Math.min(field.height - 2, Math.floor(v));
  const fx = u - col,
    fz = v - row,
    index = row * field.width + col,
    d = field[grid];
  return (
    (d[index] * (1 - fx) + d[index + 1] * fx) * (1 - fz) +
    (d[index + field.width] * (1 - fx) + d[index + field.width + 1] * fx) * fz
  );
}
export const shoreDistance = (x: number, z: number, field?: ShoreField): number =>
  field ? sample('distance', x, z, field) : REACH;
export const shoreWall = (x: number, z: number, field?: ShoreField): number =>
  field ? sample('wall', x, z, field) : 0;

const smooth = (a: number, b: number, n: number) => {
  const t = Math.max(0, Math.min(1, (n - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/**
 * Beaches get breakers that travel landward and lose height before the dry bank. The crests bend
 * and come in sets, so stretches of shore take turns. Dock walls throw waves back instead, which
 * leaves short, steep slop that goes nowhere. Applies to weapon waves too.
 */
export function coastalHeight(
  height: number,
  distance: number,
  time: number,
  amplitude = 1,
  shore = { x: 0, z: 0, wall: 0 },
): number {
  if (distance >= 24) return height;
  const { x, z, wall } = shore;
  const phase =
    distance * 0.52 +
    time * 2.1 +
    1.9 * Math.sin(x * 0.061 + z * 0.043) +
    1.3 * Math.sin(z * 0.083 - x * 0.037 + 1.7);
  const set = 0.25 + 0.75 * smooth(-0.5, 0.7, Math.sin(x * 0.041 - z * 0.052 + time * 0.31));
  const breaker =
    (Math.sin(phase) + 0.22 * Math.sin(phase * 2)) * set * (1 - smooth(10, 20, distance));
  const slop =
    Math.sin(x * 0.43 + time * 1.9) *
    Math.sin(z * 0.37 - time * 1.3) *
    0.7 *
    (1 - smooth(5, 14, distance));
  const water =
    height * smooth(0, 24, distance) +
    (breaker * (1 - wall) + slop * wall) * 0.28 * Math.min(1, amplitude) * smooth(0, 3, distance);
  return Math.min(water, 0.08 + Math.max(0, distance) * 0.12);
}
/** The bend and the sets, shared by the water's shape and its foam. */
export const breakerGLSL = `
  float breakerPhase(vec2 p,float distance) {
    return distance*.52+uTime*2.1+1.9*sin(p.x*.061+p.y*.043)+1.3*sin(p.y*.083-p.x*.037+1.7);
  }
  float breakerSet(vec2 p) {
    return .25+.75*smoothstep(-.5,.7,sin(p.x*.041-p.y*.052+uTime*.31));
  }`;
export const shoreGLSL = `
  uniform sampler2D uShore;
  uniform vec4 uShoreBounds;
  // Distance to land, and how much of that land is a dock wall.
  vec2 shoreAt(vec2 p) {
    vec2 cell=(p-uShoreBounds.xy)/${SPACING}.;
    vec2 size=uShoreBounds.zw;
    if(any(lessThan(cell,vec2(0.)))||any(greaterThan(cell,size-1.))) return vec2(${REACH}.,0.);
    vec2 base=min(floor(cell),size-2.), f=cell-base;
    vec2 uv=(base+.5)/size, step=1./size;
    return mix(mix(texture2D(uShore,uv).rg,texture2D(uShore,uv+vec2(step.x,0.)).rg,f.x),mix(texture2D(uShore,uv+vec2(0.,step.y)).rg,texture2D(uShore,uv+step).rg,f.x),f.y);
  }
  ${breakerGLSL}
  float coastalHeight(float height,vec2 shore,vec2 p) {
    float distance=shore.x;
    if(distance>=24.) return height;
    float phase=breakerPhase(p,distance);
    float breaker=(sin(phase)+.22*sin(phase*2.))*breakerSet(p)*(1.-smoothstep(10.,20.,distance));
    float slop=sin(p.x*.43+uTime*1.9)*sin(p.y*.37-uTime*1.3)*.7*(1.-smoothstep(5.,14.,distance));
    float water=height*smoothstep(0.,24.,distance)
      +mix(breaker,slop,shore.y)*.28*min(1.,uAmplitude)*smoothstep(0.,3.,distance);
    return min(water,.08+max(0.,distance)*.12);
  }
`;
