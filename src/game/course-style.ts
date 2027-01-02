import type { Point } from './tracks';

/** Everything about a course besides its map: light, scenery, music, pickups and records. */
/** Where the orcas swim, and the share of the lap that calls them. */
export interface OrcaPlace {
  name: string;
  cue: number;
  from: Point;
  to: Point;
}
export interface CourseStyle {
  /** Glow around the sun or moon, its face, and the light it leaves on the water. */
  corona: string;
  disc: string;
  sunlight: string;
  /** No sun or moon in the sky, so nothing outshines the aurora. */
  dark?: boolean;
  /** The sun is up: no stars, bright flat clouds, and water that reflects a lighter sky. */
  day?: boolean;
  /** Color of the light on craft and scenery, for a course without a warm sun. */
  keyLight?: string;
  /** Second color of the music trace on the horizon. */
  echo: string;
  /** How many mountains or towers stand on the horizon. */
  skyline: number;
  /** Color of the mountains. Without one the skyline is a city. */
  ridge?: number;
  /** What the walls and islands are made of. */
  docks: 'cargo' | 'concrete' | 'ice' | 'marsh';
  rain: boolean;
  showpieces: (
    | 'dolphins'
    | 'dragon'
    | 'boat'
    | 'waterspout'
    | 'lightning'
    | 'dam'
    | 'glacier'
    | 'aurora'
    | 'orcas'
    | 'starlings'
  )[];
  song: { name: string; url: string };
  /** Laps in a race, so every race takes about as long. */
  laps: number;
  /** Pickup rows as fractions of the lap, how many lanes each has, and the meters between them. */
  pickups: {
    rows: number[];
    lanes: number;
    spacing: number;
    wideRows: number[];
    /** Rows with open water in the middle and two crates on each side, so riders have to pick one. */
    splitRows?: number[];
    /** Channels so narrow that a rival who leaves the line for a crate ends up against a wall. */
    keepLine?: boolean;
  };
  /** Stretches of the lap with room for dolphins beside a rider. They meet you in one of them. */
  wildlife: [from: number, to: number][];
  /** They use another one every lap. */
  orcas?: OrcaPlace[];
  /** Share of the lap where the landmark stands. */
  landmark: number;
  /** A change that makes laps faster or slower starts new records for that course. */
  records: string;
}
/** Also used by the riding school and the free ride arena, which have no style of their own. */
const PORT: CourseStyle = {
  corona: '#f447d6',
  disc: '#ffa6ed',
  sunlight: '#f675df',
  echo: '#50dfff',
  skyline: 22,
  docks: 'cargo',
  rain: false,
  showpieces: ['dragon'],
  song: { name: 'Neon Slipway', url: '/music/apex-runner.mp3' },
  laps: 3,
  pickups: { rows: [0.13, 0.3, 0.5, 0.71, 0.96], lanes: 3, spacing: 5, wideRows: [2] },
  wildlife: [],
  landmark: 0.46,
  records: 'v21',
};
const STYLES: Record<string, CourseStyle> = {
  palms: {
    ...PORT,
    corona: '#ff7042',
    disc: '#ffce67',
    sunlight: '#ff8b52',
    echo: '#ff668b',
    skyline: 5,
    ridge: 0x48273f,
    showpieces: ['dolphins'],
    song: { name: 'Sapphire Wake', url: '/music/sapphire-wake.mp3' },
    pickups: {
      rows: [0.123, 0.245, 0.4, 0.572, 0.921],
      lanes: 5,
      spacing: 5,
      wideRows: [],
      splitRows: [2],
    },
    wildlife: [
      [0.18, 0.31],
      [0.5, 0.58],
      [0.82, 0.95],
    ],
    landmark: 0.3927,
    records: 'v17',
  },
  harbor: PORT,
  storm: {
    ...PORT,
    corona: '#87caff',
    disc: '#c1eaff',
    sunlight: '#95ceff',
    skyline: 8,
    ridge: 0x243b55,
    rain: true,
    showpieces: ['boat', 'waterspout', 'lightning'],
    song: { name: 'Gale Warning', url: '/music/gale-warning.mp3' },
    pickups: {
      rows: [0.066, 0.235, 0.405, 0.565, 0.735],
      lanes: 3,
      spacing: 5,
      wideRows: [0, 1, 2, 3, 4],
    },
    records: 'v22',
  },
  spillway: {
    ...PORT,
    // A pale moon, so the lamps are the only warm light.
    corona: '#7d93c4',
    disc: '#f0f3ff',
    sunlight: '#b9c8ec',
    echo: '#ff9a45',
    skyline: 11,
    ridge: 0x2a2a30,
    docks: 'concrete',
    showpieces: ['dam'],
    song: { name: 'Head of Water', url: '/music/head-of-water.mp3' },
    pickups: {
      rows: [0.26, 0.475, 0.61, 0.765, 0.9],
      lanes: 3,
      spacing: 5,
      wideRows: [0, 1, 2, 3, 4],
    },
    records: 'v6',
  },
  floes: {
    ...PORT,
    corona: '#3f8f8c',
    dark: true,
    keyLight: '#6a9d97',
    echo: '#b48cff',
    skyline: 13,
    ridge: 0x5c7488,
    docks: 'ice',
    showpieces: ['glacier', 'aurora', 'orcas'],
    // Open water right in front of the riders, a good 25 m from the nearest wall of ice. All of it
    // lies before the fork at the tunnel, so nobody misses them.
    orcas: [
      {
        name: 'In the corner before the first hairpin',
        cue: 0.03,
        from: { x: -19, z: -130 },
        to: { x: 2, z: -151 },
      },
      {
        name: 'In the lagoon before the second hairpin',
        cue: 0.21,
        from: { x: 37, z: 45 },
        to: { x: 58, z: 66 },
      },
      {
        name: 'On the open sea before the turn home',
        cue: 0.62,
        from: { x: 261, z: 87 },
        to: { x: 233, z: 98 },
      },
    ],
    song: { name: 'Blue Lead', url: '/music/blue-lead.mp3' },
    pickups: {
      rows: [0.06, 0.24, 0.39, 0.57, 0.9],
      lanes: 3,
      spacing: 5,
      wideRows: [3, 4],
      keepLine: true,
    },
    records: 'v6',
  },
  estuary: {
    ...PORT,
    corona: '#ff7a3d',
    disc: '#ffe08a',
    sunlight: '#ffb25e',
    day: true,
    keyLight: '#ffb27a',
    echo: '#ff7a6b',
    skyline: 15,
    ridge: 0x2b3a5c,
    docks: 'marsh',
    showpieces: ['starlings'],
    song: { name: 'Undertow', url: '/music/undertow.mp3' },
    laps: 3,
    pickups: { rows: [0.08, 0.28, 0.45, 0.62, 0.79], lanes: 3, spacing: 5, wideRows: [] },
    records: 'v8',
  },
  school: {
    ...PORT,
    skyline: 8,
    ridge: 0x243b55,
    showpieces: [],
    // One row on the start straight and one after the ramp.
    pickups: { rows: [0.1, 0.72], lanes: 5, spacing: 5, wideRows: [] },
  },
  practice: { ...PORT, skyline: 8, ridge: 0x243b55, showpieces: [] },
};
export const courseStyle = (id: string): CourseStyle => STYLES[id] ?? PORT;
/** How far each crate of a row stands from the middle of the route, in lanes. */
export function rowLanes({ lanes, splitRows }: CourseStyle['pickups'], row: number): number[] {
  if (splitRows?.includes(row)) return [-2.8, -1.8, 1.8, 2.8];
  return Array.from({ length: lanes }, (_, lane) => lane - (lanes - 1) / 2);
}
/** Lengths a set of pickups can have, which is all an online guest needs to check. */
export const PICKUP_COUNTS = [
  ...new Set([
    0,
    ...Object.values(STYLES).map(({ pickups: p }) =>
      p.rows.reduce((sum, _, row) => sum + rowLanes(p, row).length, 0),
    ),
  ]),
];
