import { expect, it } from 'vitest';
import { Mesh, Points } from 'three';
import { createCargoBoat } from '../src/game/cargo-boat';
import { CIRCUIT, dragonPoint, meetingPoint } from '../src/game/light-dragon';
import { createLightning, flashLevel, STRIKE_GAP, strikeAt } from '../src/game/lightning';
import { createRacer, updateProgress } from '../src/game/physics';
import { TRACKS, type Point } from '../src/game/tracks';
import { createWorld } from '../src/game/visuals';
import { Spout } from '../src/game/spout';
import { createWaterspout } from '../src/game/waterspout';

const [palm, port, storm] = TRACKS;

it('gives each course its own showpiece', () => {
  const pieces = ['dolphin-pod', 'light-dragon', 'waterspout', 'dam'];
  for (const [i, track] of TRACKS.entries()) {
    const world = createWorld(track);
    expect(pieces.map((name) => !!world.group.getObjectByName(name))).toEqual(
      pieces.map((_, n) => n === i),
    );
    world.dispose();
  }
  expect(palm.id).toBe('palms');
});

it('flies the dragon above every rider and over the dock cranes', () => {
  const docks = port.land.filter((land) => land.kind === 'dock');
  for (let flown = 0; flown < CIRCUIT; flown += 2)
    for (const time of [0, 1.3, 2.7]) {
      const p = dragonPoint(flown, 50, time);
      expect(p.y).toBeGreaterThan(14);
      // Masts stand in the middle of each dock, with a 34 m arm toward positive x.
      for (const dock of docks)
        if (Math.abs(p.z - dock.z) < 4 && p.x > dock.x - 10 && p.x < dock.x + 26)
          expect(p.y, dock.name).toBeGreaterThan(dock.height + 41);
    }
});

it('meets the rider at the same places every lap', () => {
  const near = (progress: number) => {
    const rider = port.points[Math.floor(progress * port.points.length)];
    const head = dragonPoint(meetingPoint(progress), 0);
    return Math.hypot(head.x - rider.x, head.z - rider.z);
  };
  const laps = [0, 1].map((lap) =>
    Array.from({ length: 200 }, (_, i) => {
      const progress = i / 200;
      const head = dragonPoint(meetingPoint(progress + lap), 0);
      const rider = port.points[Math.floor(progress * port.points.length)];
      return Math.hypot(head.x - rider.x, head.z - rider.z);
    }),
  );
  laps[0].forEach((distance, i) => expect(distance).toBeCloseTo(laps[1][i], 3));
  expect(laps[0].filter((d, i) => d < 40 && laps[0][(i + 199) % 200] >= 40)).toHaveLength(2);
  expect(near(0)).toBeGreaterThan(40);
});

it('keeps the waterspout at sea for two laps, then takes it across the course', () => {
  for (const swerve of [0, 0.45, 1]) {
    const boat = createCargoBoat(storm),
      spout = createWaterspout(storm),
      path = new Spout(storm, swerve),
      rider = createRacer(storm, 0),
      dt = 1 / 30;
    const offCourse = ({ x, z }: Point) =>
      Math.min(...storm.points.map((p) => Math.hypot(p.x - x, p.z - z)));
    let previous = path.position,
      heading: number | undefined,
      wasOn = false,
      crossings = 0;
    for (let t = 0; t < 150; t += dt) {
      const before = { x: rider.x, z: rider.z },
        at = storm.points[Math.floor((t / 42) * storm.points.length) % storm.points.length];
      Object.assign(rider, { x: at.x, z: at.z });
      updateProgress(rider, before, storm, t, 4);
      path.drift([rider], dt);
      spout.update(t, path.position);
      boat.update(t);
      const { x, z } = spout.group.position,
        moved = Math.hypot(x - previous.x, z - previous.z);
      expect(moved / dt).toBeLessThan(17);
      // It never turns back on itself.
      if (moved > 0.02) {
        const now = Math.atan2(x - previous.x, z - previous.z);
        if (heading !== undefined)
          expect(
            Math.abs(Math.atan2(Math.sin(now - heading), Math.cos(now - heading))),
          ).toBeLessThan(0.35);
        heading = now;
      }
      if (rider.lap < 3 && !path.inland) expect(offCourse({ x, z })).toBeGreaterThan(70);
      expect(boat.group.position.distanceTo(spout.group.position)).toBeGreaterThan(40);
      const on = offCourse({ x, z }) < 5;
      if (on && !wasOn) {
        crossings++;
        expect(rider.lap, `swerve ${swerve}`).toBe(3);
      }
      wasOn = on;
      previous = { x, z };
    }
    expect(crossings, `swerve ${swerve}`).toBe(2);
  }
}, 20000);

it('spaces lightning safely, with two soft pulses at most', () => {
  let last = -Infinity;
  for (let t = 0; t < 600; t += 0.5) {
    const { at } = strikeAt(t);
    if (at === last) continue;
    expect(at - last).toBeGreaterThanOrEqual(STRIKE_GAP);
    last = at;
  }
  let rises = 0;
  for (let age = 0.01, rising = false; age < 1; age += 0.01) {
    const up = flashLevel(age) > flashLevel(age - 0.01) + 0.001;
    if (up && !rising) rises++;
    rising = up;
  }
  expect(rises).toBeLessThanOrEqual(2);
  expect(flashLevel(1)).toBe(0);
});

it('plays thunder once, after the flash, and keeps it without the flash for reduced motion', () => {
  for (const reduced of [false, true]) {
    const lightning = createLightning(),
      viewer = { x: 0, z: 0, yaw: 0.4 },
      heard: number[] = [];
    let clock = 0,
      brightest = 0;
    lightning.onThunder = () => heard.push(clock);
    for (clock = 0; clock < 11; clock += 1 / 60)
      brightest = Math.max(brightest, lightning.update(clock, viewer, reduced));
    expect(heard).toHaveLength(1);
    expect(heard[0] - strikeAt(5).at).toBeGreaterThan(0.8);
    expect(heard[0] - strikeAt(5).at).toBeLessThan(1.4);
    if (reduced) expect(brightest).toBe(0);
    else expect(brightest).toBeGreaterThan(0.9);
    // The strike lands ahead of the rider.
    const { x, z } = lightning.foot;
    expect(
      (x * Math.sin(viewer.yaw) + z * Math.cos(viewer.yaw)) / Math.hypot(x, z),
    ).toBeGreaterThan(0.85);
  }
});

it('draws the dragon in two calls with a bounded number of lights', () => {
  const world = createWorld(port);
  const dragon = world.group.getObjectByName('light-dragon')!;
  expect(dragon.children).toHaveLength(2);
  for (const lights of dragon.children as Points[])
    expect(lights.geometry.getAttribute('position').count).toBeLessThan(3500);
  world.dispose();
  const sea = createWorld(storm);
  expect(
    sea.group.getObjectByName('waterspout')!.children.filter((c) => c instanceof Mesh),
  ).toHaveLength(2);
  sea.dispose();
});
