import { describe, expect, it } from 'vitest';
import { BRIDGE_PIER } from '../src/game/course-layout';
import { courseStyle } from '../src/game/course-style';
import { currentAt } from '../src/game/current';
import { currentWater } from '../src/game/current-water';
import { marshEdge, marshGeometry, marshGround, onLand, reedSpots } from '../src/game/marsh';
import { createRacer, stepRacer, updateProgress } from '../src/game/physics';
import { TRACKS, type Point } from '../src/game/tracks';
import { waterHeight } from '../src/game/water';

const track = TRACKS.find((t) => t.id === 'estuary')!,
  ebb = track.currents![0];
const calm = { ...track, wave: 0, waveZones: [], ramps: [], obstacles: [] };

/** Flat out from one point along a heading. Returns the speed over ground in km/h. */
function ride(from: Point, heading: number, seconds: number, currents = track.currents) {
  const water = { ...calm, currents },
    r = createRacer(water, 0);
  Object.assign(r, { ...from, y: waterHeight(from.x, from.z, 0, water), yaw: heading });
  for (let f = 0; f < 120 * seconds; f++)
    stepRacer(r, { throttle: 1, brake: 0, steer: 0, lean: 0 }, water, f / 120, 1 / 120);
  return { r, speed: Math.hypot(r.vx, r.vz) * 3.6 };
}

describe('Currents', () => {
  it('run full in the middle, die at the banks and never jump', () => {
    const strength = (x: number, z: number) => {
      const v = currentAt(x, z, track.currents);
      return Math.hypot(v.x, v.z);
    };
    expect(strength(-27.5, -170)).toBeCloseTo(ebb.speed, 1);
    expect(strength(-27.5 + ebb.width / 2 + 0.5, -170)).toBe(0);
    for (const { path } of track.currents!) {
      expect(strength(path[0].x, path[0].z)).toBeLessThan(0.1);
      expect(strength(path.at(-1)!.x, path.at(-1)!.z)).toBeLessThan(0.1);
    }
    let last = currentAt(-60, -330, track.currents);
    for (let step = 1; step < 1200; step++) {
      const next = currentAt(-60 + step * 0.1, -330 - step * 0.05, track.currents);
      expect(Math.hypot(next.x - last.x, next.z - last.z)).toBeLessThan(0.12);
      last = next;
    }
  });

  it('carry a craft faster with the stream and slower against it', () => {
    const still = ride({ x: -27.5, z: -60 }, Math.PI, 6, []).speed,
      along = ride({ x: -27.5, z: -60 }, Math.PI, 6).speed,
      against = ride({ x: -27.5, z: -240 }, 0, 6).speed;
    expect(along - still).toBeGreaterThan(12);
    expect(still - against).toBeGreaterThan(12);
  });

  it('move a craft that only floats', () => {
    const r = createRacer(calm, 0);
    Object.assign(r, { x: -27.5, z: -120, y: waterHeight(-27.5, -120, 0, calm) });
    for (let f = 0; f < 120 * 8; f++)
      stepRacer(r, { throttle: 0, brake: 0, steer: 0, lean: 0 }, calm, f / 120, 1 / 120);
    expect(r.z).toBeLessThan(-125);
  });

  it('are drawn where they push', () => {
    const field = track.shore!,
      cells = currentWater(track.currents!, field);
    for (const [x, z] of [
      [-27, -170],
      [8, -170],
      [304, 78],
    ]) {
      const column = Math.round((x - field.x) / field.spacing),
        row = Math.round((z - field.z) / field.spacing),
        at = (row * field.width + column) * 2,
        pushed = currentAt(
          field.x + column * field.spacing,
          field.z + row * field.spacing,
          track.currents,
        );
      expect(cells[at]).toBeCloseTo(pushed.x, 5);
      expect(cells[at + 1]).toBeCloseTo(pushed.z, 5);
    }
  });
});

