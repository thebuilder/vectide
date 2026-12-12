import * as T from 'three';
import type { Landform } from './course-layout';

/** The waterline stays on the collision polygon. Inland rings vary in both
 * elevation and setback, with space for a flat lookout or turbine base. */
export function islandGeometry(land: Landform, seed: number): T.BufferGeometry {
  const cliff = land.kind === 'rock';
  const edge = land.outline.flatMap((p, i) => {
    const q = land.outline[(i + 1) % land.outline.length];
    const count = Math.max(3, Math.ceil(Math.hypot(p.x - q.x, p.z - q.z) / 6));
    return Array.from({ length: count }, (_, j) => ({
      x: p.x - land.x + ((q.x - p.x) * j) / count,
      z: p.z - land.z + ((q.z - p.z) * j) / count,
    }));
  });
  const palette = (
    cliff
      ? ['#304758', '#53657a', '#34445c', '#485875', '#35455c', '#58647a', '#434e67']
      : ['#a88663', '#e0b783', '#f3ce96', '#9da856', '#4e884e', '#25664b', '#267855']
  ).map((c) => new T.Color(c));
  const rings = edge.map(({ x, z }, i) => {
    const a = (i / edge.length) * Math.PI * 2;
    const jag = Math.sin(i * 2.76 + seed);
    const ridge = Math.sin(a * 4 + seed) * 0.6 + Math.cos(a * 7 - seed) * 0.4;
    const h = land.height;
    const at = (scale: number, y: number) =>
      new T.Vector3(land.x + x * scale, y, land.z + z * scale);
    const beach = 0.87 + 0.045 * ridge + 0.022 * jag;
    const crown = land.name === 'Lookout point' ? h : h * (0.78 + 0.17 * ridge + 0.05 * jag);
    return cliff
      ? [
          at(1.05, -2),
          at(1, 0.24),
          at(0.96 + 0.03 * jag, h * (0.18 + 0.08 * ridge)),
          at(0.91 + 0.055 * jag, h * (0.39 + 0.08 * ridge + 0.05 * jag)),
          at(0.82 + 0.07 * jag, h * (0.44 + 0.08 * ridge + 0.05 * jag)),
          at(0.73 + 0.08 * jag, h * (0.83 + 0.19 * ridge + 0.09 * jag)),
          at(0.46 + 0.13 * ridge, h * (0.92 + 0.19 * ridge + 0.08 * jag)),
          at(0.18, h),
        ]
      : [
          at(1.04, -1.2),
          at(1, 0.34),
          at(0.984 + 0.006 * jag, 0.57 + 0.045 * ridge),
          at(beach, 0.81 + 0.13 * ridge + 0.08 * jag),
          at(beach - 0.045, 0.95 + 0.2 * ridge),
          at(0.72, crown),
          at(0.47 + 0.06 * jag, land.name === 'Lookout point' ? h : h * (0.89 - 0.11 * ridge)),
          at(0.2, crown),
        ];
  });
  const positions: number[] = [],
    colors: number[] = [];
  const triangle = (a: T.Vector3, b: T.Vector3, c: T.Vector3, ring: number, shade: number) => {
    const color = palette[ring];
    positions.push(...a.toArray(), ...c.toArray(), ...b.toArray());
    for (let i = 0; i < 3; i++) colors.push(color.r * shade, color.g * shade, color.b * shade);
  };
  const center = new T.Vector3(land.x, land.height, land.z);
  rings.forEach((column, i) => {
    const next = rings[(i + 1) % rings.length];
    for (let j = 0; j < column.length - 1; j++) {
      const shade = 0.79 + 0.2 * Math.sin(i * 4.1 + j * 2.9 + seed);
      triangle(column[j], next[j], column[j + 1], j, shade);
      triangle(next[j], next[j + 1], column[j + 1], j, shade + 0.12);
    }
    triangle(column[7], next[7], center, 6, 0.86);
  });
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}
