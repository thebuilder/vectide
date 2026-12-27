import * as T from 'three';
import { loft, type Section } from './modeling';
import { addDolphinBend, FLIPPER_DROOP, poseDolphin } from './dolphin-pose';

/** Nose to tail outline of a bottlenose: narrow, tall tail stock, full chest, domed melon, short beak. */
const PROFILE: Required<Section>[] = [
  // The stock thins to the thickness of the flukes that cross it.
  { at: -1.5, width: 0.02, depth: 0.022, shift: 0 },
  { at: -1.32, width: 0.054, depth: 0.085, shift: 0 },
  { at: -1.12, width: 0.075, depth: 0.135, shift: 0 },
  { at: -0.72, width: 0.18, depth: 0.23, shift: 0 },
  { at: -0.22, width: 0.31, depth: 0.33, shift: 0 },
  { at: 0.22, width: 0.36, depth: 0.37, shift: 0 },
  { at: 0.56, width: 0.335, depth: 0.35, shift: 0.012 },
  { at: 0.82, width: 0.275, depth: 0.29, shift: 0.03 },
  { at: 0.99, width: 0.2, depth: 0.215, shift: 0.022 },
  { at: 1.08, width: 0.135, depth: 0.13, shift: -0.03 },
  { at: 1.14, width: 0.1, depth: 0.076, shift: -0.085 },
  { at: 1.26, width: 0.082, depth: 0.054, shift: -0.1 },
  { at: 1.44, width: 0.066, depth: 0.043, shift: -0.1 },
  { at: 1.53, width: 0.042, depth: 0.028, shift: -0.098 },
  { at: 1.56, width: 0.012, depth: 0.01, shift: -0.097 },
];
type Shape = 'width' | 'depth' | 'shift';
/** Monotone slopes keep the crease under the melon from bulging between the authored sections. */
function slope(i: number, key: Shape) {
  if (i === 0 || i === PROFILE.length - 1) return 0;
  const [a, b, c] = [PROFILE[i - 1], PROFILE[i], PROFILE[i + 1]];
  const before = (b[key] - a[key]) / (b.at - a.at),
    after = (c[key] - b[key]) / (c.at - b.at);
  return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
}
function sectionAt(at: number): Required<Section> {
  const next = Math.max(
    1,
    Math.min(
      PROFILE.length - 1,
      PROFILE.findIndex((s) => s.at >= at),
    ),
  );
  const a = PROFILE[next - 1],
    b = PROFILE[next],
    span = b.at - a.at,
    t = (at - a.at) / span;
  const value = (key: Shape) =>
    a[key] * (1 + 2 * t) * (1 - t) ** 2 +
    slope(next - 1, key) * span * t * (1 - t) ** 2 +
    b[key] * t * t * (3 - 2 * t) +
    slope(next, key) * span * t * t * (t - 1);
  return { at, width: value('width'), depth: value('depth'), shift: value('shift') };
}
/** A point on the skin. Angle 0 is the flank and a positive angle is above it. */
function onSkin(at: number, angle: number, side: number, lift = 0) {
  const s = sectionAt(at);
  return new T.Vector3(
    side * Math.cos(angle) * (s.width + lift),
    s.shift + Math.sin(angle) * (s.depth + lift),
    at,
  );
}

const CAPE = new T.Color(0x3d5866),
  FLANK = new T.Color(0x86a4af),
  BELLY = new T.Color(0xedf1ea);
function paint(body: T.BufferGeometry) {
  const { smoothstep } = T.MathUtils;
  const positions = body.getAttribute('position');
  const colors: number[] = [];
  const color = new T.Color();
  for (let i = 0; i < positions.count; i++) {
    const at = positions.getZ(i),
      s = sectionAt(T.MathUtils.clamp(at, -1.42, 1.56));
    const height = (positions.getY(i) - s.shift) / s.depth;
    // The cape dips under the dorsal fin and lifts toward the tail, where the flank sweeps up.
    const capeLine =
      0.42 - 0.34 * Math.exp(-(((at - 0.12) / 0.42) ** 2)) - smoothstep(at, 0.9, 1.1);
    const bellyLine = -0.34 - 0.5 * smoothstep(-at, 0.2, 1.1) + 0.2 * smoothstep(at, 0.9, 1.15);
    color.copy(BELLY).lerp(FLANK, smoothstep(height, bellyLine - 0.16, bellyLine + 0.16));
    color.lerp(CAPE, smoothstep(height, capeLine - 0.14, capeLine + 0.22));
    colors.push(color.r, color.g, color.b);
  }
  body.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
}

