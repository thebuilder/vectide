import { expect, it } from 'vitest';
import { aiInput, createRacer, stepRacer, updateProgress } from '../src/game/physics';
import { rivalDrive } from '../src/game/rival-pace';
import { TRACKS } from '../src/game/tracks';

it.each(TRACKS)(
  'takes every gate on $name flat out, whatever the swell',
  (track) => {
    for (const offset of [0, 13, 29]) {
      const r = createRacer(track, 1),
        dt = 1 / 120;
      for (let frame = 0; frame < 120 * 90 && !r.finished; frame++) {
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
        updateProgress(r, before, track, time, 1);
        expect(time - r.lastProgress).toBeLessThan(15);
      }
      expect(r.finished).toBe(true);
    }
  },
  30000,
);
