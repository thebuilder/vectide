import { expect, it } from 'vitest';
import { courseStyle } from '../src/game/course-style';
import { TRACKS, type Track } from '../src/game/tracks';
import { rivalDrive, rivalEffort } from '../src/game/rival-pace';
import { stepTows } from '../src/game/slipstream';
import {
  createRacer,
  aiInput,
  secondsBehind,
  advanceFinishLap,
  stepRacer,
  updateProgress,
  collideRacers,
  recoverRacer,
  racePosition,
  type Difficulty,
} from '../src/game/physics';
import { gatePointClear } from '../src/game/course-layout';

it.each(TRACKS)('keeps a rear-grid player identity and reset position on $name', (track) => {
  const player = createRacer(track, 0, 5);
  const grid = [player, ...Array.from({ length: 5 }, (_, i) => createRacer(track, i + 1, i))];
  expect(racePosition(player, grid, track)).toBe(6);
  expect(player.id).toBe(0);
  expect(player.name).toBe('YOU');
  expect(gatePointClear(player.x, player.z, track.land)).toBe(true);
  const start = { x: player.x, z: player.z };
  player.x += 50;
  recoverRacer(player, track, 0, 5);
  expect({ x: player.x, z: player.z }).toEqual(start);
  for (let id = 1; id < 6; id++) {
    const rival = createRacer(track, id, id - 1),
      gate = track.gates[0];
    expect((rival.x - player.x) * gate.tx + (rival.z - player.z) * gate.tz).toBeGreaterThan(0);
  }
});

it('asks more of a rival the further it trails, within the limits of its difficulty', () => {
  const track = TRACKS[1],
    player = createRacer(track, 0),
    r = createRacer(track, 1),
    effort = (behind: number, difficulty: Difficulty = 'normal') =>
      rivalEffort(r, player, behind, difficulty, 90);
  expect(effort(-10)).toBe(0);
  expect(effort(-10, 'expert')).toBeGreaterThan(0);
  expect(effort(2)).toBeGreaterThan(effort(0.5));
  expect(effort(60)).toBe(1);
  for (const difficulty of ['easy', 'normal', 'expert'] as const) {
    const relaxed = rivalDrive(difficulty, 0),
      flatOut = rivalDrive(difficulty, 1);
    expect(flatOut.cruise).toBeGreaterThan(relaxed.cruise);
    expect(flatOut.power).toBeGreaterThanOrEqual(relaxed.power);
  }
  expect(rivalDrive('expert', 1).power).toBeGreaterThan(rivalDrive('normal', 1).power);
  // The back of the field never tries as hard as the leaders.
  expect(rivalEffort(createRacer(track, 5), player, 60, 'normal', 90)).toBeLessThan(1);
  player.finished = true;
  expect(effort(60)).toBe(0);
});

/** `pace` is the effort of an expert driver in the player's seat. */
function race(track: Track, difficulty: Difficulty, pace: number) {
  const racers = Array.from({ length: 6 }, (_, id) => createRacer(track, id, (id + 5) % 6)),
    player = racers[0],
    dt = 1 / 120;
  let alone = 0,
    ridden = 0;
  for (let frame = 0; frame < 120 * 220 && !racers.every((r) => r.finished); frame++) {
    const time = frame * dt;
    stepTows(racers, dt);
    for (const r of racers) {
      const before = { x: r.x, z: r.z },
        own = r === player,
        effort = own
          ? pace
          : rivalEffort(r, player, secondsBehind(r, player, track), difficulty, time),
        style = own ? 'expert' : difficulty;
      stepRacer(
        r,
        aiInput(r, track, racers, style, effort),
        track,
        time,
        dt,
        rivalDrive(style, effort).power,
      );
      advanceFinishLap(r, before, track);
      updateProgress(r, before, track, time, courseStyle(track.id).laps);
    }
    for (let a = 0; a < 6; a++) for (let b = a + 1; b < 6; b++) collideRacers(racers[a], racers[b]);
    if (!player.finished && frame % 60 === 0) {
      ridden++;
      if (racers.slice(1).every((r) => Math.abs(secondsBehind(r, player, track)) > 4)) alone++;
    }
  }
  expect(racers.every((r) => r.finished)).toBe(true);
  expect(racers.map((r) => r.recovery.crashes)).toEqual([0, 0, 0, 0, 0, 0]);
  const gaps = racers.slice(1).map((r) => r.finishTime - player.finishTime);
  return { nearest: Math.min(...gaps.map(Math.abs)), alone: alone / ridden };
}

it.each(TRACKS)(
  'keeps a fast rider company for a whole Normal race on $name',
  (track) => {
    const { nearest, alone } = race(track, 'normal', 1);
    expect(nearest).toBeLessThan(7);
    expect(alone).toBeLessThan(0.3);
  },
  30000,
);
it.each(TRACKS)(
  'keeps the finish close at an average pace on $name',
  (track) => {
    expect(race(track, 'normal', 0.3).nearest).toBeLessThan(4);
  },
  30000,
);
it.each(TRACKS)(
  'takes every gate on $name flat out, whatever the swell',
  (track) => {
    for (const offset of [0, 13, 29]) {
      const r = createRacer(track, 1),
        dt = 1 / 120;
      for (let frame = 0; frame < 120 * 160 && !r.finished; frame++) {
        const before = { x: r.x, z: r.z },
          time = frame * dt;
        stepRacer(
          r,
          aiInput(r, track, [r], 'expert', 1),
          track,
          time + offset,
          dt,
          rivalDrive('expert', 1).power,
        );
        updateProgress(r, before, track, time, courseStyle(track.id).laps);
        expect(time - r.lastProgress).toBeLessThan(15);
      }
      expect(r.finished).toBe(true);
    }
  },
  30000,
);
