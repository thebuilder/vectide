import { it, expect, vi } from 'vitest';
import { VoxelSpray } from '../src/game/spray';
import { createDolphins } from '../src/game/dolphins';
import { seededRandom } from '../src/game/math';
import { nearestPoint, TRACKS } from '../src/game/tracks';
import { openWater } from '../src/game/open-water';
import { MAX_SWIMMERS, Whitewater } from '../src/game/whitewater';
import { polygonContact } from '../src/game/hull-contact';
import { waterHeight } from '../src/game/water';
import { aiInput, createRacer, stepRacer, updateProgress } from '../src/game/physics';
const track = TRACKS[0];
/** Puts the rider where the pod waits, at speed along the course. */
function meet(pod: ReturnType<typeof createDolphins>, r: ReturnType<typeof createRacer>) {
  const at = nearestPoint(track, pod.place!),
    a = track.points[at],
    b = track.points[(at + 4) % track.points.length],
    span = Math.hypot(b.x - a.x, b.z - a.z);
  Object.assign(r, a, { vx: ((b.x - a.x) / span) * 20, vz: ((b.z - a.z) / span) * 20 });
}
it('breaches on approach, departs, and resets for another lap or race', () => {
  const pod = createDolphins(track, undefined, seededRandom(3)),
    r = createRacer(track, 0);
  const shown = () => pod.group.children.filter((a) => a.visible).length;
  pod.update(0, r);
  expect(shown()).toBe(0);
  r.lap = 1;
  meet(pod, r);
  pod.update(10, r);
  pod.update(11, r);
  expect(shown()).toBe(3);
  pod.update(30, r);
  expect(shown()).toBe(0);
  // One meeting a lap.
  pod.update(31, r);
  expect(shown()).toBe(0);
  r.lap = 2;
  pod.update(32, r);
  meet(pod, r);
  pod.update(33, r);
  expect(shown()).toBeGreaterThan(0);
  pod.update(0, r);
  expect(shown()).toBe(0);
  expect(pod.place).toBeDefined();
});
it('waits in another part of the course every lap, in a new order every race', () => {
  const orders = new Set<string>();
  for (let seed = 0; seed < 12; seed++) {
    const pod = createDolphins(track, undefined, seededRandom(seed)),
      r = createRacer(track, 0);
    const places = [1, 2, 3, 4].map((lap) => {
      r.lap = lap;
      pod.update(lap, r);
      return pod.place!;
    });
    for (let i = 1; i < places.length; i++)
      expect(
        Math.hypot(places[i].x - places[i - 1].x, places[i].z - places[i - 1].z),
      ).toBeGreaterThan(90);
    orders.add(places.map((p) => Math.round(p.x / 100)).join());
  }
  expect(orders.size).toBeGreaterThan(4);
});

it.each([1, 2, 3, 4, 5, 6, 7, 8])(
  'makes short breaches beside a moving rider, clear of shore, ramps and buoys, in meeting %i',
  (seed) => {
    const pod = createDolphins(track, undefined, seededRandom(seed * 977)),
      r = createRacer(track, 0);
    const clear = openWater(track);
    pod.update(0, r);
    const initial = pod.group.children.map(() => null as null | { x: number; z: number });
    const previousPositions = pod.group.children.map(() => null as null | { x: number; z: number });
    const firstBreach = [-1, -1, -1];
    const airFrames = [0, 0, 0];
    const longestBreach = [0, 0, 0];
    for (let frame = 0; frame < 55 * 60; frame++) {
      const t = frame / 60;
      const previous = { x: r.x, z: r.z };
      stepRacer(r, aiInput(r, track, [r]), track, t, 1 / 60);
      updateProgress(r, previous, track, t, 1);
      pod.update(t, r);
      for (const [i, animal] of pod.group.children.entries()) {
        const { x, y, z } = animal.position;
        if (animal.visible && previousPositions[i]) {
          expect(Math.hypot(x - previousPositions[i]!.x, z - previousPositions[i]!.z)).toBeLessThan(
            0.51,
          );
        }
        if (animal.visible) previousPositions[i] = { x, z };
        if (animal.visible && !initial[i]) {
          initial[i] = { x, z };
          expect(y).toBeLessThan(waterHeight(x, z, t, track) - 2);
          expect(Math.hypot(x - r.x, z - r.z)).toBeGreaterThan(30);
        }
        if (animal.visible && y > waterHeight(x, z, t, track)) {
          if (firstBreach[i] < 0) firstBreach[i] = frame;
          longestBreach[i] = Math.max(longestBreach[i], ++airFrames[i]);
        } else airFrames[i] = 0;
        if (!animal.visible || y < waterHeight(x, z, t, track) - 0.5) continue;
        const clearance = Math.hypot(x - r.x, z - r.z);
        expect(clearance).toBeGreaterThan(6);
        expect(clearance).toBeLessThan(45);
        expect(clear(x, z), `${x.toFixed()}, ${z.toFixed()} at ${t.toFixed(1)}`).toBe(true);
        const bounds = [
          { x: x - 2, z: z - 2 },
          { x: x + 2, z: z - 2 },
          { x: x + 2, z: z + 2 },
          { x: x - 2, z: z + 2 },
        ];
        for (const land of track.land)
          expect(polygonContact(bounds, land.outline), land.name).toBeNull();
      }
    }
    // One of them may never find a jump with clear water all the way.
    const breached = longestBreach.filter((_, i) => firstBreach[i] >= 0);
    expect(breached.length).toBeGreaterThanOrEqual(2);
    expect(breached.every((frames) => frames > 5 && frames < 72)).toBe(true);
    pod.group.children.forEach((animal, i) => {
      expect(initial[i]).not.toBeNull();
      expect(
        Math.hypot(animal.position.x - initial[i]!.x, animal.position.z - initial[i]!.z),
      ).toBeGreaterThan(50);
    });
  },
);

