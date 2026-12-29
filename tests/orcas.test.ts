import { readFileSync, statSync } from 'node:fs';
import { expect, it } from 'vitest';
import { courseStyle } from '../src/game/course-style';
import { openWater } from '../src/game/open-water';
import { orcaAct, OrcaPod } from '../src/game/orca-pod';
import { createRacer, type Racer } from '../src/game/physics';
import { TRACKS } from '../src/game/tracks';

const track = TRACKS.find((t) => t.id === 'floes')!;
/** Rides the middle of the course at racing speed, from before the pod comes until it has gone. */
function ride(lap: number, each: (pod: OrcaPod, rider: Racer, time: number) => void, calm = false) {
  const pod = new OrcaPod(track),
    rider = createRacer(track, 0),
    { points } = track,
    pace = 22 / (track.length / points.length);
  rider.lap = lap;
  for (let time = 0; time < 26; time += 1 / 30) {
    const i = Math.floor(points.length * 0.7 + time * pace),
      a = points[i % points.length],
      b = points[(i + 1) % points.length],
      span = Math.hypot(b.x - a.x, b.z - a.z);
    Object.assign(rider, a, { vx: ((b.x - a.x) / span) * 22, vz: ((b.z - a.z) / span) * 22 });
    pod.update(time, rider, [rider], calm);
    each(pod, rider, time);
  }
  return pod;
}
const up = (pod: OrcaPod) => pod.animals.filter((a) => a.visible && a.sink < 1);

it('keeps the pod far out on the first lap, closer on the next, and leaps on the third', () => {
  const nearest = [1, 2, 3].map((lap) => {
    let near = Infinity,
      leapt = false;
    const pod = ride(lap, (pod, rider) => {
      for (const a of up(pod)) near = Math.min(near, Math.hypot(a.x - rider.x, a.z - rider.z));
      leapt ||= pod.animals.some((a) => a.visible && a.leap !== undefined && a.leap > 2);
    });
    expect(leapt).toBe(orcaAct(lap) === 'breach');
    expect(up(pod)).toHaveLength(0);
    return near;
  });
  expect(nearest[0]).toBeGreaterThan(55);
  expect(nearest[0]).toBeLessThan(110);
  expect(nearest[1]).toBeLessThan(nearest[0] - 10);
  expect(orcaAct(4)).toBe('far');
});

it.each([1, 2, 3])('never comes near the racing line, ice or buoys on lap %i', (lap) => {
  const clear = openWater(track);
  let seen = 0;
  ride(lap, (pod) => {
    for (const a of up(pod)) {
      seen++;
      expect(clear(a.x, a.z, 2), `${a.kind} at ${a.x.toFixed()}, ${a.z.toFixed()}`).toBe(true);
      const line = Math.min(...track.points.map((p) => Math.hypot(p.x - a.x, p.z - a.z)));
      expect(line).toBeGreaterThan(24);
    }
  });
  expect(seen).toBeGreaterThan(300);
});

it('dives out of the way of a rider who leaves the course to meet it', () => {
  const pod = new OrcaPod(track),
    rider = createRacer(track, 0),
    cue = track.points[Math.round(track.points.length * courseStyle('floes').orcas!.cue)];
  rider.lap = 2;
  Object.assign(rider, cue, { vx: 0, vz: 0 });
  for (let time = 0; time < 3; time += 1 / 30) pod.update(time, rider);
  expect(up(pod)).toHaveLength(4);
  Object.assign(rider, { x: pod.animals[0].x + 15, z: pod.animals[0].z });
  for (let time = 3; time < 4.5; time += 1 / 30) pod.update(time, rider);
  expect(pod.animals[0].sink).toBeGreaterThan(4);
});

it('stays in the water with reduced motion and starts over in a new race', () => {
  ride(3, (pod) => expect(pod.animals.every((a) => a.leap === undefined)).toBe(true), true);
  const pod = ride(1, () => {});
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
