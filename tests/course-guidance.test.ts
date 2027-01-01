import { expect, it } from 'vitest';
import { Group, Mesh, Raycaster, Vector3 } from 'three';
import { addCourseGuidance, signPoint } from '../src/game/course-guidance';
import { createRacer } from '../src/game/physics';
import { addTerrain } from '../src/game/terrain-visuals';
import { TRACKS } from '../src/game/tracks';
import { createWorld } from '../src/game/visuals';

it('keeps harbor docks free of offshore wind turbines', () => {
  expect(addTerrain(new Group(), TRACKS[1])).toHaveLength(0);
});

for (const [index, gateName, boardName] of [
  [0, 'Reef entrance', 'Outer reef exit turn board'],
  [1, 'Start / finish', 'Entrance channel turn board'],
  [1, 'Inner basin', 'Inner basin left-turn board'],
  [1, 'Harbor mouth', 'Cargo terminal turn board'],
  [2, 'West approach', 'West approach turn board'],
  [2, 'Cross-swell reef', 'East sweep turn board'],
  [2, 'Signal east turn', 'Signal approach turn board'],
  [2, 'Signal north turn', 'Home sweep turn board'],
  [3, 'Third step', 'Dam turn board'],
  [3, 'Outflow', 'Powerhouse turn board'],
  [4, 'First hairpin', 'First hairpin board'],
  [4, 'Second hairpin', 'Second hairpin board'],
  [4, 'Third hairpin', 'Third hairpin board'],
  [5, 'River mouth', 'River mouth turn board'],
  [5, 'Creek bend', 'Creek bend board'],
] as const) {
  it(`shows ${boardName} before crossing ${gateName}`, () => {
    const track = TRACKS[index];
    const world = new Group();
    addTerrain(world, track);
    addCourseGuidance(world, track);
    world.updateMatrixWorld(true);
    const board = world.getObjectByName(boardName)!;
    const definition = track.turnSigns!.find((s) => s.name === boardName)!;
    const gate = track.gates.find((g) => g.name === gateName)!;
    const meshes: Mesh[] = [];
    world.traverse((object) => {
      if (object instanceof Mesh) meshes.push(object);
    });
    // A board that sends riders back stands behind the bend, so it has to be read before the bend.
    for (const distance of definition.back ? [70, 50] : [45, 20]) {
      const approach =
        gate.routeIndex === 0
          ? { x: gate.x - gate.tx * distance, z: gate.z - gate.tz * distance }
          : track.points[
              (gate.routeIndex! -
                Math.ceil((distance / track.length) * track.points.length) +
                track.points.length) %
                track.points.length
            ];
      const eye = new Vector3(approach.x, 4, approach.z);
      const [ax, az] = definition.back
        ? [-definition.facing[0], -definition.facing[1]]
        : [gate.tx, gate.tz];
      for (const side of [-1, 0, 1]) {
        const target = board.localToWorld(
          new Vector3(side * (definition.width ?? 24) * 0.21, definition.height ?? 5, 0.36),
        );
        const toward = target.clone().sub(eye);
        const horizontal = Math.hypot(toward.x, toward.z);
        expect((toward.x * ax + toward.z * az) / horizontal).toBeGreaterThan(0.65);
        const hit = new Raycaster(eye, toward.normalize()).intersectObjects(meshes, false)[0];
        expect(hit, `from ${distance}m before gate`).toBeDefined();
        let object = hit.object;
        while (object.parent && object !== board) object = object.parent;
        expect(object.name, `occluded by ${hit.object.name} from ${distance}m before gate`).toBe(
          boardName,
        );
      }
    }
  });
}

it('shows only ice straight ahead after the first hairpin', () => {
  const track = TRACKS[4],
    world = new Group();
  addTerrain(world, track);
  addCourseGuidance(world, track);
  world.updateMatrixWorld(true);
  const gate = track.gates.find((g) => g.name === 'First hairpin')!,
    ahead = track.gates.find((g) => g.name === 'Third hairpin')!,
    meshes: Mesh[] = [];
  world.traverse((object) => {
    if (object instanceof Mesh) meshes.push(object);
  });
  // The water that leads to the third hairpin looked like the way on.
  for (const z of [-20, 0, 20]) {
    const eye = new Vector3(gate.x, 2.5, gate.z + z / 3),
      target = new Vector3(ahead.x, 1, ahead.z + z);
    const reach = target.distanceTo(eye);
    expect(
      new Raycaster(eye, target.sub(eye).normalize(), 0, reach).intersectObjects(meshes, false),
    ).not.toEqual([]);
  }
  expect(new Vector3(1, 0, 0).dot(new Vector3(gate.tx, 0, gate.tz))).toBeGreaterThan(0.9);
});

