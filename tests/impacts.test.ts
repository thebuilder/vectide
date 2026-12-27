import { describe, expect, it } from 'vitest';
import { deflect, spin } from '../src/game/deflection';
import { createRacer, stepRacer } from '../src/game/physics';
import { Pickups, projectileHeight } from '../src/game/pickups';
import { incomingThreat } from '../src/game/threat';
import { TRACKS } from '../src/game/tracks';
import { waterHeight } from '../src/game/water';

const calm = {
  ...TRACKS[0],
  wave: 0,
  waveZones: [],
  shore: undefined,
  land: [],
  obstacles: [],
  ramps: [],
};
const throttle = { throttle: 1, steer: 0, brake: 0, lean: 0 };

describe('wall contact', () => {
  it('turns the bow away from the wall on either side and ignores a stern contact', () => {
    const left = createRacer(calm, 0),
      right = createRacer(calm, 0),
      stern = createRacer(calm, 0);
    // Wall lies along +x. Both craft close on it at 45 degrees, from opposite directions.
    Object.assign(left, { yaw: Math.PI / 4 });
    Object.assign(right, { yaw: (Math.PI * 3) / 4 });
    Object.assign(stern, { yaw: -Math.PI / 2 });
    for (const r of [left, right, stern]) deflect(r, 1, 0, 15);
    expect(left.yawVelocity).toBeLessThan(0);
    expect(right.yawVelocity).toBeGreaterThan(0);
    expect(stern.yawVelocity).toBe(0);
  });
  it('limits the spin from repeated hits', () => {
    const r = createRacer(calm, 0);
    for (let i = 0; i < 20; i++) spin(r, 2);
    expect(r.yawVelocity).toBe(2.6);
  });
  it.each([20, 45, 70])('regains speed after a %s degree hit with the throttle held', (degrees) => {
    const track = {
      ...calm,
      land: [
        {
          name: 'Test quay',
          kind: 'dock' as const,
          x: 40,
          z: 0,
          height: 4,
          outline: [
            { x: 20, z: -500 },
            { x: 60, z: -500 },
            { x: 60, z: 500 },
            { x: 20, z: 500 },
          ],
        },
      ],
    };
    const r = createRacer(track, 0),
      yaw = (degrees * Math.PI) / 180;
    Object.assign(r, { x: 0, z: 0, yaw, vx: Math.sin(yaw) * 24, vz: Math.cos(yaw) * 24 });
    let hit = Infinity,
      recovered = Infinity;
    for (let f = 0; f < 120 * 5; f++) {
      stepRacer(r, throttle, track, f / 120, 1 / 120);
      if (hit === Infinity && r.body.impact > 0 && r.x > 15) hit = f;
      if (f > hit + 12 && Math.hypot(r.vx, r.vz) > 20) recovered = Math.min(recovered, f);
    }
    expect(hit).toBeLessThan(400);
    expect((recovered - hit) / 120).toBeLessThan(2.5);
    expect(r.x).toBeLessThan(21);
  });
});

describe('torpedoes', () => {
  function shot(kind: number) {
    const items = new Pickups(calm, true, () => 0.5);
    const racers = [createRacer(calm, 0), createRacer(calm, 1)];
    Object.assign(racers[0], { x: 0, z: 0, yaw: 0, vx: 0, vz: 24, item: kind });
    Object.assign(racers[1], { x: 0, z: 25, yaw: 0, vx: 0, vz: 24, boost: 3, boostPower: 1.65 });
    for (const r of racers) r.y = waterHeight(r.x, r.z, 0, calm) + 0.4;
    items.use(racers[0], true);
    return { items, racers };
  }
  it('a hit from behind costs speed, boost and heading, and the blast gives none back', () => {
    const { items, racers } = shot(1);
    const victim = racers[1];
    let fastest = 0,
      struck = false;
    for (let f = 0; f < 240; f++) {
      const time = f / 120;
      const sea = { ...calm, pulses: items.surface.pulses, pulseTime: items.surface.pulseTime };
      for (const r of racers) stepRacer(r, throttle, sea, time, 1 / 120);
      items.step(1 / 120, time, racers);
      if (!struck && victim.boost === 0) {
        struck = true;
        expect(Math.hypot(victim.vx, victim.vz)).toBeLessThan(18);
        expect(Math.abs(victim.yawVelocity)).toBeGreaterThan(1);
      }
      if (struck && f < 150) fastest = Math.max(fastest, Math.hypot(victim.vx, victim.vz));
    }
    expect(struck).toBe(true);
    expect(fastest).toBeLessThan(24);
  });
  it('stay close enough to the Storm swell to reach a hull on it', () => {
    const storm = TRACKS[2];
    const items = new Pickups(storm, true);
    for (let i = 0; i < 200; i++) {
      const effect = { id: 1, kind: 1, owner: 0, x: 60 + i, z: 100, yaw: 0, age: 0, hit: 0 };
      const depth =
        waterHeight(effect.x, effect.z, i, storm) - projectileHeight(effect, i, items.surface);
      expect(depth).toBeCloseTo(0.35);
    }
  });
});

describe('torpedo warning', () => {
  const items = new Pickups(calm, true);
  const player = { ...createRacer(calm, 0), x: 0, z: 0, yaw: 0 };
  const effect = { id: 1, kind: 1, owner: 3, x: 0, z: -40, yaw: 0, age: 0, hit: 0 };
  it('reports a torpedo closing from behind', () => {
    items.state.effects = [effect];
    const threat = incomingThreat(items, player)!;
    expect(threat.distance).toBe(40);
    expect(Math.abs(threat.bearing)).toBeCloseTo(Math.PI);
  });
  it.each([
    ['fired by the player', { owner: 0 }],
    ['heading away', { yaw: Math.PI }],
    ['running wide', { x: 9 }],
    ['out of range', { z: -90 }],
    ['a mine', { kind: 3 }],
  ])('ignores one that is %s', (_, change) => {
    items.state.effects = [{ ...effect, ...change }];
    expect(incomingThreat(items, player)).toBeUndefined();
  });
  it('puts a seeker from the right on the right', () => {
    // At yaw 0 the bow points along +z, and screen right is -x.
    items.state.effects = [{ ...effect, kind: 2, x: -30, z: 0, yaw: Math.PI / 2 }];
    expect(incomingThreat(items, player)!.bearing).toBeCloseTo(Math.PI / 2);
  });
});
