import * as T from 'three';
import { shell } from './modeling';

/**
 * A planing hull. The keel runs straight from the stern to midships, then lifts into the bow.
 * Below the chine the bottom is a V. `floor` is the deck behind the gunwales.
 */
export const HULL_RIBS = [
  { at: -1.65, keel: -0.44, chine: -0.23, gunwale: 0.2, floor: 0.17, width: 0.475, flare: 0.92 },
  { at: -1.42, keel: -0.46, chine: -0.24, gunwale: 0.25, floor: 0.2, width: 0.565, flare: 0.92 },
  { at: -1.2, keel: -0.46, chine: -0.24, gunwale: 0.29, floor: 0.235, width: 0.606, flare: 0.92 },
  { at: -0.48, keel: -0.46, chine: -0.23, gunwale: 0.31, floor: 0.235, width: 0.645, flare: 0.92 },
  { at: 0.3, keel: -0.44, chine: -0.19, gunwale: 0.32, floor: 0.235, width: 0.556, flare: 0.89 },
  { at: 0.9, keel: -0.35, chine: -0.09, gunwale: 0.33, floor: 0.3, width: 0.436, flare: 0.82 },
  { at: 1.35, keel: -0.17, chine: 0.04, gunwale: 0.33, floor: 0.31, width: 0.303, flare: 0.74 },
  { at: 1.66, keel: 0.03, chine: 0.15, gunwale: 0.315, floor: 0.29, width: 0.15, flare: 0.66 },
  { at: 1.79, keel: 0.15, chine: 0.2, gunwale: 0.3, floor: 0.28, width: 0.07, flare: 0.6 },
];

const STERN = HULL_RIBS[0].at,
  LENGTH = HULL_RIBS[HULL_RIBS.length - 1].at - STERN,
  TOP = 0.345,
  /** Texture pixels per metre, the same in both directions so lettering keeps its shape. */
  SCALE = 1536 / LENGTH,
  ROW = 256;

/** One row per side, so the graphics sweep forward and both numbers read upright. */
function livery(team: string, number: number) {
  const canvas = document.createElement('canvas');
  canvas.width = 1536;
  canvas.height = ROW * 2;
  const ctx = canvas.getContext('2d')!;
  const ink = '#0c1a31',
    snow = '#f6f7ee';
  const shape = (color: string, ...points: number[]) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
    ctx.fill();
  };
  for (const row of [0, 1]) {
    ctx.save();
    ctx.translate(0, row * ROW);
    ctx.beginPath();
    ctx.rect(0, 0, 1536, ROW);
    ctx.clip();
    ctx.fillStyle = team;
    ctx.fillRect(0, 0, 1536, ROW);
    // A white blade sweeps from the stern up to the bow, over a dark lower edge.
    shape(ink, 0, 178, 760, 178, 1180, 96, 1536, 40, 1536, ROW, 0, ROW);
    shape(snow, 0, 96, 560, 96, 830, 150, 1536, 14, 1536, 44, 1180, 104, 770, 188, 0, 188);
    shape(team, 0, 205, 790, 205, 1200, 122, 1536, 66, 1536, 74, 1200, 132, 794, 215, 0, 215);
    shape(ink, 0, 40, 430, 40, 250, 188, 0, 188);
    for (let i = 0; i < 3; i++)
      shape(ink, 282 + i * 46, 188, 462 + i * 46, 40, 484 + i * 46, 40, 304 + i * 46, 188);
    const label = (text: string, x: number, y: number, size: number, color: string) => {
      ctx.save();
      ctx.translate(x, y);
      if (row) ctx.scale(-1, 1);
      ctx.fillStyle = color;
      ctx.textAlign = 'center';
      ctx.font = 'italic 900 ' + size + 'px Arial';
      ctx.fillText(text, 0, 0);
      ctx.restore();
    };
    label(String(number).padStart(2, '0'), 176, 156, 100, team);
    label('VECTIDE', 625, 170, 54, ink);
    ctx.restore();
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

export function createHull(team: string, number: number) {
  const geometry = shell(
    HULL_RIBS.map(({ at, keel, chine, gunwale, floor, width, flare }) => {
      const edge = width * flare,
        strake = keel + (chine - keel) * 0.5;
      return {
        at,
        half: [
          [0, keel],
          // A lifting strake breaks up the V and throws spray clear.
          [edge * 0.5, strake],
          [edge * 0.56, strake - 0.022],
          [edge, chine],
          [width, chine + (gunwale - chine) * 0.42],
          [width, gunwale - 0.03],
          [width * 0.975, gunwale],
          [width * 0.86, gunwale],
          [width * 0.845, floor],
          [0, floor],
        ],
      };
    }),
  );
  const positions = geometry.getAttribute('position');
  const uv = new Float32Array(positions.count * 2);
  const normals = geometry.getAttribute('normal');
  // Project the graphics straight in from each side. The bottom, the deck and the inside of the
  // gunwales take the lowest, dark row. The gunwale tops take the team color at the top.
  for (let i = 0; i < positions.count; i += 3) {
    const row = positions.getX(i) + positions.getX(i + 1) + positions.getX(i + 2) > 0 ? 1 : 0;
    const outside = normals.getX(i) * (row ? 1 : -1) > 0.3;
    const across = [i, i + 1, i + 2].map((j) => Math.abs(positions.getX(j)));
    const rim = normals.getY(i) > 0.6 && Math.min(...across) > 0.6 * Math.max(...across);
    for (let j = i; j < i + 3; j++) {
      const down = outside
        ? T.MathUtils.clamp((TOP - positions.getY(j)) * SCALE, 2, ROW - 2)
        : rim
          ? 6
          : ROW - 2;
      uv[2 * j] = (positions.getZ(j) - STERN) / LENGTH;
      uv[2 * j + 1] = 1 - (row * ROW + down) / (ROW * 2);
    }
  }
  geometry.setAttribute('uv', new T.BufferAttribute(uv, 2));
  return new T.Mesh(
    geometry,
    new T.MeshStandardMaterial({
      map: livery(team, number),
      metalness: 0.19,
      roughness: 0.29,
      flatShading: true,
    }),
  );
}
