import { expect, it } from 'vitest';
import {
  aiInput,
  angle,
  createRacer,
  stepRacer,
  updateProgress,
  type Input,
} from '../src/game/physics';
import { TRACKS } from '../src/game/tracks';

const dt = 1 / 120;
it.each([TRACKS[1], TRACKS[2]])('$name has one ramp that fits a flip and a fair lap', (track) => {
  const ramp = track.ramps[0],
    r = createRacer(track, 0);
  let flight = 0,
    done = false;
  for (let i = 0; i < 120 * 70 && r.laps.length < 1; i++) {
    const before = { x: r.x, z: r.z };
    const along = (r.x - ramp.x) * ramp.tx + (r.z - ramp.z) * ramp.tz;
    const side = (r.z - ramp.z) * ramp.tx - (r.x - ramp.x) * ramp.tz;
    let input: Input = aiInput(r, track, [r]);
    if (!done && Math.abs(side) < 30 && along > -65 && along < 0) {
      // Line up like a rider who wants the ramp, then load a stunt on the deck.
      const reach = Math.min(0, along + 20);
      const heading = Math.atan2(ramp.x + ramp.tx * reach - r.x, ramp.z + ramp.tz * reach - r.z);
      const steer = Math.max(-1, Math.min(1, angle(heading - r.yaw) * 2.6));
      input = { throttle: 1, brake: 0, steer: r.onRamp ? 0 : steer, lean: 0 };
    }
    if (r.onRamp) input = { throttle: 1, brake: 0, steer: 0, lean: 0, trick: 1 };
    if (r.air.armed) {
      flight += dt;
      input = {
        throttle: 1,
        brake: 0,
        steer: 0,
        lean: Math.abs(r.air.pitch) < Math.PI * 2 - 0.75 ? 1 : 0,
      };
    }
    stepRacer(r, input, track, i * dt, dt);
    if (r.air.message) done = true;
    updateProgress(r, before, track, i * dt, 3);
  }
  expect(flight).toBeGreaterThan(1.4);
  expect(r.air.landings).toBe(1);
  expect(r.recovery.crashes).toBe(0);
  expect(r.recovered).toBe(false);
  expect(r.laps[0]).toBeLessThan(56);
});
it.each([TRACKS[1], TRACKS[2]])('rivals ride past the ramp on $name', (track) => {
  const racers = Array.from({ length: 6 }, (_, id) => createRacer(track, id));
  let ramps = 0;
  for (let i = 0; i < 120 * 55; i++)
    for (const r of racers) {
      const before = { x: r.x, z: r.z };
      stepRacer(r, aiInput(r, track, racers), track, i * dt, dt);
      updateProgress(r, before, track, i * dt, 3);
      if (r.onRamp) ramps++;
    }
  expect(ramps).toBe(0);
  for (const r of racers) expect(r.recovery.crashes).toBe(0);
});