it.each(TRACKS)('raises only the signs of the bend ahead on $name', (track) => {
  const world = new Group(),
    guidance = addCourseGuidance(world, track),
    up = (name: string) => world.getObjectByName(name)!.visible,
    n = track.points.length;
  for (const sign of track.turnSigns ?? []) {
    const at = signPoint(sign, track);
    for (const [metres, shown] of [
      [-250, true],
      [-60, true],
      [0, true],
      [40, false],
      [track.length / 2, false],
    ] as const) {
      const index = (at + Math.round((metres / track.length) * n) + n) % n,
        next = track.gates.findIndex((gate) => gate.routeIndex! > index);
      guidance.update(0, { ...track.points[index], nextGate: Math.max(0, next) }, true);
      expect(up(sign.name), `${sign.name} at ${metres} m`).toBe(shown);
    }
  }
});

it('really hides the other signs in the finished world, and raises them in time', () => {
  const track = TRACKS[4],
    world = createWorld(track),
    rider = { ...createRacer(track, 0), x: 0, z: -20, nextGate: 1 },
    shown = () => track.turnSigns!.map((s) => world.group.getObjectByName(s.name)!.visible);
  for (const sign of track.turnSigns!)
    expect(world.group.getObjectByName(sign.name)!.children.length).toBeGreaterThan(1);
  world.update(0, rider);
  expect(shown()).toEqual([true, false, false, false]);
  Object.assign(rider, { x: 56, z: -60, nextGate: 2 });
  world.update(0.1, rider);
  const next = world.group.getObjectByName('Second hairpin board')!;
  expect(next.visible).toBe(true);
  expect(next.position.y).toBeLessThan(-5);
  for (let t = 0.1; t < 1.5; t += 0.1) world.update(t, rider);
  expect(next.position.y).toBeGreaterThan(2);
  expect(shown()).toEqual([false, true, false, false]);
  world.dispose();
});

it('never shows a right turn on the way to the left hairpin on Ice Floes', () => {
  const track = TRACKS[4],
    world = new Group(),
    guidance = addCourseGuidance(world, track);
  const up = (x: number, z: number, nextGate: number) => {
    guidance.update(0, { x, z, nextGate }, true);
    return track
      .turnSigns!.map((sign) => sign.name)
      .filter((name) => world.getObjectByName(name)!.visible);
  };
  expect(up(0, -20, 1)).toEqual(['First hairpin board']);
  expect(up(56, -40, 3)).toEqual(['Second hairpin board']);
  expect(up(112, -40, 4)).toEqual(['Third hairpin board']);
});

it('keeps every next Storm checkpoint ahead and unobscured by terrain', () => {
  const track = TRACKS[2];
  const world = new Group();
  addTerrain(world, track);
  world.updateMatrixWorld(true);
  const meshes: Mesh[] = [];
  world.traverse((object) => {
    if (object instanceof Mesh) meshes.push(object);
  });
  for (const [index, first] of track.gates.entries()) {
    const next = track.gates[(index + 1) % track.gates.length];
    const direction = new Vector3(next.x - first.x, 0, next.z - first.z).normalize();
    expect(
      direction.x * first.tx + direction.z * first.tz,
      `${first.name} to ${next.name}`,
    ).toBeGreaterThan(0.35);
    for (const distance of [30, 0]) {
      const approach =
        index === 0
          ? { x: first.x - first.tx * distance, z: first.z - first.tz * distance }
          : track.points[
              (first.routeIndex! -
                Math.ceil((distance / track.length) * track.points.length) +
                track.points.length) %
                track.points.length
            ];
      const eye = new Vector3(approach.x, 4, approach.z);
      for (const side of [-1, 1]) {
        const target = new Vector3(
          next.x - (next.tz * next.width * side) / 2,
          8.75,
          next.z + (next.tx * next.width * side) / 2,
        );
        const length = target.distanceTo(eye);
        const hits = new Raycaster(eye, target.sub(eye).normalize(), 0, length).intersectObjects(
          meshes,
          false,
        );
        expect(
          hits.map((hit) => hit.object.name),
          `${first.name} to ${next.name}, ${distance}m before gate`,
        ).toEqual([]);
      }
    }
  }
});
