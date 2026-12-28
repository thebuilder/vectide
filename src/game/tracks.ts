import {
  COURSE_LAYOUTS,
  fitGateToShore,
  landmarkObstacles,
  type CourseTurnSign,
  type Landform,
  type Sluice,
} from './course-layout';
import type { WaveZone } from './water';
import type { Current } from './current';
import type { RivalLane } from './rival-lanes';
import { courseStyle } from './course-style';
import { CatmullRomCurve3, Vector3 } from 'three';
import { createShoreField, type ShoreField } from './shore';

export interface Point {
  x: number;
  z: number;
}
export interface Gate extends Point {
  name?: string;
  routeIndex?: number;
  tx: number;
  tz: number;
  width: number;
}
export interface Ramp extends Gate {
  baseHeight: number;
  length: number;
  height: number;
  targetGate?: number;
}
export interface Obstacle extends Point {
  radius: number;
}
export interface Track {
  id: string;
  practiceRadius?: number;
  name: string;
  subtitle: string;
  description: string;
  accent: string;
  sky: string;
  horizon: string;
  water: string;
  wave: number;
  shore?: ShoreField;
  waveZones?: WaveZone[];
  points: Point[];
  gates: Gate[];
  landmark: Gate;
  ramps: Ramp[];
  obstacles: Obstacle[];
  land: Landform[];
  /** Low gates that only a diving craft fits under. */
  sluices?: Sluice[];
  /** Moving water that carries a craft along. */
  currents?: Current[];
  /** Other ways that some rivals take. */
  lanes?: RivalLane[];
  length: number;
  turnSigns?: CourseTurnSign[];
}
const definitions = [
  {
    id: 'palms',
    name: 'PALM CIRCUIT',
    subtitle: 'The golden hour',
    description:
      'Carve around palm islands, ride the reef swell, and link two jumps above a sheltered lagoon.',
    accent: '#86fadd',
    sky: '#080a20',
    horizon: '#812b48',
    water: '#073438',
    wave: 0.8,
  },
  {
    id: 'harbor',
    name: 'PORT AFTERDARK',
    subtitle: 'Between the iron giants',
    description:
      'Thread the docks, cross the harbor swell, and carve through sheltered basins beneath violet city lights.',
    accent: '#b890ff',
    sky: '#07081d',
    horizon: '#402465',
    water: '#151f3e',
    wave: 0.95,
  },
  {
    id: 'storm',
    name: 'STORM SIGNAL',
    subtitle: 'Out past the breakwater',
    description:
      'Run counterclockwise through the west wave train, weave across open water, and sweep home through heavy swell.',
    accent: '#ffbc57',
    sky: '#080f20',
    horizon: '#344c67',
    water: '#0a2839',
    wave: 1.25,
  },
  {
    id: 'spillway',
    name: 'SPILLWAY',
    subtitle: 'Under the big dam',
    description:
      'Three jumps, each longer than the last, straight at a floodlit dam. Then through the boil below the turbines, and home around the training wall.',
    accent: '#5cc4ff',
    sky: '#05080f',
    horizon: '#4d3021',
    water: '#0b2a2e',
    wave: 0.8,
  },
  {
    id: 'floes',
    name: 'ICE FLOES',
    subtitle: 'At the foot of the glacier',
    description:
      'Three hairpins between flat floes, close enough to the glacier to ride the waves of falling ice. Then out over a slow, heavy swell.',
    accent: '#7dffb0',
    sky: '#030a16',
    horizon: '#12384a',
    water: '#0a3040',
    wave: 1,
  },
  {
    id: 'estuary',
    name: 'ESTUARY RUN',
    subtitle: 'First light on the tide',
    description:
      'The fastest course. Ride the current out under the bridge and the tide back in, over long low water between salt marshes.',
    accent: '#ffd98a',
    sky: '#0b3f63',
    horizon: '#ff8a3c',
    water: '#075a72',
    wave: 0.9,
  },
];
export const TRACKS: Track[] = definitions.map((d) => {
  const layout = COURSE_LAYOUTS[d.id as keyof typeof COURSE_LAYOUTS];
  const curve = new CatmullRomCurve3(
    layout.route.map(([x, z]) => new Vector3(x, 0, z)),
    true,
    'catmullrom',
    0.3,
  );
  const { landmark: landmarkAt } = courseStyle(d.id);
  // Rivals look a number of points ahead, so a long course needs more of them.
  const points = curve
    .getSpacedPoints(Math.max(960, Math.round(curve.getLength() / 1.11)))
    .slice(0, -1)
    .map((p) => ({ x: p.x, z: p.z }));
  const at = (fraction: number): Gate => {
    const p = curve.getPointAt(fraction),
      t = curve.getTangentAt(fraction);
    return { x: p.x, z: p.z, tx: t.x, tz: t.z, width: 40 };
  };
  // Checkpoints guard route choices; the centerline remains independent of gate count.
  const gates = layout.checkpoints.map((checkpoint, index) => {
    const {
      name,
      at: [x, z],
      width,
    } = checkpoint;
    const routeIndex = points.reduce(
      (best, p, i) =>
        Math.hypot(p.x - x, p.z - z) < Math.hypot(points[best].x - x, points[best].z - z)
          ? i
          : best,
      0,
    );
    const center = at(routeIndex / points.length);
    const exit = points[(routeIndex + 28) % points.length];
    const heading = Math.atan2(center.tx, center.tz);
    const exitHeading = Math.atan2(exit.x - center.x, exit.z - center.z);
    const turn = Math.atan2(Math.sin(exitHeading - heading), Math.cos(exitHeading - heading));
    // Face into the next water leg; aiming across the full sector can point through an island.
    // Keep the opening broad on approach and preserve the finish channel's grid heading.
    // Open basin gates can instead face the incoming leg before the rider starts the next turn.
    const facePrevious = 'facePrevious' in checkpoint && checkpoint.facePrevious;
    const previous =
      layout.checkpoints[(index - 1 + layout.checkpoints.length) % layout.checkpoints.length];
    const approach = facePrevious
      ? { x: previous.at[0], z: previous.at[1] }
      : points[(routeIndex - 18 + points.length) % points.length];
    const approachHeading = Math.atan2(center.x - approach.x, center.z - approach.z);
    const approachTurn = Math.atan2(
      Math.sin(heading - approachHeading),
      Math.cos(heading - approachHeading),
    );
    const adjustment = Math.max(-Math.PI / 12, Math.min(Math.PI / 12, turn));
    const angle =
      'facing' in checkpoint
        ? Math.atan2(checkpoint.facing![0], checkpoint.facing![1])
        : index === 0
          ? heading
          : facePrevious
            ? approachHeading
            : approachHeading +
              Math.max(-Math.PI / 6, Math.min(Math.PI / 6, approachTurn + adjustment));
    return {
      ...fitGateToShore(
        { ...center, tx: Math.sin(angle), tz: Math.cos(angle), width },
        layout.land,
      ),
      name,
      routeIndex,
    };
  });
  const ramps: Ramp[] = layout.rampCenters.map(([x, z, tx = -1, tz = 0, ...size]) => {
    const early = d.id === 'palms' && tz === -1,
      heading = Math.hypot(tx, tz);
    const ramp = {
      x,
      z,
      tx: tx / heading,
      tz: tz / heading,
      width: size[2] ?? (early ? 9 : 12),
      length: size[0] ?? (early ? 20 : 16),
      baseHeight: size[3] ?? -4.2,
      height: size[1] ?? (early ? 7 : 7.2),
    };
    const rampIndex = points.reduce(
      (best, p, i) =>
        Math.hypot(p.x - x, p.z - z) < Math.hypot(points[best].x - x, points[best].z - z)
          ? i
          : best,
      0,
    );
    const next = gates.findIndex((gate) => gate.routeIndex > rampIndex);
    return { ...ramp, targetGate: next < 0 ? 0 : next };
  });
  const landmark = d.id === 'storm' ? { x: 260, z: 130, tx: 0, tz: 1, width: 56 } : at(landmarkAt);
  if (d.id === 'palms') {
    const approach = at(0.37);
    const length = Math.hypot(landmark.x - approach.x, landmark.z - approach.z);
    landmark.tx = (landmark.x - approach.x) / length;
    landmark.tz = (landmark.z - approach.z) / length;
  }
  return {
    ...d,
    waveZones: layout.zones,
    shore: createShoreField(layout.land),
    points,
    gates,
    ramps,
    land: layout.land,
    turnSigns: layout.turnSigns,
    sluices: 'sluices' in layout ? layout.sluices : undefined,
    currents: 'currents' in layout ? layout.currents : undefined,
    lanes: 'lanes' in layout ? layout.lanes : undefined,
    landmark,
    obstacles: landmarkObstacles(d.id, landmark),
    length: curve.getLength(),
  };
});
export function routePoint(track: Track, index: number): Point {
  return track.points[
    ((Math.floor(index) % track.points.length) + track.points.length) % track.points.length
  ];
}
export function nearestPoint(track: Track, p: Point): number {
  let nearest = 0,
    distance = Infinity;
  track.points.forEach((v, i) => {
    const d = (v.x - p.x) ** 2 + (v.z - p.z) ** 2;
    if (d < distance) {
      distance = d;
      nearest = i;
    }
  });
  return nearest;
}

