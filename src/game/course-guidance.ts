import * as T from 'three';
import type { CourseTurnSign } from './course-layout';
import { batchStatic } from './batch';
import { box, glowing } from './geometry';
import { nearestOnLeg, type Track } from './tracks';

/** How much of the course before its bend a sign is up for, and how soon after it goes down. */
const UP_BEFORE = 280,
  UP_AFTER = 12,
  /** Far enough down to be out of sight, and the seconds it takes. */
  SUNK = 14,
  RISE = 0.9;
/** Signs are there to be noticed, not to take over the view. */
const SCALE = 0.74;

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
  arrow.position.set(0, height, 0.35);
  // Wide boards are read from far away, so the arrow fills more of the width.
  arrow.scale.set(1.5 * SCALE, SCALE, 1);
  return arrow;
}

export function createTurnBoard(definition: CourseTurnSign): T.Group {
  const board = new T.Group();
  board.name = definition.name;
  const width = (definition.width ?? 24) * SCALE;
  const height = definition.height ?? 5;
  const base = definition.baseHeight ?? 3;
  const foot = -4 - base;
  for (const x of [-width * 0.35, width * 0.35])
    box(board, 0.45, height - foot, 0.45, x, (height + foot) / 2, 0, 0x597477);
  box(board, width, 7 * SCALE, 0.6, 0, height, 0, 0x8a6a3c);
  const material = glowing(0xd9a04c, 0.55);
  material.toneMapped = false;
  if (definition.back) {
    board.add(backArrow(height, definition.direction === 'right' ? 1 : -1, material));
    return place(board, definition, base);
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
    arrow.position.set(x, height, 0.35);
    arrow.scale.setScalar(SCALE);
    board.add(arrow);
  }
  return place(board, definition, base);
}
/** Merged while it still stands at the origin, so a sign costs only a few draw calls. */
function place(board: T.Group, { at, facing }: CourseTurnSign, base: number) {
  batchStatic(board, []);
  board.position.set(at[0], base, at[1]);
  board.rotation.y = Math.atan2(...facing);
  return board;
}

/**
 * Each sign is up only for riders on the way to its own bend. Where the course folds back on
 * itself, the signs of another leg would be in plain view and could point the wrong way.
 */
export function addCourseGuidance(parent: T.Group, track: Track) {
  const signs = (track.practiceRadius ? [] : (track.turnSigns ?? [])).map((sign) => {
    const board = createTurnBoard(sign);
    parent.add(board);
    return { board, base: board.position.y, at: signPoint(sign, track), up: 1 };
  });
  const { points, length } = track,
    metre = points.length / length;
  let last = -Infinity;
  return {
    /** These move, so they stay out of the merged scenery. */
    boards: signs.map((sign) => sign.board),
    update(t: number, rider: { x: number; z: number; nextGate: number }, reducedMotion = false) {
      if (!signs.length) return;
      const dt = t - last,
        here = nearestOnLeg(track, rider, rider.nextGate);
      last = t;
      for (const sign of signs) {
        const past = (((here - sign.at) / metre + length * 1.5) % length) - length / 2,
          goal = past < UP_AFTER && past > -UP_BEFORE ? 1 : 0,
          step = reducedMotion || dt < 0 || dt > 1 ? 1 : dt / RISE;
        sign.up += T.MathUtils.clamp(goal - sign.up, -step, step);
        sign.board.visible = sign.up > 0;
        sign.board.position.y = sign.base - SUNK * (1 - T.MathUtils.smoothstep(sign.up, 0, 1));
      }
    },
  };
}
