import { polygonContact } from './hull-contact';
import type { Point, Obstacle, Gate } from './tracks';
import type { WaveZone } from './water';
export interface Landform {
  name: string;
  kind: 'island' | 'dock' | 'rock';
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
  baseHeight?: number;
  width?: number;
  height?: number;
}
/** A steel gate hanging across an opening, down to just below the surface. */
export interface Sluice extends Point {
  /** The way through. It works from both sides. */
  tx: number;
  tz: number;
  width: number;
  thickness: number;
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
      { name: 'Outer reef', at: [218, 155], width: 64 },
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
      [282, 77],
      [278, 110],
      [227.5, 150],
      [165, 170],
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
      zone('Reef wave channel', 283, 80, -0.1, -Math.sqrt(0.99), 110, 110, 0.2, 2.7, 30, 5),
      zone('Jump straight', 142.5, 168.5, 1, 0, 210.0, 77.5, 0.88, 0),
      zone('Inner lagoon', -32.5, 77.5, 0, 1, 130.0, 95.0, 0.9, 0),
    ],
    rampCenters: [
      [205, 170],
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
      { name: 'Cargo south passage', at: [175, 170], width: 100 },
      { name: 'Southwest basin', at: [50, 143], width: 44, facePrevious: true },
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
    // Inside the bend, 11 m off the racing line. It costs about a second, less with a clean landing boost.
    rampCenters: [[-44, 102, -0.5, -0.866, 16, 7, 10]],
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
      { name: 'Cross-swell reef', at: [32, 106], width: 40 },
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
      [-52, -83],
      [-95, -60],
      [-112, -60],
    ],
    land: [
      island('Signal island', 85, -30, 120, 100, 14, 'rock'),
      island('East breakwater', 142, 20, 34, 46, 5, 'rock'),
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
    // Inside the home sweep, with calm water beside it for anyone who rides past.
    rampCenters: [[4, -102, -0.848, 0.53, 16, 7, 10]],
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
      { name: 'Reservoir turn', at: [105, -445], width: 52 },
      { name: 'Turbine pool', at: [182, -210], width: 56 },
      { name: 'Outflow', at: [150, -20], width: 46 },
      // Past the training wall, so the way under the sluice and the way around it both count.
      { name: 'Powerhouse turn', at: [3, 80], width: 46 },
    ],
    route: [
      [0, 0],
      [0, -100],
      [0, -210],
      [0, -320],
      [0, -385],
      [38, -440],
      [105, -445],
      [150, -395],
      [150, -320],
      [182, -250],
      [182, -170],
      [150, -100],
      [150, -20],
      [150, 50],
      [150, 88],
      [122, 144],
      [75, 160],
      [28, 144],
      [4, 100],
      [0, 45],
    ],
    land: [
      dock('Centre wall', 75, -42.5, 60, 125, 5),
      dock('Training wall north', 75, 59, 10, 78, 5),
      dock('Training wall south', 75, 122, 10, 16, 5),
      dock('Turbine hall', 85, -270, 70, 170, 8),
      dock('West wall', -55, -154, 30, 612, 9),
      dock('East wall', 245, -154, 30, 612, 9),
      dock('Dam', 75, -515, 360, 30, 34),
      dock('Powerhouse', 75, 208, 300, 30, 9),
    ],
    sluices: [{ x: 75, z: 106, tx: -1, tz: 0, width: 16, thickness: 5 }],
    zones: [
      zone('Steps', 0, -160, 0, -1, 420, 60, 0.92, 0),
      zone('Turbine pool', 178, -215, 0, 1, 150, 80, 0.1, 2.3),
      zone('Outflow', 150, -20, 0, 1, 150, 60, 0.9, 0),
      zone('Reservoir', 75, -430, 1, 0, 180, 70, 0.6, 0.4),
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
} satisfies Record<
  string,
  {
    route: number[][];
    checkpoints: { name: string; at: number[]; width: number; facePrevious?: boolean }[];
    land: Landform[];
    zones: WaveZone[];
    /** x, z, then optional heading x and z, length, height and width. */
    rampCenters: number[][];
    turnSigns: CourseTurnSign[];
    sluices?: Sluice[];
  }
>;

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
  return land.every(
    (form) =>
      !polygonContact(
        footprint,
        form.outline.map((p) => ({
          x: form.x + (p.x - form.x) * (form.kind === 'dock' ? 1 : 1.08),
          z: form.z + (p.z - form.z) * (form.kind === 'dock' ? 1 : 1.08),
        })),
      ),
  );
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
