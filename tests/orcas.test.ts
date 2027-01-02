import { readFileSync, statSync } from 'node:fs';
import { expect, it } from 'vitest';
import { courseStyle } from '../src/game/course-style';
import { DriftIce } from '../src/game/drift-ice';
import { seededRandom } from '../src/game/math';
import { openWater } from '../src/game/open-water';
import { orcaAct, OrcaPod, SHY } from '../src/game/orca-pod';
import { createRacer, type Racer } from '../src/game/physics';
import { shoreDistance } from '../src/game/shore';
import { TRACKS } from '../src/game/tracks';

const track = TRACKS.find((t) => t.id === 'floes')!;
const places = courseStyle('floes').orcas!;
/** Rides a lap along the middle of the course at racing speed, with the pod in the given place. */
function ride(
  lap: number,
  place: number,
  each: (pod: OrcaPod, rider: Racer, time: number) => void,
  calm = false,
) {
  const pod = new OrcaPod(track),
    rider = createRacer(track, 0),
    { points } = track,
    pace = 22 / (track.length / points.length);
  pod.places = [places[place]];
  rider.lap = lap;
  for (let time = 0; time < 56; time += 1 / 30) {
    const i = Math.floor(time * pace),
      a = points[i % points.length],
      b = points[(i + 1) % points.length],
      span = Math.hypot(b.x - a.x, b.z - a.z),
      [fx, fz] = [(b.x - a.x) / span, (b.z - a.z) / span];
    Object.assign(rider, a, { vx: fx * 22, vz: fz * 22, yaw: Math.atan2(fx, fz) });
    pod.update(time, rider, [rider], calm);
    each(pod, rider, time);
  }
  return pod;
}
const up = (pod: OrcaPod) => pod.animals.filter((a) => a.visible && a.sink < 1);

it('comes up somewhere else every lap, in a new order every race', () => {
  const orders = new Set<string>();
  for (let seed = 0; seed < 12; seed++) {
    const pod = new OrcaPod(track, seededRandom(seed)),
      names = [1, 2, 3].map((lap) => pod.place(lap).name);
    expect(new Set(names).size).toBe(3);
    orders.add(names.join());
  }
  expect(orders.size).toBeGreaterThan(3);
  // Every place comes before the fork in front of the tunnel.
  for (const { cue } of places) expect(cue).toBeLessThan(0.75);
});

it.each(places.map(({ name }, i) => [name, i] as const))(
  'shows itself in front of the rider and keeps clear of the course: %s',
  (_, place) => {
    const clear = openWater(track);
    const { pieces } = new DriftIce(track);
    for (const lap of [1, 2]) {
      let seen = 0,
        leapt = 0;
      const pod = ride(lap, place, (pod, rider) => {
        const ahead = up(pod).filter((a) => {
          expect(clear(a.x, a.z, 1), `${a.kind} at ${a.x.toFixed()}, ${a.z.toFixed()}`).toBe(true);
          expect(pieces.some((p) => Math.hypot(p.x - a.x, p.z - a.z) < p.size + 3)).toBe(false);
          // They are 12 m long, and right beside a wall of ice they look stuck in it.
          expect(shoreDistance(a.x, a.z, track.shore)).toBeGreaterThan(25);
          const line = Math.min(...track.points.map((p) => Math.hypot(p.x - a.x, p.z - a.z)));
          // Nobody on the line scares them away.
          expect(line).toBeGreaterThan(SHY + 1);
          const [dx, dz] = [a.x - rider.x, a.z - rider.z],
            along = dx * Math.sin(rider.yaw) + dz * Math.cos(rider.yaw),
            aside = Math.abs(dx * Math.cos(rider.yaw) - dz * Math.sin(rider.yaw));
          return along < 90 && aside < along * 0.6;
        });
        if (ahead.length) seen += 1 / 30;
        if (ahead.some((a) => a.leap !== undefined && a.leap > 1.4 && a.leap < 3)) leapt += 1 / 30;
      });
      expect(seen).toBeGreaterThan(2);
      if (orcaAct(lap) === 'breach') expect(leapt).toBeGreaterThan(0.5);
      else expect(leapt).toBe(0);
      expect(up(pod)).toHaveLength(0);
    }
  },
);

it.each([0, 1, 2])('dives when a rider leaves the course to meet it, at place %i', (place) => {
  const pod = new OrcaPod(track),
    rider = createRacer(track, 0);
  pod.places = [places[place]];
  rider.lap = 2;
  Object.assign(rider, track.points[Math.round(track.points.length * places[place].cue)]);
  Object.assign(rider, { vx: 0, vz: 0 });
  for (let time = 0; time < 2; time += 1 / 30) pod.update(time, rider);
  expect(up(pod)).toHaveLength(4);
  const [orca] = pod.animals;
  for (let time = 2; time < 3.5; time += 1 / 30) {
    Object.assign(rider, { x: orca.x + SHY - 2, z: orca.z });
    pod.update(time, rider);
  }
  expect(orca.sink).toBeGreaterThan(4);
});

it('stays in the water with reduced motion and starts over in a new race', () => {
  ride(1, 0, (pod) => expect(pod.animals.every((a) => a.leap === undefined)).toBe(true), true);
  const pod = ride(1, 0, () => {});
  pod.update(0, createRacer(track, 0));
  expect(pod.showing).toBeUndefined();
  expect(pod.animals.some((a) => a.visible)).toBe(false);
});

it.each(['female', 'male', 'calf'])(
  'ships a small %s model with the clips the game plays',
  (kind) => {
    const file = `public/models/orca-${kind}.glb`,
      data = readFileSync(file),
      json = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)).toString());
    expect(statSync(file).size).toBeLessThan(150_000);
    expect(json.animations.map((a: { name: string }) => a.name)).toEqual(
      expect.arrayContaining(['Surface', 'Breach']),
    );
    expect(json.nodes.some((n: { name: string }) => n.name === 'head')).toBe(true);
  },
);
