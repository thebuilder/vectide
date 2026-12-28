import { clamp } from './math';

/** Seconds from START to the countdown. */
export const FLYOVER = 7;
/** With reduced motion there is one still picture, and then the grid. */
export const STILL = 2.8;
/** When the second view of the course starts, and when the camera goes to the grid. */
const SECOND = 2.6,
  GRID = 4.7;

type Vec = [x: number, y: number, z: number];
/** A slow move between two camera positions. Meters, in the world. */
interface Move {
  from: Vec;
  to: Vec;
  look: Vec;
  /** Where the camera looks at the end, if it does not stay on one thing. */
  lookTo?: Vec;
  fov: number;
}
interface Pose {
  position: { x: number; y: number; z: number };
  target: { x: number; y: number; z: number };
  fov: number;
}

/** Two views for each course: its showpiece first, then a stretch of water you are about to ride. */
export const FLYOVERS: Record<string, [Move, Move]> = {
  palms: [
    { from: [-6, 9, -152], to: [24, 4, -140], look: [200, 14, -86], fov: 46 },
    { from: [282, 34, 214], to: [246, 18, 206], look: [120, 0, 150], fov: 50 },
  ],
  harbor: [
    { from: [-44, 4, 34], to: [-30, 7, 26], look: [14, 22, -64], fov: 56 },
    { from: [214, 40, -70], to: [190, 26, -44], look: [130, 0, 40], fov: 52 },
  ],
  storm: [
    { from: [-138, 3, -36], to: [-128, 4.5, -16], look: [-60, 24, 120], fov: 54 },
    { from: [166, 21, 76], to: [172, 13, 62], look: [196, 2, -60], fov: 52 },
  ],
  spillway: [
    { from: [-20, 16, -250], to: [-6, 7, -320], look: [70, 20, -480], fov: 50 },
    { from: [214, 46, -150], to: [196, 30, -110], look: [150, 0, 20], fov: 52 },
  ],
  floes: [
    { from: [-26, 4, -84], to: [6, 6, -100], look: [64, 24, -196], fov: 54 },
    { from: [262, 13, 28], to: [246, 7, 62], look: [120, 6, 116], fov: 52 },
  ],
  estuary: [
    { from: [-34, 7, -62], to: [-22, 4, -96], look: [0, 26, -226], fov: 54 },
    { from: [262, 38, -238], to: [246, 24, -206], look: [130, 0, -140], fov: 52 },
  ],
};

const ease = (t: number) => t * t * (3 - 2 * t);
const mix = (a: Vec, b: Vec, t: number): Vec => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
/** Points on the way down the grid: meters ahead of the rider, up, and to the side. */
const DOLLY: Vec[] = [
  [30, 2.2, 12],
  [15, 2.8, 12.5],
  [-3, 3.6, 10],
];

/**
 * Where the camera is, this long after START. The last shot ends on `ride`, the camera behind the
 * rider, so the countdown carries on from there without a jump.
 */
export function flyoverPose(
  id: string,
  time: number,
  rider: { x: number; z: number; yaw: number },
  ride: Pose,
  aspect: number,
  reducedMotion = false,
): Pose & { shot: 0 | 1 | 2 } {
  const moves = FLYOVERS[id];
  if (!moves || (reducedMotion && time >= STILL)) return { ...ride, shot: 2 };
  const point = ([x, y, z]: Vec) => ({ x, y, z });
  if (reducedMotion || time < GRID) {
    const shot = !reducedMotion && time >= SECOND ? 1 : 0,
      { from, to, look, lookTo = look, fov } = moves[shot],
      t = reducedMotion
        ? 0.6
        : clamp(shot ? (time - SECOND) / (GRID - SECOND) : time / SECOND, 0, 1),
      // It drifts on until the cut, only a little slower.
      at = Math.sin((t * Math.PI) / 2) * 0.4 + t * 0.6;
    // Upright phones see a narrow slice, so they get a wider lens.
    const wide = Math.atan(Math.tan((fov * Math.PI) / 360) * clamp(1.15 / aspect, 1, 1.7));
    return {
      position: point(mix(from, to, at)),
      target: point(mix(look, lookTo, at)),
      fov: (wide * 360) / Math.PI,
      shot,
    };
  }
  const t = ease(clamp((time - GRID) / (FLYOVER - GRID), 0, 1)),
    [sin, cos] = [Math.sin(rider.yaw), Math.cos(rider.yaw)];
  const local = ([ahead, up, side]: Vec): Vec => [
    rider.x + sin * ahead + cos * side,
    up,
    rider.z + cos * ahead - sin * side,
  ];
  const [a, b, c] = DOLLY.map(local),
    end: Vec = [ride.position.x, ride.position.y, ride.position.z],
    s = 1 - t;
  const curve = ([0, 1, 2] as const).map(
    (i) => s ** 3 * a[i] + 3 * s * s * t * b[i] + 3 * s * t * t * c[i] + t ** 3 * end[i],
  );
  return {
    position: point(curve as Vec),
    target: point(mix(local([14, 1.2, 0]), [ride.target.x, ride.target.y, ride.target.z], ease(t))),
    fov: 50 + (ride.fov - 50) * t,
    shot: 2,
  };
}
