import { expect, it } from 'vitest';
import { NetworkRace } from '../src/multiplayer/race';
import { createRacer, stepRacer, type Racer } from '../src/game/physics';
import { Spout } from '../src/game/spout';
import { TRACKS } from '../src/game/tracks';

const [palm, , storm] = TRACKS;
const STEP = 1 / 120;

/** A craft 30 m from the column, riding at it. */
function approach(spout: Spout, heading: number, speed: number): Racer {
  const { x, z } = spout.position;
  return Object.assign(createRacer(storm, 0), {
    x: x - Math.sin(heading) * 30,
    z: z - Math.cos(heading) * 30,
    yaw: heading,
    vx: Math.sin(heading) * speed,
    vz: Math.cos(heading) * speed,
    nextGate: 3,
    passed: 3,
  });
}
const fromCourse = (r: Racer) =>
  Math.min(...storm.points.map((p) => Math.hypot(p.x - r.x, p.z - r.z)));

it('lifts a rider, throws them back towards the course and lets them land', () => {
  for (const bearing of [-0.5, 0, 0.5, 1, 1.5, 1.95])
    for (const [heading, speed] of [
      [0, 28],
      [2, 20],
      [4, 33],
    ]) {
      const spout = new Spout(storm);
      spout.bearing = bearing;
      const r = approach(spout, heading, speed),
        before = fromCourse(Object.assign({ ...r }, spout.position));
      let top = 0,
        lifts = 0,
        held = false,
        landed = 0;
      for (let t = 20; t < 32; t += STEP) {
        stepRacer(r, { throttle: 1, steer: 0, brake: 0, lean: 0 }, storm, t, STEP);
        const now = spout.holds(r, t);
        spout.lift(r, t, STEP);
        if (now && !held) lifts++;
        held = now;
        top = Math.max(top, r.y);
        if (lifts && !held && r.wet && !landed) landed = fromCourse(r);
      }
      const label = `bearing ${bearing}, heading ${heading}`;
      expect(lifts, label).toBe(1);
      expect(top, label).toBeGreaterThan(25);
      expect(top, label).toBeLessThan(36);
      expect(landed, label).toBeGreaterThan(0);
      expect(landed, label).toBeLessThan(before - 15);
      expect(r.recovery.crashes, label).toBe(0);
    }
});

it('waits for a rider who comes close, and leaves everyone on the course alone', () => {
  const spout = new Spout(storm),
    r = createRacer(storm, 0);
  spout.bearing = 1;
  Object.assign(r, spout.position, { x: spout.position.x - 25 });
  for (let i = 0; i < 600; i++) spout.drift([r], STEP);
  expect(spout.bearing).toBe(1);
  for (const p of storm.points) {
    Object.assign(r, { x: p.x, z: p.z });
    spout.place(r);
    expect(spout.distance(r)).toBeGreaterThan(80);
  }
  expect(new Spout(palm).holds(r, 0)).toBe(false);
});

it('puts the column in the same place for the host and its riders', () => {
  const members = [0, 1].map((slot) => ({
    slot,
    name: `R${slot}`,
    color: slot,
    connected: true,
  }));
  const host = new NetworkRace(storm, members, 0, true),
    client = new NetworkRace(storm, members, 1, false);
  host.onSnapshot = (state) => client.receiveSnapshot(state);
  client.onInput = (commands) => host.receiveInput(1, commands);
  host.running = client.running = true;
  const neutral = { throttle: 0, steer: 0, brake: 0, lean: 0 };
  let top = 0;
  for (let tick = 0; tick < 960; tick++) {
    if (tick === 420) {
      const r = host.racers[1];
      Object.assign(r, approach(host.spout, 0.5, 28), { id: 1, name: r.name, color: r.color });
    }
    host.step(neutral);
    client.step({ ...neutral, throttle: 1 });
    top = Math.max(top, client.player.y);
  }
  expect(client.spout.bearing).toBeCloseTo(host.spout.bearing, 2);
  expect(top).toBeGreaterThan(20);
});
