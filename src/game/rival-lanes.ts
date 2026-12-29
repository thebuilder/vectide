import type { Difficulty, Racer } from './physics';
import type { Point } from './tracks';

/** Another way along a part of the lap, for rivals who leave the usual line. */
export interface RivalLane {
  /** The gates it leads to. */
  gates: number[];
  path: Point[];
}

/** Rivals take turns: about two of the five on Normal and half of them on Expert, by lap. */
export function laneFor(
  r: Racer,
  lanes: readonly RivalLane[] | undefined,
  difficulty: Difficulty,
): RivalLane | undefined {
  if (!lanes || difficulty === 'easy' || (r.id + r.lap) % (difficulty === 'expert' ? 2 : 3)) return;
  return lanes.find((lane) => lane.gates.includes(r.nextGate));
}

/** The point `ahead` meters further along the lane, or nothing once the lane has ended. */
export function lanePoint({ path }: RivalLane, r: Point, ahead: number): Point | undefined {
  let nearest = Infinity,
    leg = 0,
    along = 0;
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i],
      dx = path[i + 1].x - a.x,
      dz = path[i + 1].z - a.z,
      span = Math.hypot(dx, dz),
      t = Math.max(0, Math.min(1, ((r.x - a.x) * dx + (r.z - a.z) * dz) / span ** 2)),
      away = Math.hypot(r.x - a.x - dx * t, r.z - a.z - dz * t);
    if (away < nearest) [nearest, leg, along] = [away, i, t * span];
  }
  for (let left = along + ahead; leg < path.length - 1; leg++) {
    const a = path[leg],
      b = path[leg + 1],
      span = Math.hypot(b.x - a.x, b.z - a.z);
    if (left <= span)
      return { x: a.x + ((b.x - a.x) * left) / span, z: a.z + ((b.z - a.z) * left) / span };
    left -= span;
  }
}
