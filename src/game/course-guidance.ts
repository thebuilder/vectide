import * as T from 'three';
import type { CourseTurnSign } from './course-layout';
import { box, glowing } from './geometry';
import { nearestOnLeg, type Track } from './tracks';

const ARROWS = 'Arrows';
/** How much of the course before its bend a sign is lit for, and how soon after it goes dark. */
const LIT_BEFORE = 280,
  LIT_AFTER = 12;

/** The last point of the course where a rider still has the sign ahead, facing them. */
export function signPoint(sign: CourseTurnSign, track: Track): number {
  const { points } = track,
    [fx, fz] = sign.facing,
    facing = Math.hypot(fx, fz);
  let best = 0,
    closest = Infinity;
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length],
      step = Math.hypot(q.x - p.x, q.z - p.z) || 1,
      [x, z] = [sign.at[0] - p.x, sign.at[1] - p.z],
      away = Math.hypot(x, z) || 1,
      ahead = (x * (q.x - p.x) + z * (q.z - p.z)) / (away * step),
      seen = -(x * fx + z * fz) / (away * facing);
    if (ahead > 0.6 && seen > 0.6 && away < closest) [closest, best] = [away, i];
  });
  return best;
}

/** A lane that goes up, around and back down on the side of the turn. */
function backArrow(height: number, side: number, material: T.Material) {
  const wide = 0.62,
    radius = 1.75,
    top = 0.75,
    shape = new T.Shape();
  shape.moveTo(-radius - wide, -2.7);
  shape.lineTo(-radius - wide, top);
  shape.absarc(0, top, radius + wide, Math.PI, 0, true);
  shape.lineTo(radius + wide, -0.6);
  shape.lineTo(radius + 1.75, -0.6);
  shape.lineTo(radius, -2.9);
  shape.lineTo(radius - 1.75, -0.6);
  shape.lineTo(radius - wide, -0.6);
  shape.lineTo(radius - wide, top);
  shape.absarc(0, top, radius - wide, 0, Math.PI, false);
  shape.lineTo(-radius + wide, -2.7);
  shape.closePath();
  // Scaling by -1 would turn the face away, so the left version is mirrored point by point.
  const geometry = new T.ShapeGeometry(shape, 12),
    at = geometry.getAttribute('position');
  if (side < 0) {
    for (let i = 0; i < at.count; i++) at.setX(i, -at.getX(i));
    geometry.index!.array.reverse();
    geometry.computeVertexNormals();
  }
  const arrow = new T.Mesh(geometry, material);
  arrow.position.set(0, height, 0.45);
  // Wide boards are read from far away, so the arrow fills more of the width.
  arrow.scale.set(1.7, 1.05, 1);
  return arrow;
}

export function createTurnBoard(definition: CourseTurnSign): T.Group {
  const board = new T.Group();
  board.name = definition.name;
  board.position.set(definition.at[0], definition.baseHeight ?? 3, definition.at[1]);
  board.rotation.y = Math.atan2(...definition.facing);
  const width = definition.width ?? 24;
  const height = definition.height ?? 5;
  const foot = -4 - board.position.y;
  for (const x of [-width * 0.35, width * 0.35])
    box(board, 0.55, height - foot, 0.55, x, (height + foot) / 2, 0, 0x597477);
  box(board, width, 7, 0.8, 0, height, 0, 0xffbc57);
  const material = glowing(0xffbc57, 1);
  material.toneMapped = false;
  // Kept together, so the sign can be switched off without the board disappearing.
  const arrows = new T.Group();
  arrows.name = ARROWS;
  board.add(arrows);
  if (definition.back) {
    arrows.add(backArrow(height, definition.direction === 'right' ? 1 : -1, material));
    return board;
  }
  const shape = new T.Shape();
  const direction = definition.direction === 'right' ? 1 : -1;
  const points = [
    [-2, -2.4],
    [-0.2, -2.4],
    [2.4, 0],
    [-0.2, 2.4],
    [-2, 2.4],
    [0.6, 0],
  ];
  shape.moveTo(points[0][0] * direction, points[0][1]);
  for (const [x, y] of points.slice(1)) shape.lineTo(x * direction, y);
  shape.closePath();
  for (const x of [-width * 0.29, 0, width * 0.29]) {
    const arrow = new T.Mesh(new T.ShapeGeometry(shape), material);
    arrow.position.set(x, height, 0.45);
    arrows.add(arrow);
  }
  return board;
}

/**
 * Each sign is lit only for riders on the way to its own bend. Where the course folds back on
 * itself, the signs of another leg are in plain view and can point the wrong way.
 */
export function addCourseGuidance(parent: T.Group, track: Track) {
  const signs = (track.practiceRadius ? [] : (track.turnSigns ?? [])).map((sign) => {
    const board = createTurnBoard(sign);
    parent.add(board);
    return { arrows: board.getObjectByName(ARROWS)!, at: signPoint(sign, track) };
  });
  const { points, length } = track,
    metre = points.length / length;
  return {
    /** What must stay out of the merged scenery, because it switches on and off. */
    lights: signs.map((sign) => sign.arrows),
    update(rider: { x: number; z: number; nextGate: number }) {
      if (!signs.length) return;
      const here = nearestOnLeg(track, rider, rider.nextGate);
      for (const { arrows, at } of signs) {
        const past = (((here - at) / metre + length * 1.5) % length) - length / 2;
        arrows.visible = past < LIT_AFTER && past > -LIT_BEFORE;
      }
    },
  };
}
