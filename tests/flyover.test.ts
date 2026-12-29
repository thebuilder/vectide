import { expect, it } from 'vitest';
import { routePath } from '../src/course-intro';
import { FLYOVER, FLYOVERS, STILL, flyoverPose } from '../src/game/flyover';
import { createRacer, floatAt, stepRacer } from '../src/game/physics';
import { TRACKS, type Track } from '../src/game/tracks';
import { waterHeight } from '../src/game/water';
import { NetworkRace } from '../src/multiplayer/race';
import { NEUTRAL } from '../src/multiplayer/protocol';

const inside = ({ outline }: Track['land'][number], x: number, z: number) =>
  outline.reduce((odd, a, i) => {
    const b = outline[(i + 1) % outline.length];
    return a.z > z !== b.z > z && x < a.x + ((z - a.z) * (b.x - a.x)) / (b.z - a.z) ? !odd : odd;
  }, false);
const ride = (track: Track) => {
  const r = createRacer(track, 0, 5),
    [sin, cos] = [Math.sin(r.yaw), Math.cos(r.yaw)];
  return {
    rider: r,
    pose: {
      position: { x: r.x - sin * 7.2, y: r.y + 2.9, z: r.z - cos * 7.2 },
      target: { x: r.x + sin * 4, y: r.y + 0.6, z: r.z + cos * 4 },
      fov: 58,
    },
  };
};
for (const track of TRACKS) {
  const { rider, pose } = ride(track),
    at = (time: number, reduced = false) =>
      flyoverPose(track.id, time, rider, pose, 16 / 9, reduced);
  it(`shows ${track.name} from above the water and outside the scenery`, () => {
    expect(FLYOVERS[track.id]).toHaveLength(2);
    for (let t = 0; t <= FLYOVER; t += 0.1) {
      const { x, y, z } = at(t).position,
        name = `${t.toFixed(1)} s at ${x.toFixed(0)}, ${z.toFixed(0)}`;
      expect(y - waterHeight(x, z, t, track), name).toBeGreaterThan(0.8);
      for (const land of track.land)
        if (inside(land, x, z))
          expect(y, `${name} in ${land.name}`).toBeGreaterThan(land.height + 2);
    }
  });
  it(`ends behind the rider on ${track.name}, slowing down on the way`, () => {
    const end = at(FLYOVER),
      step = (a: number, b: number) => {
        const [p, q] = [at(a).position, at(b).position];
        return Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);
      };
    for (const key of ['position', 'target'] as const)
      for (const axis of ['x', 'y', 'z'] as const)
        expect(end[key][axis]).toBeCloseTo(pose[key][axis], 6);
    expect(end.fov).toBeCloseTo(pose.fov, 6);
    expect(step(FLYOVER - 0.05, FLYOVER)).toBeLessThan(0.1);
    // One still picture, and then the grid.
    expect(at(0, true)).toEqual(at(STILL - 0.01, true));
    expect(at(STILL, true).position).toEqual(pose.position);
  });
}
it('draws the whole route inside its box', () => {
  for (const track of TRACKS) {
    const numbers = routePath(track)
      .match(/-?[\d.]+/g)!
      .map(Number);
    expect(numbers.length).toBeGreaterThan(100);
    numbers.forEach((n, i) => {
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThanOrEqual(i % 2 ? 160 : 200);
    });
  }
});
it('shows everyone online the course before the same countdown', () => {
  const members = [0, 1].map((slot) => ({ slot, name: `R${slot}`, color: slot, ready: true })),
    race = new NetworkRace(TRACKS[0], members as never, 0, true);
  race.running = true;
  expect(race.countdown).toBe(FLYOVER + 3);
  const grid = race.racers.map(({ x, z }) => ({ x, z }));
  for (let i = 0; i < FLYOVER * 120; i++) race.step({ ...NEUTRAL, throttle: 1 });
  expect(race.countdown).toBe(3);
  expect(race.time).toBe(0);
  race.racers.forEach(({ x, z }, i) => expect({ x, z }).toEqual(grid[i]));
});

it.each(TRACKS)('keeps the grid on the water of $id whenever the flyover is skipped', (track) => {
  let highest = 0;
  for (let skip = 0.25; skip < FLYOVER; skip += 0.5)
    for (let slot = 0; slot < 6; slot++) {
      const r = createRacer(track, slot),
        grid = { x: r.x, z: r.z, yaw: r.yaw, vx: 0, vz: 0 };
      const wait = (from: number, seconds: number) => {
        floatAt(r, track, from);
        for (let t = from; t < from + seconds; t += 1 / 60) {
          stepRacer(r, { ...NEUTRAL, brake: 1 }, track, t, 1 / 60);
          Object.assign(r, grid);
          highest = Math.max(highest, r.y - waterHeight(r.x, r.z, t, track));
        }
      };
      wait(-FLYOVER, skip);
      wait(0, 1.5);
    }
  expect(highest).toBeLessThan(0.4);
});
