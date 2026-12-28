import { expect, it } from 'vitest';
import { FLYOVER } from '../src/game/flyover';
import { NetworkRace } from '../src/multiplayer/race';
import {
  aiInput,
  collideRacers,
  createRacer,
  stepRacer,
  updateProgress,
  type Racer,
} from '../src/game/physics';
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

/** Somewhere on its way through a race, from 0 at the start to 1 at the end. */
function along(share: number, swerve = 0.5) {
  const spout = new Spout(storm, swerve);
  spout.state = [share * 1700, swerve];
  return spout;
}

it('lifts a rider, throws them back towards the course and lets them land', () => {
  for (const share of [0, 0.15, 0.3, 0.5, 0.62])
    for (const [heading, speed] of [
      [0, 28],
      [2, 20],
      [4, 33],
    ]) {
      const spout = along(share);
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
      const label = `${share} of the way, heading ${heading}`;
      expect(lifts, label).toBe(1);
      expect(top, label).toBeGreaterThan(25);
      expect(top, label).toBeLessThan(36);
      expect(landed, label).toBeGreaterThan(0);
      expect(landed, label).toBeLessThan(spout.inland ? 45 : before - 15);
      expect(r.recovery.crashes, label).toBe(0);
    }
});

it('waits at sea for a rider who comes close', () => {
  const spout = along(0.2),
    r = createRacer(storm, 0),
    { x, z } = spout.position;
  Object.assign(r, { x: x - 25, z, passed: 8, nextGate: 2, lap: 2 });
  for (let i = 0; i < 600; i++) spout.drift([r], STEP);
  expect(spout.position).toEqual({ x, z });
  expect(new Spout(palm).holds(r, 0)).toBe(false);
});

/** A last lap for six on Normal. The player rides at a steady pace and does not look up. */
function lastLap(swerve: number, dodging: boolean) {
  const spout = new Spout(storm, swerve),
    racers = Array.from({ length: 6 }, (_, i) => createRacer(storm, i)),
    hits = racers.map(() => 0),
    held = racers.map(() => false);
  for (let t = 0; t < 200 && racers.some((r) => !r.finished); t += STEP) {
    spout.drift([racers[0]], STEP);
    for (const r of racers) {
      const before = { x: r.x, z: r.z };
      let input = aiInput(r, storm, racers, 'normal', r.id ? 0.4 : 0.5);
      if (r.id && dodging) input = spout.dodge(r, input, 'normal');
      stepRacer(r, input, storm, t, STEP);
      const now = spout.holds(r, t);
      if (now && !held[r.id]) hits[r.id]++;
      held[r.id] = now;
      spout.lift(r, t, STEP);
      updateProgress(r, before, storm, t, 3);
    }
    for (let a = 0; a < 6; a++) for (let b = a + 1; b < 6; b++) collideRacers(racers[a], racers[b]);
  }
  expect(racers.every((r) => r.finished)).toBe(true);
  expect(racers.every((r) => r.recovery.crashes === 0)).toBe(true);
  return {
    player: hits[0],
    rivals: hits.slice(1).reduce((a, b) => a + b),
    lost: racers[0].laps[2] - racers[0].laps[1],
  };
}
it('crosses in front of the player in the last lap, and rivals mostly find a way around', () => {
  let player = 0,
    rivals = 0,
    blind = 0;
  for (const swerve of [0.1, 0.7]) {
    const run = lastLap(swerve, true);
    player += run.player;
    rivals += run.rivals;
    blind += lastLap(swerve, false).rivals;
    // A hit hurts, but the race is not over.
    if (run.player) expect(run.lost / run.player).toBeLessThan(8);
  }
  expect(player).toBeGreaterThanOrEqual(2);
  expect(rivals).toBeLessThan(blind);
}, 60000);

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
  for (let tick = -FLYOVER * 120; tick < 960; tick++) {
    if (tick === 0) expect(host.spout.state[0]).toBe(0);
    if (tick === 420) {
      const r = host.racers[1];
      Object.assign(r, approach(host.spout, 0.5, 28), { id: 1, name: r.name, color: r.color });
    }
    host.step(neutral);
    client.step({ ...neutral, throttle: 1 });
    top = Math.max(top, client.player.y);
  }
  expect(client.spout.position.x).toBeCloseTo(host.spout.position.x, 0);
  expect(client.spout.position.z).toBeCloseTo(host.spout.position.z, 0);
  expect(client.spout.state[1]).toBe(host.spout.state[1]);
  expect(top).toBeGreaterThan(20);
});
