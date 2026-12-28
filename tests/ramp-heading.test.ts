import { it, expect } from 'vitest';
import { nearestPoint, TRACKS } from '../src/game/tracks';
import { calvingWave } from '../src/game/calving';
import { createRacer, stepRacer, updateProgress } from '../src/game/physics';
import { waterHeight } from '../src/game/water';
it.each(TRACKS)('ramps lead naturally toward a later route checkpoint on $name', (track) => {
  track.ramps.forEach((ramp) => {
    const index = nearestPoint(track, ramp);
    const next = track.gates.findIndex((gate) => gate.routeIndex! > index);
    expect(ramp.targetGate).toBe(next < 0 ? 0 : next);
    const r = createRacer(track, 0);
    Object.assign(r, {
      x: ramp.x - ramp.tx * 18,
      z: ramp.z - ramp.tz * 18,
      yaw: Math.atan2(ramp.tx, ramp.tz),
      vx: ramp.tx * 22,
      vz: ramp.tz * 22,
    });
    r.y = waterHeight(r.x, r.z, 0, track) + 0.6;
    r.nextGate = ramp.targetGate!;
    let touched = false,
      landed = false;
    for (let frame = 0; frame < 120 * 4; frame++) {
      const before = { x: r.x, z: r.z };
      stepRacer(r, { throttle: 1, steer: 0, brake: 0, lean: 0 }, track, frame / 120, 1 / 120);
      updateProgress(r, before, track, frame / 120, 3);
      touched ||= r.onRamp;
      landed ||= touched && !r.onRamp && r.wet > 0;
      const gate = track.gates[ramp.targetGate!];
      // A straight takeoff cannot put the rider behind an unmet checkpoint plane.
      if (r.passed === 0)
        expect((r.x - gate.x) * gate.tx + (r.z - gate.z) * gate.tz).toBeLessThan(12);
    }
    expect(touched).toBe(true);
    expect(landed).toBe(true);
  });
});

it.each(TRACKS)('enters the submerged slope without a vertical snap on $name', (track) => {
  for (const ramp of track.ramps) {
    const r = createRacer(track, 0);
    Object.assign(r, {
      x: ramp.x - ramp.tx * (ramp.length / 2 + 2),
      z: ramp.z - ramp.tz * (ramp.length / 2 + 2),
      yaw: Math.atan2(ramp.tx, ramp.tz),
      vx: ramp.tx * 18,
      vz: ramp.tz * 18,
    });
    r.y = waterHeight(r.x, r.z, 0, track) + 0.6;
    let contacted = false;
    for (let i = 0; i < 120 * 4; i++) {
      const before = r.y,
        wasOnRamp = r.onRamp;
      stepRacer(r, { throttle: 1, steer: 0, brake: 0, lean: 0 }, track, i / 120, 1 / 120);
      if (r.onRamp && !wasOnRamp) {
        contacted = true;
        expect(r.y - before).toBeLessThan(0.15);
      }
    }
    expect(contacted).toBe(true);
    // Deep enough for the lowest trough. The low jumps in front of a dive start less deep.
    expect(ramp.baseHeight).toBeLessThan(ramp.height < 5 ? -2.5 : -4);
  }
});

it('leaves each straight ramp quickly and settles before reaching the next one', () => {
  const track = TRACKS[0];
  for (const ramp of track.ramps.filter((r) => r.tx === -1)) {
    const r = createRacer(track, 0);
    Object.assign(r, {
      x: ramp.x - ramp.tx * 18,
      z: ramp.z - ramp.tz * 18,
      yaw: Math.atan2(ramp.tx, ramp.tz),
      vx: ramp.tx * 22,
      vz: ramp.tz * 22,
    });
    r.y = waterHeight(r.x, r.z, 0, track) + 0.6;
    let deckTime = 0,
      airborne = false,
      landed = false;
    for (let i = 0; i < 120 * 4; i++) {
      stepRacer(r, { throttle: 1, steer: 0, brake: 0, lean: 0 }, track, i / 120, 1 / 120);
      if (r.onRamp) deckTime += 1 / 120;
      if (deckTime > 0 && !r.onRamp && r.wet === 0) airborne = true;
      if (airborne && r.wet > 0) {
        landed = true;
        break;
      }
    }
    expect(deckTime).toBeGreaterThan(0.15);
    expect(deckTime).toBeLessThan(0.7);
    expect(landed).toBe(true);
    expect(Math.hypot(r.x - ramp.x, r.z - ramp.z)).toBeLessThan(80);
  }
});

it.each(TRACKS)('keeps every jump on $name above the waves', (track) => {
  for (const ramp of track.ramps) {
    const lip = {
      x: ramp.x + (ramp.tx * ramp.length) / 2,
      z: ramp.z + (ramp.tz * ramp.length) / 2,
    };
    let highest = -Infinity;
    for (let t = 0; t < 120; t += 0.25) {
      const pulses = track.id === 'floes' ? [calvingWave(t)] : [];
      highest = Math.max(highest, waterHeight(lip.x, lip.z, t, { ...track, pulses, pulseTime: t }));
    }
    expect(ramp.baseHeight + ramp.height - highest).toBeGreaterThan(0.6);
  }
});
