import { expect, it } from 'vitest';
import { currentAt } from '../src/game/current';
import { aiInput, createRacer, stepRacer, updateProgress } from '../src/game/physics';
import { laneFor, lanePoint } from '../src/game/rival-lanes';
import { TRACKS } from '../src/game/tracks';

const track = TRACKS.find(({ id }) => id === 'estuary')!;

it('sends some rivals into the ebb, others the next lap, and never on Easy', () => {
  const riders = (lap: number, difficulty: 'easy' | 'normal' | 'expert') =>
    [1, 2, 3, 4, 5].filter((id) =>
      laneFor(Object.assign(createRacer(track, id), { lap, nextGate: 1 }), track.lanes, difficulty),
    );
  expect(riders(1, 'easy')).toEqual([]);
  expect(riders(1, 'normal')).toEqual([2, 5]);
  expect(riders(2, 'normal')).toEqual([1, 4]);
  expect(riders(1, 'expert')).toEqual([1, 3, 5]);
  const later = Object.assign(createRacer(track, 2), { lap: 1, nextGate: 3 });
  expect(laneFor(later, track.lanes, 'normal')).toBeUndefined();
});

it('looks ahead along the lane until it ends', () => {
  const lane = {
    gates: [1],
    path: [
      { x: 0, z: 0 },
      { x: 0, z: 100 },
      { x: 50, z: 100 },
    ],
  };
  expect(lanePoint(lane, { x: 5, z: 40 }, 20)).toEqual({ x: 0, z: 60 });
  expect(lanePoint(lane, { x: 5, z: 90 }, 20)).toEqual({ x: 10, z: 100 });
  expect(lanePoint(lane, { x: 45, z: 100 }, 20)).toBeUndefined();
});

it('carries a rival through the current and every gate, faster than the usual line', () => {
  const ride = (id: number, lap: number) => {
    const r = Object.assign(createRacer(track, id), { lap });
    let carried = 0,
      arrived = 0;
    for (let i = 0; i < 120 * 60 && !arrived; i++) {
      const t = i / 120,
        before = { x: r.x, z: r.z };
      stepRacer(r, aiInput(r, track, [r], 'normal', 0.4), track, t, 1 / 120);
      updateProgress(r, before, track, t, 2);
      const flow = currentAt(r.x, r.z, track.currents);
      if (Math.hypot(flow.x, flow.z) > 3) carried += 1 / 120;
      if (r.nextGate === 3) arrived = t;
    }
    expect(r.recovery.crashes).toBe(0);
    return { carried, arrived };
  };
  // Crossing the start line counts the first lap, so rider 2 takes the lane and rider 3 does not.
  const lane = ride(2, 0),
    line = ride(3, 0);
  expect(lane.carried).toBeGreaterThan(5);
  expect(line.carried).toBeLessThan(3);
  expect(line.arrived - lane.arrived).toBeGreaterThan(0.5);
});