/**
 * The nearest point between the last gate and the next one, with some room on both sides. Where two
 * lanes run side by side, this never picks the one that comes later.
 */
export function nearestOnLeg(track: Track, p: Point, next: number): number {
  const { points, gates, length } = track,
    to = gates[next].routeIndex,
    from = gates[(next - 1 + gates.length) % gates.length].routeIndex;
  if (to === undefined || from === undefined) return nearestPoint(track, p);
  const meters = points.length / length,
    before = Math.round(45 * meters),
    count = Math.min(
      points.length,
      ((to - from + points.length) % points.length || points.length) +
        before +
        Math.round(85 * meters),
    );
  let nearest = from,
    distance = Infinity;
  for (let i = 0; i < count; i++) {
    const at = (from - before + i + points.length) % points.length,
      d = (points[at].x - p.x) ** 2 + (points[at].z - p.z) ** 2;
    if (d < distance) [distance, nearest] = [d, at];
  }
  return nearest;
}

/** Arc length of the route section that ends at this checkpoint. */
export function checkpointDistance(track: Track, next: number): number {
  const gate = track.gates[next],
    previous = track.gates[(next - 1 + track.gates.length) % track.gates.length];
  const end = gate.routeIndex ?? nearestPoint(track, gate),
    start = previous.routeIndex ?? nearestPoint(track, previous);
  return (
    (((end - start + track.points.length) % track.points.length || track.points.length) *
      track.length) /
    track.points.length
  );
}
