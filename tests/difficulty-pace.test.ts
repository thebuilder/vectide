import { expect, it } from 'vitest';
import { TRACKS } from '../src/game/tracks';
import {
  createRacer,
  stepRacer,
  aiInput,
  updateProgress,
  type Difficulty,
} from '../src/game/physics';
it.each(TRACKS)('Normal is competitive and difficulties stay ordered on $name', (track) => {
  const laps = {} as Record<Difficulty, number>;
  for (const difficulty of ['easy', 'normal', 'expert'] as Difficulty[]) {
    const r = createRacer(track, 1);
    let retries = 0;
    for (let frame = 0; frame < 120 * 240 && !r.finished; frame++) {
      const previous = { x: r.x, z: r.z },
        retrying = r.approachingGate,
        input = aiInput(r, track, [r], difficulty);
      if (r.approachingGate && !retrying) retries++;
      stepRacer(r, input, track, frame / 120, 1 / 120);
      updateProgress(r, previous, track, frame / 120, 1);
    }
    expect(r.finished).toBe(true);
    expect(r.recovered).toBe(false);
    expect(retries).toBeLessThan(3);
    laps[difficulty] = r.laps[0];
  }
  expect(laps.normal).toBeGreaterThan(track.id === 'storm' ? 40 : 45);
  // The newer courses are longer. Estuary Run makes up for it with one lap less.
  expect(laps.normal).toBeLessThan(
    track.id === 'estuary' ? 90 : ['spillway', 'floes'].includes(track.id) ? 65 : 55,
  );
  expect(laps.normal).toBeLessThan(laps.easy);
  expect(laps.expert).toBeLessThan(laps.normal);
});
