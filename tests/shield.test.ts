import { describe, expect, it } from 'vitest';
import { aiUsesItem } from '../src/game/ai-items';
import { Pickups, SHIELD_SECONDS } from '../src/game/pickups';
import { createRacer } from '../src/game/physics';
import { TRACKS } from '../src/game/tracks';
import { waterHeight } from '../src/game/water';

const track = TRACKS[0];
const setup = () => {
  const items = new Pickups(track, true, () => 0.5);
  const racers = [createRacer(track, 0), createRacer(track, 1)];
  for (const r of racers)
    Object.assign(r, { x: -100, z: -150, y: waterHeight(-100, -150, 0, track) + 0.6, yaw: 0 });
  racers[1].z += 10;
  racers[1].wet = 1;
  return { items, racers };
};
describe('shield', () => {
  it('takes one torpedo and its blast, then is gone', () => {
    const { items, racers } = setup(),
      [shooter, victim] = racers;
    victim.item = 7;
    items.use(victim, true);
    expect(victim.item).toBe(0);
    expect(victim.shield).toBe(SHIELD_SECONDS);
    const fire = () => {
      shooter.item = 1;
      shooter.itemPressed = false;
      items.use(shooter, true);
      for (let i = 0; i < 90; i++) items.step(1 / 120, 0, racers);
    };
    const before = [victim.vx, victim.vz, victim.yawVelocity];
    fire();
    expect(victim.shield).toBe(0);
    expect([victim.vx, victim.vz, victim.yawVelocity]).toEqual(before);
    fire();
    expect([victim.vx, victim.vz, victim.yawVelocity]).not.toEqual(before);
  });
  it('runs out by itself', () => {
    const { items, racers } = setup();
    racers[1].shield = 0.5;
    for (let i = 0; i < 61; i++) items.step(1 / 120, 0, racers);
    expect(racers[1].shield).toBe(0);
  });
  it('is saved by rivals until something is coming', () => {
    const { racers } = setup(),
      r = racers[1];
    Object.assign(r, { item: 7, vz: 20 });
    const uses = (threat: boolean) => {
      for (let t = 1; t < 2; t += 1 / 120)
        if (aiUsesItem(r, racers, t, 1 / 120, threat)) return true;
      return false;
    };
    expect(uses(false)).toBe(false);
    expect(uses(true)).toBe(true);
  });
});
