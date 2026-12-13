import * as T from 'three';
import { panel } from './modeling';

/** Wrap the livery around the dome with the UV seam hidden behind the visor. */
function helmetPaint(color: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const ink = '#0b192c',
    white = '#f4f3e7';
  ctx.fillStyle = white;
  ctx.fillRect(0, 0, 512, 256);
  const chevron = (y: number, width: number, paint: string) => {
    ctx.strokeStyle = paint;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(100, y - 50);
    ctx.lineTo(256, y);
    ctx.lineTo(412, y - 50);
    ctx.stroke();
  };
  ctx.fillStyle = ink;
  ctx.fillRect(0, 154, 512, 102);
  chevron(165, 84, ink);
  chevron(134, 20, color);
  chevron(155, 5, white);
  chevron(177, 8, color);
  ctx.fillStyle = ink;
  ctx.fillRect(232, 0, 48, 119);
  ctx.fillStyle = color;
  ctx.fillRect(241, 0, 30, 121);
  for (const side of [-1, 1]) {
    ctx.fillStyle = ink;
    ctx.fillRect(253 + side * 50, 63, 6, 29);
    ctx.fillRect(254 + side * 60, 66, 4, 22);
  }
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}

export function createHelmet(color: string, trim: T.Material, rubber: T.Material) {
  const head = new T.Group();
  head.name = 'rider-head';
  const shell = new T.Mesh(
    new T.SphereGeometry(1, 32, 20, Math.PI / 2),
    new T.MeshStandardMaterial({ map: helmetPaint(color), roughness: 0.27, metalness: 0.12 }),
  );
  shell.position.set(0, 0.042, -0.012);
  shell.scale.set(0.239, 0.24, 0.264);
  head.add(shell);

  // The lens sits proud of the shell. Its curved horizon catches a narrow
  // streak of sky above the darker lower edge.
  const lens = new T.SphereGeometry(1, 24, 10, 0, Math.PI, 1.08, 0.78);
  const points = lens.getAttribute('position');
  const colors: number[] = [];
  const horizon = new T.Color('#63f4fb'),
    deep = new T.Color('#0a163c');
  for (let i = 0; i < points.count; i++) {
    const y = points.getY(i);
    const highlight = Math.exp(-((y - 0.24) ** 2) * 140);
    const tint = deep.clone().lerp(horizon, 0.04 + 0.72 * highlight + 0.16 * Math.max(0, y));
    colors.push(tint.r, tint.g, tint.b);
  }
  lens.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  const glass = new T.Mesh(
    lens,
    new T.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.16,
      metalness: 0.22,
      emissive: 0x06102a,
    }),
  );
  glass.scale.set(0.253, 0.25, 0.31);
  glass.position.set(0, 0.042, 0.005);
  head.add(glass);
  for (const side of [-1, 1]) {
    const hinge = new T.Mesh(new T.CylinderGeometry(0.062, 0.062, 0.025, 12), rubber);
    hinge.rotation.z = Math.PI / 2;
    hinge.position.set(side * 0.243, 0.06, 0.008);
    head.add(hinge);
    const guard = panel(head, [0.06, 0.105, 0.27], [side * 0.184, -0.093, 0.126], trim);
    guard.rotation.y = -side * 0.31;
    const vent = panel(head, [0.097, 0.033, 0.026], [side * 0.091, -0.033, -0.241], rubber, 0.008);
    vent.rotation.y = -side * 0.4;
    vent.rotation.z = side * 0.28;
  }
  panel(head, [0.34, 0.1, 0.132], [0, -0.116, 0.214], trim).rotation.x = -0.25;
  panel(head, [0.15, 0.048, 0.03], [0, -0.109, 0.28], rubber, 0.008);
  return head;
}
