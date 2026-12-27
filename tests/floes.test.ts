import { describe, expect, it } from 'vitest';
import { CALVED, CALVING, calvingAt, calvingWave } from '../src/game/calving';
import { blockPose, iceGeometry } from '../src/game/ice';
import { aiInput, createRacer, stepRacer, updateProgress, type Input } from '../src/game/physics';
import { Pickups } from '../src/game/pickups';
import { nearestOnLeg, nearestPoint, TRACKS } from '../src/game/tracks';
import { pulseHeight } from '../src/game/water-pulses';

const track = TRACKS.find((t) => t.id === 'floes')!,
  tunnel = track.sluices![0];

/** From open water to the finish, over the low jump and at the ice, with or without a dive. */
function approach(dive: boolean, limit = 12) {
  const r = createRacer(track, 0),
    start = 105;
  Object.assign(r, {
    x: tunnel.x - tunnel.tx * start,
    z: tunnel.z - tunnel.tz * start,
    yaw: Math.atan2(tunnel.tx, tunnel.tz),
    vx: tunnel.tx * 24,
    vz: tunnel.tz * 24,
    nextGate: 0,
    passed: 6,
  });
  let deepest = 0,
    through = false;
  for (let f = 0; f < 120 * limit && !r.finished; f++) {
    const before = { x: r.x, z: r.z },
      along = (r.x - tunnel.x) * tunnel.tx + (r.z - tunnel.z) * tunnel.tz,
      input: Input = { throttle: 1, brake: 0, steer: 0, lean: dive && along < 6 ? 1 : 0 };
    const heading = Math.atan2(tunnel.tx, tunnel.tz) - r.yaw;
    input.steer = Math.max(-1, Math.min(1, Math.atan2(Math.sin(heading), Math.cos(heading)) * 2));
    stepRacer(r, input, track, f / 120, 1 / 120);
    updateProgress(r, before, track, f / 120, 1);
    through ||= along > tunnel.thickness / 2 + 2;
    deepest = Math.min(deepest, r.y);
  }
  return { r, through, deepest };
}

