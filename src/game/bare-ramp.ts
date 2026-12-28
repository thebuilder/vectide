import * as T from 'three';
import { iceMaterial, paint } from './ice';
import { swell } from './math';
import type { Ramp } from './tracks';

/**
 * A tipped floe. The middle is flat, because craft ride on the plain
 * slope underneath. Toward the sides it rounds off and ends in a broken edge.
 */
function tippedFloe({ width, length, height, baseHeight }: Ramp): T.BufferGeometry {
  const w = width / 2,
    l = length / 2,
    steps = 64,
    // Ice wears down to an oval.
    corner = 5;
  const slope = (z: number) => (Math.min(z, l) / length + 0.5) * height;
  const noise = (i: number, salt: number) => {
    const n = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
    return n - Math.floor(n);
  };
  const columns = Array.from({ length: steps }, (_, i) => {
    const angle = (i / steps) * Math.PI * 2,
      [sin, cos] = [Math.sin(angle), Math.cos(angle)],
      round = (Math.abs(sin) ** corner + Math.abs(cos) ** corner) ** (-1 / corner),
      // A few columns make one piece of the edge, sunk or broken off by its own amount.
      piece = Math.floor(i / 3.3 + 0.8 * Math.sin(i * 0.41)),
      sunk = noise(piece, 1),
      back = 0.75 * noise(piece, 2) ** 1.5 + 0.2 * noise(i, 3),
      reach = 1 + 0.035 * Math.sin(angle * 3 + 1) + 0.025 * Math.sin(angle * 7);
    const at = (out: number, drop: number, depth = 0, share = 1) => {
      const x = sin * round * (w * share * reach + out),
        z = cos * round * (l * share * reach + out),
        hump = 0.09 * swell(x + 40, z, 3.4, 5) * (1 - share * 0.4);
      return { x, y: slope(z) + hump - drop, z, depth };
    };
    /** Down to a height above the sea instead of below the slope. */
    const sea = (out: number, y: number, depth: number) => {
      const corner = at(out, 0, depth);
      return { ...corner, y: Math.min(corner.y - 0.25, y - baseHeight) };
    };
    return [
      at(0, 0, 0, 0.4),
      at(0, 0, 0, 0.7),
      at(-0.75, 0.02 + 0.05 * sunk),
      at(-0.2 - 0.5 * back, 0.12 + 0.18 * sunk),
      at(0.3 - back, 0.38 + 0.34 * sunk, 0.15),
      sea(0.1 - back, 0.55 + 0.25 * noise(i, 4), 0.55 * noise(i, 5)),
      sea(0.6 - 0.4 * back, 0.24, 0.1),
      sea(0.75, -0.1, 0),
      sea(0.3, -3, 0),
    ];
  });
  const positions: number[] = [],
    depths: number[] = [];
  type Corner = (typeof columns)[number][number];
  const face = (...corners: Corner[]) => {
    for (const { x, y, z, depth } of corners) {
      positions.push(x, y + baseHeight, z);
      depths.push(depth);
    }
  };
  const middle = { x: 0, y: slope(0), z: 0, depth: 0 };
  columns.forEach((column, i) => {
    const next = columns[(i + 1) % steps];
    face(middle, column[0], next[0]);
    for (let ring = 0; ring < column.length - 1; ring++) {
      face(column[ring], column[ring + 1], next[ring]);
      face(next[ring], column[ring + 1], next[ring + 1]);
    }
  });
  return paint(positions, depths, 3);
}

/** What stands in front of a hidden way through. It has no markings, and looks like part of the coast. */
export function bareRamp(ramp: Ramp) {
  const slab = new T.Mesh(tippedFloe(ramp), iceMaterial());
  slab.name = 'bare ramp';
  slab.position.set(ramp.x, 0, ramp.z);
  slab.rotation.y = Math.atan2(ramp.tx, ramp.tz);
  return slab;
}
