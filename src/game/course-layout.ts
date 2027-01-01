import { polygonContact } from './hull-contact';
import type { Point, Obstacle, Gate } from './tracks';
import type { WaveZone } from './water';
import type { Current } from './current';
import type { RivalLane } from './rival-lanes';
export interface Landform {
  name: string;
  kind: 'island' | 'dock' | 'rock' | 'marsh';
  x: number;
  z: number;
  height: number;
  outline: Point[];
}
export interface CourseTurnSign {
  name: string;
  at: [number, number];
  /** Horizontal direction from the board toward approaching riders. */
  facing: [number, number];
  direction: 'left' | 'right';
  /** One arrow that turns back on itself, for a bend that sends riders back the way they came. */
  back?: boolean;
  baseHeight?: number;
  width?: number;
  height?: number;
}
/** Something solid across an opening, down to just below the surface: like a floe. */
export interface Sluice extends Point {
  /** The way through. It works from both sides. */
  tx: number;
  tz: number;
  width: number;
  thickness: number;
  /** Riders above this many meters pass over it. */
  height: number;
}
const island = (
  name: string,
  x: number,
  z: number,
  width: number,
  length: number,
  height = 5,
  kind: Landform['kind'] = 'island',
): Landform => ({
  name,
  kind,
  x,
  z,
  height,
  outline: Array.from({ length: 10 }, (_, i) => ({
    x: x + (Math.cos((i * Math.PI) / 5) * width) / 2,
    z: z + (Math.sin((i * Math.PI) / 5) * length) / 2,
  })),
});
const dock = (
  name: string,
  x: number,
  z: number,
  width: number,
  length: number,
  height = 3,
): Landform => ({
  name,
  kind: 'dock',
  x,
  z,
  height,
  outline: [
    { x: x - width / 2, z: z - length / 2 },
    { x: x + width / 2, z: z - length / 2 },
    { x: x + width / 2, z: z + length / 2 },
    { x: x - width / 2, z: z + length / 2 },
  ],
});
/** Sea ice: long sides, worn corners. Points on a convex curve, so any spacing keeps it convex. */
const floe = (
  name: string,
  x: number,
  z: number,
  width: number,
  length: number,
  height = 2.2,
  { square = 5, points = 16 } = {},
): Landform => ({
  name,
  kind: 'dock',
  x,
  z,
  height,
  outline: Array.from({ length: points }, (_, i) => {
    const angle = ((i + 0.28 * Math.sin(i * 2.4 + x)) / points) * Math.PI * 2,
      reach = (n: number) => Math.sign(n) * Math.abs(n) ** (2 / square);
    return {
      x: x + (reach(Math.cos(angle)) * width) / 2,
      z: z + (reach(Math.sin(angle)) * length) / 2,
    };
  }),
});
/** What is left of a floe on one side of the lead that a tunnel follows. */
const beside = (land: Landform, tunnel: Sluice, side: 1 | -1): Landform => {
  // Overlap a little, so no seam shows daylight.
  const inside = ({ x, z }: Point) =>
    side * ((z - tunnel.z) * tunnel.tx - (x - tunnel.x) * tunnel.tz) - tunnel.width / 2 + 0.2;
  const outline = land.outline.flatMap((a, i) => {
    const b = land.outline[(i + 1) % land.outline.length],
      [from, to] = [inside(a), inside(b)],
      kept = from >= 0 ? [a] : [];
    if (from >= 0 === to >= 0) return kept;
    const t = from / (from - to);
    return [...kept, { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }];
  });
  const middle = (axis: 'x' | 'z') => outline.reduce((sum, p) => sum + p[axis], 0) / outline.length;
  return { ...land, x: middle('x'), z: middle('z'), outline };
};
/** A low jump in front of an opening. A dive needs the height, and starts where this one lands. */
const kicker = ({ x, z, tx, tz, thickness }: Sluice): number[] => {
  // Far enough back that a fast rider still comes down in front of the opening.
  // It starts deep enough that no trough bares the front edge, which would stop a craft dead.
  const back = thickness / 2 + 50;
  return [x - tx * back, z - tz * back, tx, tz, 22, 4.5, 11, -2.6];
};
/** Lined up on the start gate, past the end of the floe that everyone else rides around. */
const TUNNEL: Sluice = {
  x: 60,
  z: 98,
  tx: -0.85,
  tz: -0.53,
  width: 16,
  thickness: 14,
  height: 3.4,
};
const HOME = floe('Home floe', 68, 98, 130, 11);
const zone = (
  name: string,
  x: number,
  z: number,
  tx: number,
  tz: number,
  length: number,
  width: number,
  shelter: number,
  swell: number,
  wavelength = 30,
  speed = 5,
): WaveZone => {
  const n = Math.hypot(tx, tz);
  return { name, x, z, tx: tx / n, tz: tz / n, length, width, shelter, swell, wavelength, speed };
};
/** Low ground between channels. Points run clockwise on the map and have to be convex. */
const marsh = (name: string, height: number, points: number[][]): Landform => {
  const outline = points.map(([x, z]) => ({ x, z })),
    middle = (axis: 'x' | 'z') => outline.reduce((sum, p) => sum + p[axis], 0) / outline.length;
  return { name, kind: 'marsh', x: middle('x'), z: middle('z'), height, outline };
};
/** A shore along one side of the water, seen on the right when going from the first end to the last. */
const bank = (
  name: string,
  [ax, az]: number[],
  [bx, bz]: number[],
  depth: number,
  bulge = 7,
  height = 3,
): Landform => {
  const span = Math.hypot(bx - ax, bz - az),
    [tx, tz] = [(bx - ax) / span, (bz - az) / span],
    // Out from the water edge is negative, inland is positive.
    at = (along: number, inland: number) => [
      ax + tx * along * span + tz * inland,
      az + tz * along * span - tx * inland,
    ],
    edge = [0, 0.09, 0.24, 0.42, 0.6, 0.78, 0.92, 1];
  return marsh(name, height, [
    ...[0.1, 0.3, 0.6, 0.88].map((t) => at(t, depth * (0.75 + 0.25 * Math.sin(Math.PI * t)))),
    ...edge.reverse().map((t) => at(t, -bulge * Math.sin(Math.PI * t) ** 0.8)),
  ]);
};
const stream = (name: string, width: number, speed: number, path: number[][]): Current => ({
  name,
  width,
  speed,
  path: path.map(([x, z]) => ({ x, z })),
});
export const COURSE_LAYOUTS = {
  palms: {
    turnSigns: [
      {
        name: 'Outer reef exit turn board',
        at: [332, 165],
        facing: [-0.1, -1],
        direction: 'right',
      },
    ],
    checkpoints: [
      { name: 'Start / finish', at: [0, 0], width: 40 },
      { name: 'Crescent turn', at: [105, -140], width: 48 },
      { name: 'Reef entrance', at: [270, 30], width: 64 },
      { name: 'Outer reef', at: [240, 165], width: 50 },
      { name: 'Lagoon turn', at: [27.5, 167.5], width: 48 },
    ],
    route: [
      [0, 0],
      [0, -70],
      [35, -130],
      [105, -140],
      // Finish the sweeping turn before entering the reef wave train.
      [153, -98],
      [185, -60],
      [220, -24],
      [250, 5],
      [273, 40],
      [283, 77],
      [283, 115],
      [264, 150],
      // Straight again well before the first of the two jumps.
      [230, 168],
      [190, 170],
      [150, 170],
      [95, 170],
      [27.5, 167.5],
      [0, 135],
      [0, 80],
      [0, 30],
    ],
    land: [
      {
        name: 'Crescent island',
        kind: 'island',
        x: 60,
        z: -40,
        height: 3.6,
        outline: [
          [13, -37],
          [18, -78],
          [58, -100],
          [94, -106],
          [119, -78],
          [112, -46],
          [92, -17],
          [64, 8],
          [25, 9],
        ].map(([x, z]) => ({ x, z })),
      },
      {
        name: 'Reef headland',
        kind: 'island',
        x: 235,
        z: -70,
        height: 3.1,
        // The southern tip supports the arch without closing its water approach.
        outline: [
          [210, -70],
          [215, -89],
          [227, -101],
          [243, -101],
          [255, -89],
          [266, -53],
          [266, -36],
          [256, -28],
          [227, -39],
          [214, -51],
        ].map(([x, z]) => ({ x, z })),
      },
      {
        name: 'Outer island',
        kind: 'island',
        x: 130,
        z: 82,
        height: 9,
        // The northern tip grounds the other arch support; keep the bank convex for collision.
        outline: [
          { x: 37.5, z: 75.0 },
          { x: 42.75, z: 38.26 },
          { x: 56.5, z: 15.56 },
          { x: 195, z: -2 },
          { x: 208, z: 0 },
          { x: 219, z: 16 },
          { x: 223.0, z: 92.5 },
          { x: 214.41, z: 126.3 },
          { x: 191.91, z: 147.19 },
          { x: 164.09, z: 147.19 },
          { x: 56.5, z: 134.44 },
          { x: 42.75, z: 111.74 },
        ],
      },
      island('West shore', -87.5, 77.5, 37.5, 80.0, 2.7),
      island('Lookout point', 290, -25, 50, 58, 3.4),
      island('Outer reef', 350, 75, 50, 125, 3.2),
      island('South sandbar', 112.5, 217.5, 135.0, 32.5, 1.8),
    ],
    zones: [
      zone('Start bay rollers', 0.0, -32.5, 0, 1, 125.0, 85.0, 0.35, 1.1, 26, 4),
      zone('Island lee', 97.5, -47.5, 0, 1, 100.0, 75.0, 0.8, 0),
      zone('Reef wave channel', 283, 76, -0.1, -Math.sqrt(0.99), 100, 110, 0.2, 2.7, 30, 5),
      zone('Jump straight', 142.5, 168.5, 1, 0, 210.0, 77.5, 0.88, 0),
      zone('Inner lagoon', -32.5, 77.5, 0, 1, 130.0, 95.0, 0.9, 0),
    ],
    rampCenters: [
      [194, 170],
      [105, 170],
      [-3, -27.5, 0, -1],
    ],
  },
  harbor: {
    turnSigns: [
      {
        name: 'Entrance channel turn board',
        at: [0, -135],
        facing: [0, 1],
        direction: 'right',
        baseHeight: 3,
      },
      {
        name: 'Inner basin left-turn board',
        at: [139.05, 60.65],
        facing: [0, -1],
        direction: 'left',
        baseHeight: 3,
        width: 34,
      },
      {
        name: 'Cargo terminal turn board',
        at: [232, 198],
        facing: [0, -1],
        direction: 'right',
        baseHeight: 3,
      },
    ],
    checkpoints: [
      { name: 'Start / finish', at: [0, 0], width: 24 },
      { name: 'Container turn', at: [148.5, -90], width: 44 },
      { name: 'Inner basin', at: [139, 14], width: 32, facePrevious: true },
      { name: 'Harbor mouth', at: [256.5, 78.75], width: 80 },
      { name: 'Cargo south passage', at: [207, 161], width: 100 },
      { name: 'Southwest basin', at: [50, 143], width: 52, facePrevious: true },
      { name: 'West breakwater', at: [-69.75, 63], width: 44 },
    ],
    route: [
      [0, 0],
      [0, -72],
      [38.25, -110.25],
      [103.5, -110.25],
      [148.5, -90],
      [157.5, -42.75],
      [128.25, -9],
      [157.5, 36],
      [220.5, 36],
      [256.5, 78.75],
      [256.5, 139.5],
      [189, 168.75],
      [112.5, 168.75],
      [72, 130.5],
      [27, 144],
      [-36, 126],
      [-69.75, 63],
      [-44, 40],
      [-20, 22],
      [0, 14],
    ],
    land: [
      dock('West entrance pier', -17.1, -38.25, 12.6, 65.25),
      // Adjoining convex sections form one dock without water gaps or overlapping top faces.
      dock('Central dock west', 43.7625, 7.3125, 65.925, 156.375),
      dock('Container quay', 74.25, -84.9375, 60.75, 28.125),
      dock('Central dock east', 98.1, 7.3125, 42.75, 156.375),
      dock('Cargo terminal', 193.5, 98.1, 69.75, 76.5),
      dock('South quay', 157.5, 209.25, 121.5, 33.75),
      dock('West breakwater', -96.75, 72, 15.75, 85.5),
      dock('Outer breakwater', 297, 105.75, 20.25, 135),
      // Close the false straight-ahead passage after the Inner basin checkpoint.
      dock('Inner basin cross-quay', 139.05, 73, 41.25, 26.3),
      dock('Finish approach divider', 12, 74, 60, 16, 6),
    ],
    zones: [
      zone('Entrance channel', 0, -31.5, 0, 1, 162, 76.5, 0.92, 0),
      zone('Working basin', 101.25, -58.5, 0, 1, 162, 139.5, 0.8, 0),
      zone('Harbor mouth', 254.25, 110.25, 0, -1, 119.25, 74.25, 0.1, 1.8, 27, 4),
      zone('South basin', 166.5, 167.4, 1, 0, 157.5, 72, 0.9, 0),
      zone('West basin', -31.5, 90, 0, 1, 126, 90, 0.85, 0),
    ],
    // Along the straight in the south basin, on its outside. It costs no time worth
    // mentioning, and a flip off it is a gain.
    rampCenters: [[156, 178.5, -1, 0, 16, 7, 10]],
  },
  storm: {
    turnSigns: [
      { name: 'West approach turn board', at: [-112, 126], facing: [0, -1], direction: 'left' },
      { name: 'East sweep turn board', at: [163, 171], facing: [-1, 0], direction: 'left' },
      { name: 'Signal approach turn board', at: [201, -122], facing: [0.1, 1], direction: 'left' },
      { name: 'Home sweep turn board', at: [-109, -150], facing: [1, 0], direction: 'left' },
    ],
    checkpoints: [
      { name: 'Start / finish', at: [-112, -45], width: 40 },
      { name: 'West approach', at: [-112, 35], width: 56, facePrevious: true },
      { name: 'Cross-swell reef', at: [32, 106], width: 56 },
      // Let the shore fit span the channel between the breakwater and offshore ridge.
      { name: 'East channel', at: [205, 35], width: 180 },
      { name: 'Signal east turn', at: [175, -79], width: 56, facePrevious: true },
      { name: 'Signal north turn', at: [68, -142], width: 56 },
    ],
    route: [
      [-112, -45],
      [-112, -5],
      [-112, 35],
      [-80, 55],
      [-25, 80],
      [32, 106],
      [85, 90],
      [140, 60],
      [205, 35],
      [194, -14],
      [175, -79],
      [123, -111],
      [68, -142],
      [8, -115],
      [-45, -98],
      [-88, -80],
      [-106, -67],
      [-112, -54],
    ],
    land: [
      island('Signal island', 85, -30, 120, 100, 14, 'rock'),
      island('East breakwater', 140.5, 20, 34, 46, 5, 'rock'),
      island('Cross-swell reef', 25, 170, 36, 30, 6, 'rock'),
      // Keep the first sector's sightline open across the inside of the sweep.
      island('Western reef', -15, 40, 32, 36, 6, 'rock'),
      island('South shelter', 92, 206, 106, 32, 9, 'rock'),
      island('Offshore ridge', 260, 40, 56, 148, 18, 'rock'),
      island('Western shore', -184, 50, 42, 120, 12, 'rock'),
    ],
    zones: [
      zone('Signal lee', -8, 6, 0, 1, 104, 72, 0.88, 0),
      zone('North swell', 104, -128, -1, 0, 144, 88, 0.3, 1.3, 37, 6),
      zone('Exposed east channel', 196, 42, 0, -1, 176, 72, 0.05, 1.8, 34, 6),
      zone('Cross-swell bend', 32, 91, -1, 0.35, 112, 80, 0.25, 1.1, 32, 5),
      zone('West wave train', -50, 70, 1, 0.45, 108, 66, 0.1, 1.4, 29, 5),
      zone('Departure lee', -112, -16, 0, 1, 180, 65, 0.9, 0),
    ],
    // Outside the home sweep, far enough from the big waves to line it up. It points at the finish.
    rampCenters: [[-30, -116, -0.9, 0.43, 16, 7, 10]],
  },
  spillway: {
    turnSigns: [
      { name: 'Dam turn board', at: [0, -486], facing: [0, 1], direction: 'right', height: 9 },
      {
        name: 'Powerhouse turn board',
        at: [150, 186],
        facing: [0, -1],
        direction: 'right',
        height: 9,
      },
    ],
    checkpoints: [
      { name: 'Start / finish', at: [0, 0], width: 46 },
      { name: 'Third step', at: [0, -320], width: 46 },
      // Between the end of the spill wall and the falls, so nobody turns early.
      { name: 'Reservoir turn', at: [75, -458], width: 56 },
      { name: 'Turbine pool', at: [182, -210], width: 56 },
      { name: 'Outflow', at: [150, -20], width: 46 },
      { name: 'Powerhouse turn', at: [98, 148], width: 56 },
      { name: 'Home wall', at: [3, 74], width: 46 },
    ],
    route: [
      [0, 0],
      [0, -100],
      [0, -210],
      [0, -320],
      [2, -385],
      [30, -440],
      [75, -458],
      [120, -440],
      [148, -385],
      [150, -320],
      [182, -250],
      [182, -170],
      [150, -100],
      [150, -20],
      [148, 40],
      [138, 92],
      [112, 138],
      [75, 158],
      [36, 142],
      [10, 106],
      [1, 60],
    ],
    land: [
      dock('Centre wall', 75, -42.5, 60, 125, 5),
      dock('Training wall', 75, 78, 10, 116, 5),
      dock('Turbine hall', 85, -270, 70, 170, 8),
      dock('Spill wall', 75, -391, 12, 74, 6),
      dock('West wall', -55, -154, 30, 612, 9),
      dock('East wall', 245, -154, 30, 612, 9),
      dock('Dam', 75, -515, 360, 30, 34),
      dock('Powerhouse', 75, 208, 300, 30, 9),
    ],
    zones: [
      zone('Steps', 0, -160, 0, -1, 420, 60, 0.92, 0),
      zone('Turbine pool', 178, -215, 0, 1, 150, 80, 0.1, 2.3),
      zone('Outflow', 150, -20, 0, 1, 150, 60, 0.9, 0),
      zone('Reservoir', 75, -430, 1, 0, 180, 70, 0.6, 0.4),
      // Three short trains at angles to each other, so the water heaves in lumps and not in rows.
      zone('Falls', 75, -492, 0, 1, 144, 330, 0, 0.76, 15.5, 6.2),
      zone('Falls, eastward', 75, -492, 0.83, 0.56, 330, 124, 0, 0.48, 13, 5.1),
      zone('Falls, westward', 75, -492, -0.74, 0.67, 330, 124, 0, 0.42, 17, 5.6),
      zone('Tailrace', 75, 110, 1, 0, 230, 150, 0.85, 0),
    ],
    // Slope sets the airtime: 1.1 s, 1.7 s and 2.1 s on the way up, then one more on the way back.
    rampCenters: [
      [0, -62, 0, -1, 24, 5.1, 12],
      [0, -150, 0, -1, 20, 6, 12],
      [0, -252, 0, -1, 18, 7.7, 12],
      [150, -62, 0, 1, 20, 7, 12],
    ],
  },
  floes: {
    turnSigns: [
      {
        name: 'First hairpin board',
        at: [6, -176],
        facing: [0, 1],
        direction: 'right',
        back: true,
      },
      {
        name: 'Second hairpin board',
        at: [70, 88],
        facing: [0, -1],
        direction: 'left',
        back: true,
        width: 18,
      },
      {
        name: 'Third hairpin board',
        at: [118, -176],
        facing: [0, 1],
        direction: 'right',
        back: true,
      },
      { name: 'Last corner board', at: [-32, 134], facing: [1, 0], direction: 'right' },
    ],
    checkpoints: [
      { name: 'Start / finish', at: [0, 0], width: 34 },
      { name: 'First hairpin', at: [28, -142], width: 40 },
      { name: 'Needle', at: [56, -40], width: 24 },
      { name: 'Second hairpin', at: [84, 58], width: 32 },
      { name: 'Third hairpin', at: [140, -142], width: 40 },
      { name: 'Open water', at: [256, 22], width: 50 },
      { name: 'Return', at: [150, 130], width: 50 },
    ],
    route: [
      [0, 0],
      [0, -70],
      [4, -120],
      [28, -142],
      [52, -120],
      [56, -70],
      [56, -10],
      [60, 38],
      [84, 58],
      [108, 38],
      [112, -10],
      [112, -70],
      [116, -120],
      [140, -142],
      [164, -120],
      [178, -76],
      [206, -36],
      [240, -10],
      [257, 24],
      [246, 60],
      [206, 98],
      [150, 131],
      [90, 141],
      [36, 138],
      [-6, 116],
      [-16, 82],
      [-6, 42],
    ],
    land: [
      floe('Floe one', 28, -55, 16, 120),
      floe('Floe two', 84, -34, 14, 126, 2.6),
      floe('Floe three', 141, -54, 14, 134),
      // Closes the water between the first and the third hairpin, so the only way on is back.
      floe('Ice wall', 84, -143, 16, 106, 5.6, { points: 18 }),
      floe('Glacier', 90, -226, 330, 80, 34, { square: 9, points: 28 }),
      floe('West berg', -66, -18, 58, 190, 13, { square: 2.6, points: 18 }),
      floe('East berg', 336, 20, 66, 160, 17, { square: 2.6, points: 16 }),
      // Joins the floes on both sides, so the hairpins and the last corner cannot be skipped.
      floe('Inner floe', 148, 57, 54, 98, 1.9, { square: 3 }),
      beside(HOME, TUNNEL, 1),
      beside({ ...HOME, name: 'Home floe east' }, TUNNEL, -1),
      floe('South pack', 120, 190, 290, 46, 2.1, { square: 6, points: 22 }),
    ],
    sluices: [TUNNEL],
    zones: [
      zone('Between the floes', 80, -50, 0, 1, 240, 190, 0.75, 0),
      // Both run the way the riders go, so a crest throws them straight ahead and they land on a slope.
      zone('Long swell', 212, -36, 0.62, 0.78, 150, 100, 0.6, 1.6, 42, 5),
      zone('Return swell', 198, 100, -0.81, 0.58, 140, 90, 0.6, 1.6, 42, 5),
      zone('Last corner', 50, 112, -1, 0, 190, 90, 0.8, 0),
    ],
    rampCenters: [kicker(TUNNEL)],
  },
  estuary: {
    turnSigns: [
      { name: 'River mouth turn board', at: [258, -388], facing: [-1, 0], direction: 'right' },
      { name: 'Creek turn board', at: [222, -146], facing: [0, -1], direction: 'right' },
      {
        name: 'Creek hairpin board',
        at: [77, -166],
        facing: [1, 0],
        direction: 'left',
        back: true,
      },
      { name: 'Creek bend board', at: [270, -4], facing: [-0.8, -1], direction: 'right' },
      { name: 'Home turn board', at: [90, 158], facing: [0.2, -1], direction: 'right' },
    ],
    checkpoints: [
      // Every gate reaches from bank to bank, so nobody slips past one by riding close to the shore.
      { name: 'Start / finish', at: [0, 0], width: 130 },
      // Takes in both openings of the bridge behind it.
      { name: 'Bridge', at: [8, -222], width: 130, facing: [0, -1] },
      { name: 'River mouth', at: [140, -393], width: 130 },
      { name: 'Creek mouth', at: [224, -226], width: 130 },
      { name: 'Creek hairpin', at: [121, -139], width: 130, facing: [0, 1] },
      { name: 'Creek bend', at: [238, -48], width: 130 },
      // Behind the spit, so the jump over it counts as much as the way around its end.
      { name: 'Reed spit', at: [115, 68], width: 130 },
    ],
    route: [
      [0, 0],
      [1, -110],
      [6, -200],
      [12, -262],
      [28, -318],
      [74, -368],
      [140, -393],
      [198, -368],
      [231, -314],
      [230, -258],
      [211, -206],
      [184, -184],
      [156, -175],
      [129, -160],
      [121, -139],
      [129, -117],
      [158, -100],
      [200, -94],
      [227, -79],
      [238, -48],
      [230, -12],
      [207, 26],
      [172, 60],
      [138, 60],
      [115, 68],
      [106, 92],
      [76, 112],
      [38, 102],
      [12, 62],
    ],
    land: [
      // The marsh in the middle comes in pieces, because every outline has to be convex.
      marsh('Salt marsh', 2.6, [
        [31, -250],
        [44, -305],
        [80, -350],
        [137, -371],
        [186, -350],
        [212, -306],
        [210, -256],
        [190, -214],
        [168, -203],
        [100, -200],
        [30, -200],
      ]),
      marsh('Creek wall', 2.6, [
        [30, -20],
        [29, -215],
        [70, -215],
        [88, -165],
        [88, -110],
        [70, -50],
        [50, -20],
      ]),
      marsh('Creek tongue', 2.2, [
        [142, -139],
        [150, -150],
        [170, -157],
        [214, -166],
        [282, -170],
        [282, -112],
        [246, -112],
        [200, -115],
        [168, -120],
        [150, -128],
      ]),
      marsh('Long meadow', 3, [
        [34, -77],
        [130, -76],
        [184, -66],
        [203, -52],
        [198, -38],
        [168, -26],
        [112, -16],
        [30, -16],
      ]),
      marsh('Home meadow', 2.6, [
        [30, -30],
        [104, -30],
        [98, 8],
        [88, 36],
        [72, 54],
        [50, 56],
        [36, 40],
      ]),
      marsh('Reed spit', 1.7, [
        [152, -34],
        [168, -34],
        [171, 2],
        [170, 24],
        [164, 37],
        [157, 31],
        [152, -2],
      ]),
      marsh('East marsh', 2.8, [
        [266, -126],
        [330, -126],
        [332, -52],
        [274, -52],
      ]),
      marsh('Egret marsh', 2.8, [
        [273, -62],
        [332, -62],
        [336, 60],
        [262, 60],
        [264, 0],
      ]),
      marsh('Heron marsh', 2.6, [
        [266, 26],
        [300, 150],
        [136, 150],
        [134, 112],
        [142, 102],
      ]),
      marsh('South bank', 2.6, [
        [-10, 150],
        [60, 146],
        [150, 146],
        [160, 200],
        [-20, 200],
      ]),
      marsh('Home bank', 2.6, [
        [-96, 58],
        [-44, 60],
        [-20, 112],
        [2, 162],
        [-70, 176],
      ]),
      bank('West bank', [-46, 70], [-50, -345], 46),
      bank('Lighthouse point', [30, -462], [215, -448], 44),
      bank('Sand spit', [268, -405], [278, -260], 60),
      bank('Heron bank', [262, -290], [262, -130], 78),
      dock('Pontoon', 62, 134, 60, 3, 0.8),
    ],
    zones: [
      // The ebb runs over a shoal here and stands up in waves that hardly move.
      zone('Tide race', -4, -140, 0, -1, 330, 110, 0.6, 1.7, 40, 1),
      zone('River mouth swell', 100, -372, 0.86, -0.51, 300, 190, 0.2, 2, 52, 8),
      zone('Sandbank', 230, -285, 0, 1, 200, 90, 0.6, 1.5, 38, 5),
      zone('Creek', 155, -138, 1, 0, 190, 120, 0.65, 0),
      // The flood pushes a bore up the creek, the way the riders go. It dies out before the bend,
      // so nobody is in the air where they have to turn.
      zone('Creek bore', 162, -100, 1, 0.05, 90, 60, 0.7, 1.1, 32, 5),
      zone('Meadow chop', 222, -6, -0.55, 0.83, 110, 70, 0.7, 0.7, 24, 4),
      zone('Home swell', 46, 100, -0.97, -0.25, 130, 80, 0.6, 1.5, 36, 5),
    ],
    // The ebb starts on the outside of the straight and swings to the inside of the bend after it.
    currents: [
      stream('Ebb', 28, 6, [
        [-18, -10],
        [-27, -90],
        [-28, -258],
        [-2, -320],
        [48, -362],
        [112, -386],
      ]),
      stream('Flood', 26, 5, [
        [128, -118],
        [158, -100],
        [200, -96],
      ]),
    ],
    lanes: [
      {
        // Out in the ebb, over the ramp and through the far opening of the bridge.
        gates: [1, 2],
        path: [
          [-18, -30],
          [-27, -90],
          [-28, -258],
          [-2, -320],
          [48, -362],
          [112, -386],
        ].map(([x, z]) => ({ x, z })),
      },
      {
        // Over the reed spit.
        gates: [6],
        path: [
          [238, -48],
          [224, -31],
          [206, -14],
          [190, 0],
          [150, 36],
          [115, 68],
        ].map(([x, z]) => ({ x, z })),
      },
    ],
    rampCenters: [
      // In the current, on the way to the far opening of the bridge.
      [-28, -165, 0, -1, 20, 7, 12],
      // Over the reed spit instead of around its end.
      [190, 0, -0.74, 0.673, 16, 5.6, 11],
    ],
  },
} satisfies Record<
  string,
  {
    route: number[][];
    checkpoints: {
      name: string;
      at: number[];
      width: number;
      facePrevious?: boolean;
      facing?: number[];
    }[];
    land: Landform[];
    zones: WaveZone[];
    /** x, z, then optional heading x and z, length, height and width. */
    /** x, z, heading x, heading z, then length, height, width and the height it starts from. */
    rampCenters: number[][];
    turnSigns: CourseTurnSign[];
    sluices?: Sluice[];
    currents?: Current[];
    lanes?: RivalLane[];
  }