describe('Estuary Run', () => {
  it('leaves room to pass the bridge pier on both sides, inside the gate', () => {
    const gate = track.gates.find((g) => g.name === 'Bridge')!;
    for (const side of [-1, 1]) {
      const edge = gate.x + (side * gate.width) / 2;
      expect(Math.abs(edge - BRIDGE_PIER.x) - BRIDGE_PIER.radius).toBeGreaterThan(18);
    }
    expect(track.obstacles).toContainEqual(BRIDGE_PIER);
  });

  it('ends a race after two laps and everywhere else after three', () => {
    for (const course of TRACKS)
      expect(courseStyle(course.id).laps, course.id).toBe(course.id === 'estuary' ? 2 : 3);
    const r = createRacer(track, 0);
    let time = 0;
    while (!r.finished && time < 1000) {
      const gate = track.gates[r.nextGate],
        before = { x: gate.x - gate.tx, z: gate.z - gate.tz };
      Object.assign(r, { x: gate.x + gate.tx, z: gate.z + gate.tz });
      updateProgress(r, before, track, (time += 10), courseStyle(track.id).laps);
    }
    expect(r.finished).toBe(true);
    expect(r.laps).toHaveLength(2);
  });

  it('keeps the reeds on the marsh and out of the water', () => {
    const reeds = reedSpots(track);
    expect(reeds.length).toBeGreaterThan(3000);
    expect(reeds.length).toBeLessThan(7000);
    for (const reed of reeds)
      expect(track.land.some((land) => onLand(land, reed.x, reed.z, 0.9))).toBe(true);
    // Rooted: the foot of every tuft lies just below the ground that is drawn there.
    const grounds = track.land.map((land, i) =>
      land.kind === 'marsh' ? marshGround(land, i) : () => undefined,
    );
    for (const reed of reeds) {
      const heights = grounds.flatMap((ground) => ground(reed.x, reed.z) ?? []);
      expect(Math.min(...heights.map((y) => Math.abs(y - reed.y)))).toBeLessThan(0.3);
    }
  });

  it('never lets the top of the marsh reach past its own shore', () => {
    track.land.forEach((land, i) => {
      if (land.kind !== 'marsh') return;
      const { outline } = land,
        n = outline.length;
      outline.forEach((p, k) => {
        const [q, r] = [outline[(k + 1) % n], outline[(k + 2) % n]];
        expect(
          (q.x - p.x) * (r.z - q.z) - (q.z - p.z) * (r.x - q.x),
          `${land.name} is convex at ${q.x}, ${q.z}`,
        ).toBeGreaterThan(-1e-6);
      });
      const at = marshGeometry(land, i).getAttribute('position');
      for (let v = 0; v < at.count; v++)
        expect(onLand(land, at.getX(v), at.getZ(v), -0.05), land.name).toBe(true);
    });
  });

  it('turns: a creek hairpin and an S through the marina, not one long oval', () => {
    const n = track.points.length,
      step = Math.round((10 * n) / track.length);
    let right = 0,
      left = 0;
    for (let i = 0; i < n; i += step) {
      const [a, b, c] = [0, 1, 2].map((k) => track.points[(i + k * step) % n]),
        turn = Math.atan2(c.x - b.x, c.z - b.z) - Math.atan2(b.x - a.x, b.z - a.z),
        bend = Math.atan2(Math.sin(turn), Math.cos(turn));
      if (bend < 0) right -= bend;
      else left += bend;
    }
    // One lap is a full circle to the right. Everything beyond that is there to be ridden.
    expect(right - left).toBeCloseTo(Math.PI * 2, 0);
    expect(left).toBeGreaterThan(Math.PI);
  });

  it('has waves on most of the lap and calm water only in the creek and the marina', () => {
    const n = track.points.length,
      flat: string[] = [];
    for (let from = 0; from < track.length; from += 50) {
      let sum = 0,
        count = 0;
      for (let along = from; along < from + 50; along += 5)
        for (let t = 0; t < 12; t += 1.5) {
          const p = track.points[Math.floor((along / track.length) * n) % n];
          sum += waterHeight(p.x, p.z, t, track) ** 2;
          count++;
        }
      const p = track.points[Math.floor((from / track.length) * n)];
      if (Math.sqrt(sum / count) > 0.35) continue;
      const creek = p.z < -70 && p.z > -215 && p.x > 90,
        marina = p.z > 150 && p.x > 80;
      if (!creek && !marina) flat.push(`${from} m`);
    }
    expect(flat).toEqual([]);
  });

  it('builds marsh and its lit edge without a broken vertex', () => {
    track.land.forEach((land, i) => {
      if (land.kind !== 'marsh') return;
      for (const geometry of [marshGeometry(land, i), marshEdge(land, i, track)])
        expect(
          Array.from(geometry.getAttribute('position').array).every(Number.isFinite),
          land.name,
        ).toBe(true);
    });
  });
});
