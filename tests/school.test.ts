import { expect, it } from 'vitest';
import { launch } from '../src/game/launch';
import { Pickups } from '../src/game/pickups';
import {
  aiInput,
  createRacer,
  stepRacer,
  updateProgress,
  type Input,
  type Racer,
} from '../src/game/physics';
import { LESSONS, SCHOOL, School } from '../src/game/school';
import { stepTows } from '../src/game/slipstream';
import { nearestPoint } from '../src/game/tracks';

const dt = 1 / 120;
/** A rider who does what the card says, and the instructor. */
function ride(school: School, seconds: number, follow = true) {
  const racers = [createRacer(SCHOOL, 0), createRacer(SCHOOL, 1)],
    [r, coach] = racers;
  let items = new Pickups(SCHOOL, false),
    grid = -1,
    lesson = '';
  const log: string[] = [];
  school.onGrid = () => {
    Object.assign(r, createRacer(SCHOOL, 0));
    grid = 0;
  };
  const drive = (x: Racer): Input => aiInput(x, SCHOOL, [x], 'normal');
  for (let i = 0; i < seconds * 120 && !school.complete; i++) {
    const t = i * dt;
    if (log.at(-1) !== school.cue) log.push(school.cue);
    const input = { ...drive(r), trick: 0 };
    if (follow) {
      if (/^drift(-hold)?$/.test(school.cue) && Math.abs(r.steer) > 0.3)
        Object.assign(input, { brake: 1, throttle: 1, steer: Math.sign(input.steer) });
      if (/-lean$/.test(school.cue))
        Object.assign(input, { lean: 1, steer: r.air.armed ? 0 : input.steer });
      if (/^flip-(hold|ride)$/.test(school.cue)) input.trick = 1;
      if (school.cue === 'dive-hold') Object.assign(input, { lean: -1, steer: 0 });
      if (school.cue === 'item-use') input.use = true;
      if (school.lesson === 'tow') {
        // Aim at the instructor's stern, as the card asks.
        const turn = Math.atan2(coach.x - r.x, coach.z - r.z) - r.yaw;
        const steer = Math.max(-1, Math.min(1, Math.atan2(Math.sin(turn), Math.cos(turn)) * 2));
        Object.assign(input, { steer, throttle: 1, brake: 0 });
      }
      if (school.cue === 'item') {
        const [fx, fz] = [Math.sin(r.yaw), Math.cos(r.yaw)];
        const crate = items.boxes
          .map((b) => ({ b, ahead: (b.x - r.x) * fx + (b.z - r.z) * fz }))
          .map((c) => ({ ...c, off: Math.hypot(c.b.x - r.x, c.b.z - r.z) - c.ahead }))
          .filter((c) => c.ahead > 4 && c.ahead < 45)
          .sort((m, n) => m.off - n.off)[0]?.b;
        if (crate) {
          const turn = Math.atan2(crate.x - r.x, crate.z - r.z) - r.yaw;
          input.steer = Math.max(-1, Math.min(1, Math.atan2(Math.sin(turn), Math.cos(turn)) * 3));
        }
      }
      if (school.lesson === 'start' && grid === 0) launch(r, 1);
    }
    const held = r.item;
    if (r.item) r.item = 2;
    coach.item = 2;
    stepTows(racers, dt);
    for (const x of racers) {
      const before = { x: x.x, z: x.z };
      const control = x === r ? input : school.coachInput(x, r);
      items.use(x, !!control.use);
      stepRacer(x, control, SCHOOL, t, dt);
      updateProgress(x, before, SCHOOL, t, Infinity);
      if (x === r) {
        school.step(r, input, dt, { used: held > 0 && r.item === 0 });
        school.tick(dt / Math.max(0.3, school.pace));
      }
    }
    items.step(dt, t, racers);
    if (lesson !== school.lesson) {
      lesson = school.lesson;
      if (lesson === 'tow') {
        const p = SCHOOL.points[(nearestPoint(SCHOOL, r) + 45) % SCHOOL.points.length];
        Object.assign(coach, p, { yaw: r.yaw, vx: r.vx, vz: r.vz, nextGate: r.nextGate });
      }
      if (lesson === 'item') items = new Pickups(SCHOOL, true);
    }
  }
  return { log, r };
}

it('takes a rider who follows the card through every step', () => {
  const school = new School();
  const { log, r } = ride(school, 260);
  expect(log).toEqual(
    expect.arrayContaining([...LESSONS, 'jump-lean', 'flip-lean', 'dive-release', 'item-use']),
  );
  expect(log.filter((cue) => cue.endsWith('-again')).length).toBeLessThan(3);
  expect(school.complete).toBe(true);
  expect(r.recovery.crashes).toBe(0);
});
it('waits for the move instead of passing a rider who skips it, and can be skipped', () => {
  const school = new School();
  const { log } = ride(school, 100, false);
  expect(log).not.toContain('jump-lean');
  expect(school.lesson).toBe('drift');
  for (let i = 0; i < LESSONS.length; i++) school.skip();
  expect(school.complete).toBe(true);
});
it('slows time while a move is due and never on the start grid', () => {
  const school = new School();
  school.skip();
  school.skip();
  school.tick(10);
  const r = createRacer(SCHOOL, 0),
    ramp = SCHOOL.ramps[0];
  Object.assign(r, { x: ramp.x, z: ramp.z - 20, vz: 24, yaw: 0 });
  const input = { throttle: 1, brake: 0, steer: 0, lean: 0 };
  school.step(r, input, dt, { used: false });
  expect([school.cue, school.pace]).toEqual(['jump-lean', 0.3]);
  school.step(r, { ...input, lean: 1 }, dt, { used: false });
  expect(school.pace).toBe(1);
  for (let i = 0; i < 5; i++) school.skip();
  school.step(createRacer(SCHOOL, 0), input, dt, { used: false });
  expect([school.lesson, school.pace]).toEqual(['start', 1]);
});