it('stays with the rider in a pack and comes back further on when it was not seen', () => {
  const pod = createDolphins(track, undefined, seededRandom(5)),
    racers = [0, 1, 2, 3, 4, 5].map((i) => createRacer(track, i)),
    rider = racers[5];
  rider.lap = 1;
  pod.update(0, rider, racers);
  const first = pod.place!;
  meet(pod, rider);
  pod.update(1, rider, racers);
  expect(pod.place).toBeUndefined();
  // The rider turns away before anything happens, so there is another chance on the same lap.
  Object.assign(rider, { x: rider.x + 400, vx: 0, vz: 0 });
  for (let t = 1; t < 25; t += 0.1) pod.update(t, rider, racers);
  expect(pod.place).toBeDefined();
  expect(pod.place).not.toEqual(first);
});

it('arches the spine through the jump without sharing pose state or moving fins off the body', async () => {
  const { Mesh, Vector3 } = await import('three');
  const { createDolphinModel } = await import('../src/game/dolphin-model');
  const { poseDolphin } = await import('../src/game/dolphin-pose');
  const rising = createDolphinModel();
  const diving = rising.clone();
  poseDolphin(rising, 0.2);
  poseDolphin(diving, 1.8);
  const body = rising.children[0] as InstanceType<typeof Mesh>;
  const other = diving.children[0] as InstanceType<typeof Mesh>;
  const center = (mesh: InstanceType<typeof Mesh>, row: number) => {
    const average = new Vector3();
    for (let i = 0; i < 20; i++) average.add(mesh.getVertexPosition(row * 20 + i, new Vector3()));
    return average.divideScalar(20);
  };
  expect(center(body, 0).y).toBeGreaterThan(0.15);
  expect(center(other, 0).y).toBeLessThan(-0.3);
  expect(center(other, 28).y).toBeLessThan(-0.35);
  expect(body.geometry).toBe(other.geometry);
  expect(body.morphTargetInfluences).not.toBe(other.morphTargetInfluences);
  // Every visible part uses the same bend, including the cloned mouth lines.
  for (const part of diving.children)
    expect((part as InstanceType<typeof Mesh>).morphTargetInfluences).toEqual(
      other.morphTargetInfluences,
    );
  // A one-second breach must complete the same bend cycle as the original slower pose.
  const slowPose = other.morphTargetInfluences!.slice();
  poseDolphin(diving, 1.8 / 2.5, 1);
  other.morphTargetInfluences!.forEach((weight, i) => expect(weight).toBeCloseTo(slowPose[i]));
  expect(center(other, 0).y).toBeLessThan(-0.3);
  const before = center(body, 0);
  poseDolphin(rising, 0.2);
  expect(center(body, 0).distanceTo(before)).toBe(0);
  poseDolphin(rising, 2.5 - 0.0001);
  const reentry = center(body, 0);
  poseDolphin(rising, 2.5 + 0.0001);
  expect(center(body, 0).distanceTo(reentry)).toBeLessThan(0.001);
});

it('leaves swimming foam and splashes at actual takeoff and re-entry', () => {
  const splash = vi.spyOn(VoxelSpray.prototype, 'splash');
  const foam = vi.spyOn(VoxelSpray.prototype, 'foamTrail');
  try {
    const water = new Whitewater(),
      sounds: string[] = [],
      pod = createDolphins(track, water, seededRandom(3)),
      r = createRacer(track, 0);
    pod.onSound = (sound) => sounds.push(sound);
    let wakes = 0;
    pod.update(0, r);
    meet(pod, r);
    expect(foam).not.toHaveBeenCalled();
    expect(splash).not.toHaveBeenCalled();
    for (let frame = 0; frame < 180; frame++) {
      r.x += r.vx / 60;
      r.z += r.vz / 60;
      water.update(frame / 60);
      pod.update(frame / 60, r);
      wakes = Math.max(wakes, ...water.swimmers.map((s) => s.w));
    }
    expect(foam).toHaveBeenCalled();
    const landings = splash.mock.calls.filter((call) => call[6]).length;
    expect(landings).toBeGreaterThan(0);
    expect(splash.mock.calls.length).toBeGreaterThan(landings);
    // Only falling back in is loud, and both leave foam on the sea.
    expect(sounds.filter((s) => s === 'splash')).toHaveLength(landings);
    expect(water.count.value).toBeGreaterThan(1);
    expect(wakes).toBeGreaterThan(0.5);
    const count = splash.mock.calls.length;
    for (let frame = 1800; frame < 1980; frame++) pod.update(frame / 60, r);
    expect(splash.mock.calls.length).toBe(count);
    expect(water.swimmers).toHaveLength(MAX_SWIMMERS);
    expect(water.swimmers.every((s) => s.w === 0)).toBe(true);
  } finally {
    vi.restoreAllMocks();
  }
});

it('drives swimming with the tail while keeping the head steady', async () => {
  const { Mesh, Vector3 } = await import('three');
  const { createDolphinModel } = await import('../src/game/dolphin-model');
  const { poseDolphin } = await import('../src/game/dolphin-pose');
  const model = createDolphinModel(),
    body = model.children[0] as InstanceType<typeof Mesh>;
  poseDolphin(model, 4, 1, 0);
  const nose = body.getVertexPosition(28 * 20, new Vector3());
  const tail = body.getVertexPosition(0, new Vector3());
  poseDolphin(model, 4, 1, Math.PI / 2);
  expect(body.getVertexPosition(28 * 20, new Vector3()).distanceTo(nose)).toBeLessThan(0.001);
  expect(body.getVertexPosition(0, new Vector3()).distanceTo(tail)).toBeGreaterThan(0.1);
});
