import { expect, it } from 'vitest';
import { sluiceOutline } from '../src/game/sluice';
import { TRACKS, type Gate, type Point, type Track } from '../src/game/tracks';

const CELL = 3,
  /** Half the width of a craft and a little water beside it. */
  ROOM = 1.8;
const inside = (x: number, z: number, outline: Point[]) =>
  outline.reduce((hit, a, i) => {
    const b = outline[(i + 1) % outline.length];
    return a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x ? !hit : hit;
  }, false);
const distance = (x: number, z: number, a: Point, b: Point) => {
  const [dx, dz] = [b.x - a.x, b.z - a.z],
    t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
};

/** Meters over open water from one gate to the next, for a craft that ignores the drawn route. */
function shortestLegs(track: Track) {
  const outlines = [
      ...track.land.map((land) => land.outline),
      ...(track.sluices ?? []).map(sluiceOutline),
    ],
    all = [...outlines.flat(), ...track.points],
    left = Math.min(...all.map((p) => p.x)) - 60,
    top = Math.min(...all.map((p) => p.z)) - 60,
    width = Math.ceil((Math.max(...all.map((p) => p.x)) + 60 - left) / CELL),
    height = Math.ceil((Math.max(...all.map((p) => p.z)) + 60 - top) / CELL),
    solid = new Uint8Array(width * height);
  for (let i = 0; i < solid.length; i++) {
    const x = left + (i % width) * CELL,
      z = top + Math.floor(i / width) * CELL;
    solid[i] = Number(
      outlines.some(
        (o) => inside(x, z, o) || o.some((a, k) => distance(x, z, a, o[(k + 1) % o.length]) < ROOM),
      ) || track.obstacles.some((o) => Math.hypot(x - o.x, z - o.z) < o.radius + ROOM),
    );
  }
  const steps: { x: number; z: number; cost: number }[] = [];
  for (const [x, z] of [
    [1, 0],
    [1, 1],
    [2, 1],
    [1, 2],
  ])
    for (const [a, b] of [
      [1, 1],
      [-1, 1],
      [1, -1],
      [-1, -1],
    ])
      steps.push({ x: x * a, z: z * b, cost: Math.hypot(x, z) * CELL });
  steps.push({ x: 0, z: 1, cost: CELL }, { x: 0, z: -1, cost: CELL });
  const across = (gate: Gate) => {
    const cells = new Set<number>();
    for (let u = -gate.width / 2; u <= gate.width / 2; u++)
      cells.add(
        Math.round((gate.z + gate.tx * u - top) / CELL) * width +
          Math.round((gate.x - gate.tz * u - left) / CELL),
      );
    return [...cells].filter((cell) => !solid[cell]);
  };
  // A rider can use the whole width of every gate, so all of the lap is one search.
  let open = new Map(across(track.gates[0]).map((cell) => [cell, 0])),
    before = 0;
  return [...track.gates.slice(1), track.gates[0]].map((gate) => {
    const best = new Float64Array(solid.length).fill(Infinity),
      queue: number[][] = [];
    const reach = (cell: number, cost: number) => {
      if (cost >= best[cell] - 1e-9) return;
      best[cell] = cost;
      (queue[Math.floor(cost)] ??= []).push(cell);
    };
    for (const [cell, cost] of open) reach(cell, cost);
    for (let ring = 0; ring < queue.length; ring++)
      for (const cell of queue[ring] ?? []) {
        if (Math.floor(best[cell]) !== ring) continue;
        const x = cell % width,
          z = (cell - x) / width;
        for (const step of steps) {
          const [toX, toZ] = [x + step.x, z + step.z];
          if (toX < 0 || toZ < 0 || toX >= width || toZ >= height) continue;
          const halfway = (z + Math.round(step.z / 2)) * width + x + Math.round(step.x / 2);
          if (!solid[toZ * width + toX] && !solid[halfway])
            reach(toZ * width + toX, best[cell] + step.cost);
        }
      }
    open = new Map(
      across(gate)
        .filter((cell) => best[cell] < Infinity)
        .map((cell) => [cell, best[cell]]),
    );
    const total = Math.min(...open.values()),
      leg = total - before;
    before = total;
    return { name: gate.name, meters: leg };
  });
}

it.each(TRACKS)('has no corner to cut between the gates of $name', (track) => {
  const legs = shortestLegs(track),
    order = [...track.gates.slice(1), track.gates[0]];
  let from = 0;
  for (const [i, { name, meters }] of legs.entries()) {
    const to =
        (i === order.length - 1 ? 1 : order[i].routeIndex! / track.points.length) * track.length,
      route = to - from;
    from = to;
    // Racing lines clip corners. More than 40 percent off a leg is a way around the course.
    expect(
      meters / route,
      `${name}: ${Math.round(meters)} of ${Math.round(route)} m`,
    ).toBeGreaterThan(0.6);
  }
  const lap = legs.reduce((sum, { meters }) => sum + meters, 0);
  expect(lap / track.length).toBeGreaterThan(0.75);
});
