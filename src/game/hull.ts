import * as T from 'three';
import { loft } from './modeling';

const sections = [
  { at: -1.9, width: 0.58, depth: 0.24, shift: -0.06 },
  { at: -1.55, width: 0.73, depth: 0.34, shift: -0.06 },
  { at: -0.55, width: 0.79, depth: 0.39, shift: -0.08 },
  { at: 0.65, width: 0.64, depth: 0.34, shift: 0.02 },
  { at: 1.5, width: 0.4, depth: 0.23, shift: 0.2 },
  { at: 2.13, width: 0.035, depth: 0.07, shift: 0.34 },
];

/** One row per side, so the graphics sweep forward and both numbers read upright. */
function livery(team: string, number: number) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const ink = '#0c1a31',
    snow = '#f6f7ee';
  for (const row of [0, 1]) {
    ctx.save();
    ctx.translate(0, row * 256);
    ctx.fillStyle = ink;
    ctx.fillRect(0, 0, 1024, 256);
    ctx.fillStyle = team;
    ctx.fillRect(0, 0, 1024, 146);
    ctx.fillRect(0, 179, 1024, 6);
    ctx.fillStyle = snow;
    ctx.beginPath();
    ctx.moveTo(0, 35);
    ctx.lineTo(380, 35);
    ctx.lineTo(575, 143);
    ctx.lineTo(1024, 56);
    ctx.lineTo(1024, 78);
    ctx.lineTo(600, 164);
    ctx.lineTo(0, 164);
    ctx.fill();
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.moveTo(0, 8);
    ctx.lineTo(320, 8);
    ctx.lineTo(165, 145);
    ctx.lineTo(0, 145);
    ctx.fill();
    for (let i = 0; i < 3; i++) {
      const x = 175 + i * 34;
      ctx.beginPath();
      ctx.moveTo(x, 125);
      ctx.lineTo(x + 156, 8);
      ctx.lineTo(x + 174, 8);
      ctx.lineTo(x + 18, 125);
      ctx.fill();
    }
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
    label(String(number).padStart(2, '0'), 119, 137, 46, team);
    label('VECTIDE', 412, 146, 40, ink);
    ctx.restore();
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  return map;
}

export function createHull(team: string, number: number) {
  const stern = sections[0].at;
  const length = sections[sections.length - 1].at - stern;
  const sides = 16;
  const geometry = loft(sections, sides, 'z').toNonIndexed();
  const positions = geometry.getAttribute('position');
  const uv = new Float32Array(positions.count * 2);
  // Project each face into the side profile, preserving the rising bow.
  for (let i = 0; i < positions.count; i += 3) {
    const row = positions.getX(i) + positions.getX(i + 1) + positions.getX(i + 2) > 0 ? 1 : 0;
    for (let j = i; j < i + 3; j++) {
      const z = positions.getZ(j);
      const section = sections.find((s) => Math.abs(s.at - z) < 1e-4)!;
      const height = (positions.getY(j) - section.shift) / section.depth;
      uv[2 * j] = (z - stern) / length;
      uv[2 * j + 1] = 1 - (row + 0.5 - height * 0.49) * 0.5;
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
