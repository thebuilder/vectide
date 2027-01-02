import { expect, it } from 'vitest';
import { FLYOVER } from '../src/game/flyover';
import { launch, launchStrength, LaunchTimer, rivalLaunch } from '../src/game/launch';
import { createRacer, stepRacer } from '../src/game/physics';
import { TRACKS } from '../src/game/tracks';
import { NEUTRAL, validCommands, type Command } from '../src/multiplayer/protocol';
import { NetworkRace } from '../src/multiplayer/race';

const go = { throttle: 1, brake: 0, steer: 0, lean: 0 },
  idle = { ...go, throttle: 0 },
  held = { ...go, brake: 1 };
type Control = typeof go;
/** Runs the countdown with one input per step and returns the strength it earned. */
const start = (control: (time: number) => Control) => {
  const timer = new LaunchTimer();
  let earned = 0,
    times = 0;
  for (let tick = -360; tick < 120; tick++) {
    const strength = timer.step(control(tick / 120), tick / 120);
    if (strength) times++;
    earned += strength;
  }
  expect(times).toBeLessThanOrEqual(1);
  return earned;
};
const press = (at: number) => start((time) => (time >= at ? go : idle));

it('rewards opening the throttle on GO, and less the further away it is', () => {
  expect(press(0)).toBe(1);
  expect(press(-0.08)).toBe(1);
  expect(press(0.08)).toBe(1);
  expect(press(-0.2)).toBeLessThan(press(-0.12));
  expect(press(0.25)).toBeGreaterThan(0);
  for (const at of [-2, -0.5, 0.4]) expect(press(at)).toBe(0);
  expect(launchStrength(-0.39)).toBeGreaterThan(0.2);
});

it('gives nothing for holding the throttle all along, tapping it, or letting go again', () => {
  expect(start(() => go)).toBe(0);
  expect(start((time) => (Math.floor((time + 3) * 8) % 2 ? go : idle))).toBe(0);
  expect(start((time) => (time > -0.1 && time < 0 ? go : idle))).toBe(0);
});

it('counts letting go of the brake, for riders with an automatic throttle', () => {
  expect(start((time) => (time < 0.05 ? held : go))).toBe(1);
});

it('launches once, and is worth about 16 m', () => {
  const travel = (strength: number) => {
    const r = createRacer(TRACKS[1], 0),
      x = r.x,
      z = r.z;
    launch(r, strength);
    for (let t = 0; t < 4; t += 1 / 120) stepRacer(r, go, TRACKS[1], t, 1 / 120);
    return Math.hypot(r.x - x, r.z - z);
  };
  const gain = travel(1) - travel(0);
  expect(gain).toBeGreaterThan(11);
  expect(gain).toBeLessThan(20);
  expect(travel(0.3)).toBeGreaterThan(travel(0));
  const r = createRacer(TRACKS[1], 0);
  launch(r, 1);
  expect(r.air.message).toBe('PERFECT START');
  r.boost = 0;
  launch(r, 1);
  expect(r.boost).toBe(0);
});

it('has easy rivals miss every start and experts time most of them', () => {
  const rate = (difficulty: 'easy' | 'normal' | 'expert') =>
    Array.from({ length: 400 }, () => rivalLaunch(difficulty)).filter(Boolean).length / 400;
  expect(rate('easy')).toBe(0);
  expect(rate('normal')).toBeGreaterThan(0.25);
  expect(rate('normal')).toBeLessThan(0.55);
  expect(rate('expert')).toBeGreaterThan(0.65);
});

it('times a guest on their own clock, however late their input arrives', () => {
  const members = [0, 1].map((slot) => ({ slot, name: `R${slot}`, color: slot, connected: true }));
  const host = new NetworkRace(TRACKS[0], members, 0, true),
    guest = new NetworkRace(TRACKS[0], members, 1, false);
  const delay = 18,
    mail: { at: number; send: () => void }[] = [];
  let now = 0;
  guest.onInput = (commands: Command[]) => {
    expect(validCommands(commands)).toBe(true);
    mail.push({ at: now + delay, send: () => host.receiveInput(1, commands) });
  };
  host.onSnapshot = (state) =>
    mail.push({ at: now + delay, send: () => guest.receiveSnapshot(state) });
  host.running = true;
  let boosted = 0;
  for (; now < FLYOVER * 120 + 720; now++) {
    for (const item of mail.filter((m) => m.at === now)) item.send();
    host.step(host.tick < 360 ? NEUTRAL : go);
    guest.step(guest.tick < 358 ? NEUTRAL : go);
    boosted = Math.max(boosted, host.racers[1].boost);
  }
  expect(host.racers[1].launched).toBe(true);
  expect(boosted).toBeGreaterThan(1.5);
  expect(host.racers[0].launched).toBe(true);
});
it.each([
  [-0.02, 1],
  [0.06, 1],
  [0.2, 0.625],
  [0.8, 0],
  [Infinity, 0],
])('times the drift button of an automatic throttle let go at %f s', (release, strength) => {
  const timer = new LaunchTimer();
  let best = 0;
  for (let time = -2; time < 2; time += 1 / 120) {
    const brake = Number(time < release);
    // The throttle stays shut before GO, and opens by itself after it.
    const throttle = Number(time > 0 || !brake);
    best = Math.max(best, timer.step({ throttle, brake, steer: 0, lean: 0 }, time));
  }
  expect(best).toBeCloseTo(strength, 1);
});

it('counts a tap on the GO button, which then is no stunt', () => {
  const tap = (at: number, from = go) =>
    start((time) => ({ ...from, trick: Number(time >= at && time < at + 0.1) }) as Control);
  expect(tap(0.02)).toBe(1);
  expect(tap(-0.09)).toBe(1);
  expect(tap(0.2)).toBeLessThan(1);
  expect(tap(0.2)).toBeGreaterThan(0);
  for (const at of [-1.5, -0.6, 0.35]) expect(tap(at)).toBe(0);
  // Held all along, or without throttle, it is not a start.
  expect(start(() => ({ ...go, trick: 1 }) as Control)).toBe(0);
  expect(tap(0, idle)).toBe(0);

  const r = createRacer(TRACKS[0], 0);
  launch(r, 1);
  for (let t = 0; t < 0.2; t += 1 / 120) stepRacer(r, { ...go, trick: 1 }, TRACKS[0], t, 1 / 120);
  expect(r.air.buffer).toBe(0);
  stepRacer(r, go, TRACKS[0], 0.2, 1 / 120);
  stepRacer(r, { ...go, trick: 1 }, TRACKS[0], 0.21, 1 / 120);
  expect(r.air.buffer).toBeGreaterThan(0);
});