describe('Ice Floes', () => {
  it('lets a diver under the ice bridge and stops everyone on the surface', () => {
    expect(approach(true).through).toBe(true);
    expect(approach(false).through).toBe(false);
  });

  it('keeps rivals on their own lane between the floes, where two lanes run side by side', () => {
    // Between the second and third hairpin the lane back is closer than the one ahead.
    const next = track.gates.findIndex((gate) => gate.name === 'Second hairpin'),
      from = track.gates[next - 1].routeIndex!,
      to = track.gates[next].routeIndex!;
    let confused = 0;
    for (let i = from; i <= to; i += 4)
      for (const side of [-40, 40]) {
        const p = track.points[i],
          q = track.points[(i + 1) % track.points.length],
          length = Math.hypot(q.x - p.x, q.z - p.z),
          at = { x: p.x + ((q.z - p.z) / length) * side, z: p.z - ((q.x - p.x) / length) * side };
        const found = nearestOnLeg(track, at, next),
          ahead = (found - from + track.points.length) % track.points.length,
          limit = to - from + (90 * track.points.length) / track.length;
        expect(
          ahead <= limit ||
            ahead >= track.points.length - (50 * track.points.length) / track.length,
        ).toBe(true);
        if (nearestPoint(track, at) !== found) confused++;
      }
    expect(confused).toBeGreaterThan(0);
  });

  it('drops ice at the same moments for everyone, and warns before each wave', () => {
    const cracks: number[] = [];
    let last = calvingAt(0).slot;
    for (let t = 0; t < 180; t += 0.05) {
      const { slot, age } = calvingAt(t);
      if (age >= 0 && slot !== last) {
        cracks.push(t);
        last = slot;
      }
      const wave = calvingWave(t);
      if (wave) {
        expect(wave.kind).toBe(CALVED);
        expect(age).toBeGreaterThanOrEqual(CALVING.lands);
      }
    }
    expect(cracks.length).toBeGreaterThanOrEqual(5);
    for (let i = 1; i < cracks.length; i++) {
      expect(cracks[i] - cracks[i - 1]).toBeGreaterThan(15);
      expect(cracks[i] - cracks[i - 1]).toBeLessThan(40);
    }
    // The block meets the water when the wave starts.
    expect(blockPose(0).y).toBeGreaterThan(8);
    expect(blockPose(CALVING.lands - 0.01).y).toBeLessThan(0.5);
    expect(blockPose(CALVING.lands - 0.01).y).toBeGreaterThan(-0.5);
  });

  it('raises one crest that rolls across the course and lifts a craft', () => {
    let t = 0;
    while (calvingAt(t).age < CALVING.lands || !calvingWave(t)) t += 0.05;
    const { x } = calvingAt(t);
    const highest = (seconds: number) => {
      const wave = calvingWave(t + seconds);
      let top = { height: 0, away: 0 };
      if (wave)
        for (let away = 2; away < 140; away++) {
          const height = pulseHeight(x, CALVING.z + away, wave.age, wave);
          if (height > top.height) top = { height, away };
        }
      return top;
    };
    const [near, far] = [highest(2), highest(5)];
    expect(near.height).toBeGreaterThan(1);
    expect(near.height).toBeLessThan(3);
    expect(far.away).toBeGreaterThan(near.away + 30);
    expect(far.height).toBeLessThan(near.height);
    expect(calvingWave(t + 20)?.age ?? Infinity).not.toBeLessThan(9);

    const items = new Pickups(track, false);
    const ride = (withWave: boolean) => {
      const r = createRacer(track, 0);
      Object.assign(r, { x, z: CALVING.z + 45, yaw: Math.PI, vx: 0, vz: -5 });
      let top = -Infinity;
      for (let f = 0; f < 120 * 5; f++) {
        items.waterTime = t + f / 120;
        const surface = withWave ? items.surface : track.wave;
        stepRacer(
          r,
          { throttle: 0.2, brake: 0, steer: 0, lean: 0 },
          track,
          t + f / 120,
          1 / 120,
          1,
          surface,
        );
        top = Math.max(top, r.y);
      }
      return top;
    };
    expect(ride(true)).toBeGreaterThan(ride(false) + 0.6);
  });

  it('never throws a wave on the other courses', () => {
    for (const other of TRACKS.filter((t) => t !== track)) {
      const items = new Pickups(other, false);
      for (let time = 0; time < 60; time += 0.5) {
        items.waterTime = time;
        expect(items.surface.pulses?.some((pulse) => pulse.kind === CALVED) ?? false).toBe(false);
      }
    }
  });

  it('builds closed ice whose waterline is where a craft hits it', () => {
    for (const [i, land] of track.land.entries()) {
      const geometry = iceGeometry(land, i),
        at = geometry.getAttribute('position');
      for (let j = 0; j < at.count; j++) {
        expect(Number.isFinite(at.getX(j) + at.getY(j) + at.getZ(j))).toBe(true);
        if (Math.abs(at.getY(j) - 0.1) > 1e-3) continue;
        const [x, z] = [at.getX(j), at.getZ(j)];
        const away = Math.min(
          ...land.outline.map((p, k) => {
            const q = land.outline[(k + 1) % land.outline.length],
              [dx, dz] = [q.x - p.x, q.z - p.z],
              t = Math.max(
                0,
                Math.min(1, ((x - p.x) * dx + (z - p.z) * dz) / (dx * dx + dz * dz || 1)),
              );
            return Math.hypot(p.x + dx * t - x, p.z + dz * t - z);
          }),
        );
        expect(away, land.name).toBeLessThan(0.05);
      }
    }
  });

  it('rivals ride a clean lap with the wave rolling through', () => {
    const items = new Pickups(track, false);
    for (const difficulty of ['easy', 'normal', 'expert'] as const) {
      const r = createRacer(track, 1);
      for (let f = 0; f < 120 * 90 && !r.finished; f++) {
        const before = { x: r.x, z: r.z };
        items.waterTime = f / 120;
        stepRacer(r, aiInput(r, track, [r], difficulty), track, f / 120, 1 / 120, 1, items.surface);
        updateProgress(r, before, track, f / 120, 1);
      }
      expect(r.finished, difficulty).toBe(true);
      expect(r.recovered, difficulty).toBe(false);
    }
  });
});