>;

/** Stands in the water and splits the channel: the current runs on its left. */
export const BRIDGE_PIER: Obstacle = { x: -10.5, z: -262, radius: 4 };

/** Collision data exists before the renderer and matches the landmark's local placement. */
export function landmarkObstacles(id: string, gate: Gate): Obstacle[] {
  const at = (side: number, along: number, radius: number) => ({
    x: gate.x + gate.tz * side + gate.tx * along,
    z: gate.z - gate.tx * side + gate.tz * along,
    radius,
  });
  if (id === 'palms')
    return [
      ...[-37, 37].map((side) => at(side, 0, 6)),
      { x: 205, z: 52, radius: 1 },
      { x: 235, z: 52, radius: 1 },
    ];
  if (id === 'harbor') return Array.from({ length: 9 }, (_, i) => at(100, i * 10 - 40, 12));
  if (id === 'estuary') return [BRIDGE_PIER];
  return id === 'storm' ? [at(75, 0, 25)] : [];
}

/** Include the submerged shore slope and space for a buoy plus a passing hull. */
export function gatePointClear(x: number, z: number, land: Landform[]): boolean {
  const footprint = [
    { x: x - 3, z: z - 3 },
    { x: x + 3, z: z - 3 },
    { x: x + 3, z: z + 3 },
    { x: x - 3, z: z + 3 },
  ];
  return land.every((form) => {
    // Quays stand upright and marshes end in a low lip. Beaches and rocks reach out under water.
    const reach = form.kind === 'dock' || form.kind === 'marsh' ? 1 : 1.08;
    return !polygonContact(
      footprint,
      form.outline.map((p) => ({
        x: form.x + (p.x - form.x) * reach,
        z: form.z + (p.z - form.z) * reach,
      })),
    );
  });
}
export function fitGateToShore(gate: Gate, land: Landform[]): Gate {
  const reach = (side: number) => {
    let safe = 0;
    for (let offset = 0.5; offset <= gate.width / 2; offset += 0.5) {
      if (!gatePointClear(gate.x - gate.tz * offset * side, gate.z + gate.tx * offset * side, land))
        break;
      safe = offset;
    }
    return safe;
  };
  const left = reach(-1),
    right = reach(1),
    shift = (right - left) / 2;
  return { ...gate, x: gate.x - gate.tz * shift, z: gate.z + gate.tx * shift, width: left + right };
}