/** Curved profiles, thinning toward the tip and trailing edge like a foil. */
function foil(shape: T.Shape, reach: (x: number, y: number) => number) {
  const geometry = new T.ExtrudeGeometry(shape, {
    depth: 0.05,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.012,
    bevelSegments: 2,
    curveSegments: 10,
  });
  geometry.translate(0, 0, -0.025);
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const outward = T.MathUtils.clamp(reach(position.getX(i), position.getY(i)), 0, 1);
    position.setZ(i, position.getZ(i) * (1 - 0.78 * outward));
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** Shared geometry keeps the three-animal pod inexpensive on phones. Faces +Z. */
export function createDolphinModel() {
  const dolphin = new T.Group();
  const wet = { metalness: 0.05, roughness: 0.27 };
  const rows = 30;
  const body = loft(
    Array.from({ length: rows }, (_, i) => {
      // Spend more rows on the head, where the outline changes fastest.
      const t = i / (rows - 1);
      return sectionAt(-1.42 + 2.98 * (t * 1.45 - 0.45 * t * t));
    }),
    20,
    'z',
  );
  paint(body);
  dolphin.add(new T.Mesh(body, new T.MeshStandardMaterial({ vertexColors: true, ...wet })));

  const finMaterial = new T.MeshStandardMaterial({ color: CAPE, ...wet });
  const dorsalShape = new T.Shape();
  dorsalShape.moveTo(-0.4, -0.05);
  dorsalShape.bezierCurveTo(-0.24, 0.12, -0.08, 0.36, 0.25, 0.43);
  dorsalShape.bezierCurveTo(0.13, 0.28, 0.12, 0.12, 0.22, -0.05);
  dorsalShape.closePath();
  const dorsal = new T.Mesh(
    foil(dorsalShape, (_, y) => y / 0.42).rotateY(Math.PI / 2),
    finMaterial,
  );
  dorsal.name = 'dorsal-fin';
  dorsal.position.set(0, 0.32, 0.02);
  dolphin.add(dorsal);

  const eyeMaterial = new T.MeshStandardMaterial({ color: 0x07171e, roughness: 0.12 });
  const mouthMaterial = new T.LineBasicMaterial({ color: 0x2c454f });
  for (const side of [-1, 1]) {
    const shape = new T.Shape();
    shape.moveTo(-0.04 * side, 0.13);
    shape.bezierCurveTo(0.26 * side, 0.12, 0.5 * side, -0.14, 0.58 * side, -0.46);
    shape.bezierCurveTo(0.4 * side, -0.36, 0.16 * side, -0.22, -0.04 * side, -0.13);
    shape.closePath();
    const flipper = new T.Mesh(
      foil(shape, (x, y) => Math.hypot(x, y) / 0.72).rotateX(Math.PI / 2),
      finMaterial,
    );
    flipper.name = side < 0 ? 'flipper-right' : 'flipper-left';
    flipper.position.copy(onSkin(0.46, -0.72, side, -0.03));
    flipper.rotation.z = -side * FLIPPER_DROOP;
    dolphin.add(flipper);

    const eye = new T.Mesh(new T.SphereGeometry(0.026, 10, 8), eyeMaterial);
    eye.position.copy(onSkin(0.93, -0.12, side, -0.008));
    dolphin.add(eye);
    // The jaw line runs back along the beak and turns up at the corner below the eye.
    const mouth = new T.Line(
      new T.BufferGeometry().setFromPoints(
        [
          [1.54, -0.1],
          [1.44, -0.18],
          [1.28, -0.22],
          [1.14, -0.3],
          [1.05, -0.52],
          [0.98, -0.4],
        ].map(([at, angle]) => onSkin(at, angle, side, 0.004)),
      ),
      mouthMaterial,
    );
    dolphin.add(mouth);
  }

  const tailShape = new T.Shape();
  tailShape.moveTo(0, 0.17);
  tailShape.bezierCurveTo(0.2, 0.15, 0.55, -0.02, 0.86, -0.34);
  tailShape.bezierCurveTo(0.56, -0.26, 0.2, -0.3, 0, -0.14);
  tailShape.bezierCurveTo(-0.2, -0.3, -0.56, -0.26, -0.86, -0.34);
  tailShape.bezierCurveTo(-0.55, -0.02, -0.2, 0.15, 0, 0.17);
  const tail = new T.Mesh(
    foil(tailShape, (x) => Math.abs(x) / 0.86).rotateX(Math.PI / 2),
    finMaterial,
  );
  tail.name = 'tail-flukes';
  tail.position.z = -1.4;
  dolphin.add(tail);
  addDolphinBend(dolphin);
  poseDolphin(dolphin, 1.25);
  return dolphin;
}
