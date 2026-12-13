import { expect, it } from 'vitest';
import { createRacer, restingHeight, stepRacer } from '../src/game/physics';
import { TRACKS } from '../src/game/tracks';
import { waterHeight } from '../src/game/water';

const dt = 1 / 120;
const drive = { throttle: 1, brake: 0, steer: 0, lean: 0 };

it.each([1, 2.8])('links both Palm ramps with engine power %s', (power) => {
  const track = TRACKS[0];
  const ramp = track.ramps[0];
  const r = Object.assign(createRacer(track, 0), {
    x: ramp.x - ramp.tx * 18,
    z: ramp.z - ramp.tz * 18,
    yaw: Math.atan2(ramp.tx, ramp.tz),
    vx: ramp.tx * 26,
    vz: ramp.tz * 26,
    boost: power > 1 ? 4 : 0,
    boostPower: power,
  });
  r.y = waterHeight(r.x, r.z, 0, track) + restingHeight;
  let decks = 0,
    peak = 0,
    landed = false;
  for (let frame = 1; frame <= 6 / dt; frame++) {
    const onDeck = r.onRamp,
      airtime = r.body.airtime,
      speed = Math.hypot(r.vx, r.vz);
    stepRacer(r, drive, track, frame * dt, dt);
    if (!onDeck && r.onRamp) decks++;
    if (decks === 2) break;
    if (!decks) continue;
    peak = Math.max(peak, r.y);
    if (!landed && r.wet) {
      expect(airtime).toBeGreaterThan(1.9);
      expect(airtime).toBeLessThan(2.4);
      expect(Math.abs(r.pitch)).toBeLessThan(0.15);
      expect(Math.hypot(r.vx, r.vz)).toBeGreaterThan(speed * 0.9);
      landed = true;
    }
    if (landed) {
      expect(r.wet).toBeGreaterThan(0);
      expect(r.y - waterHeight(r.x, r.z, frame * dt, track)).toBeGreaterThan(-0.4);
    }
  }
  expect(peak).toBeGreaterThan(7);
  expect(peak).toBeLessThan(9);
  expect(landed).toBe(true);
  expect(decks).toBe(2);
  expect(r.recovery.crashes).toBe(0);
});

it('lets the rider bank and pull back after a wake throws them up, then level out on release', () => {
  const track = {
    ...TRACKS[0],
    wave: 0,
    waveZones: [],
    shore: undefined,
    land: [],
    obstacles: [],
    ramps: [],
    pulses: [{ kind: 5, age: 0, x: 0, z: 12, yaw: Math.PI }],
    pulseTime: 0,
  };
  const r = Object.assign(createRacer(track, 0), { x: 0, z: 0, y: 0.27, yaw: 0, vz: 26 });
  let pitch = 0,
    bank = 0,
    airtime = 0;
  for (let frame = 0; frame < 4 / dt; frame++) {
    const pulling = r.body.airtime > 0 && r.body.airtime < 0.55;
    const input = { throttle: 0, brake: 0, lean: pulling ? 1 : 0, steer: pulling ? 1 : 0 };
    stepRacer(r, input, track, frame * dt, dt);
    if (airtime > 0 && r.wet) break;
    if (pulling) {
      pitch = Math.max(pitch, r.pitch);
      bank = Math.max(bank, -r.roll);
    }
    airtime = r.body.airtime;
  }
  expect(airtime).toBeGreaterThan(1.5);
  expect(pitch).toBeGreaterThan(0.5);
  expect(bank).toBeGreaterThan(0.2);
  expect(r.wet).toBeGreaterThan(0);
  expect(Math.abs(r.pitch)).toBeLessThan(0.12);
  expect(Math.abs(r.roll)).toBeLessThan(0.06);
  expect(r.recovery.crashes).toBe(0);
});
