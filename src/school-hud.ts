import { LESSONS, type Cue, type School } from './game/school';
import './school-hud.css';

type Device = 'keyboard' | 'touch' | 'gamepad';
const k = (name: string) => `<kbd>${name}</kbd>`;
const same = (text: string): Record<Device, string> => ({
  keyboard: text,
  touch: text,
  gamepad: text,
});
const TITLES = {
  steer: 'Steer',
  drift: 'Drift',
  jump: 'Big air',
  flip: 'Backflip',
  dive: 'Dive',
  tow: 'Slipstream',
  item: 'Pickups',
  start: 'Start boost',
};
/** `auto` replaces the keyboard text when the throttle is automatic. */
const CUES: Record<Cue, Record<Device, string> & { auto?: string }> = {
  steer: {
    keyboard: `Hold ${k('W')} to ride. Steer with ${k('A')} and ${k('D')} and pass between the buoys.`,
    auto: `The throttle is automatic. Steer with ${k('A')} and ${k('D')} and pass between the buoys.`,
    touch: `The throttle is automatic. Slide the ${k('STICK')} to steer between the buoys.`,
    gamepad: `Hold ${k('RT')} to ride. Steer with the ${k('LEFT STICK')} and pass between the buoys.`,
  },
  drift: {
    keyboard: `Stay on ${k('W')} and hold ${k('S')} while you steer into a turn. The tail swings out.`,
    auto: `Hold ${k('SPACE')} while you steer into a turn. The tail swings out.`,
    touch: `Hold ${k('BRAKE')} while you steer into a turn. The tail swings out.`,
    gamepad: `Stay on ${k('RT')} and hold ${k('LT')} while you steer into a turn. The tail swings out.`,
  },
  'drift-hold': same('Keep sliding until the spray changes color'),
  'drift-release': {
    keyboard: `Let go of ${k('S')} for a boost`,
    auto: `Let go of ${k('SPACE')} for a boost`,
    touch: `Let go of ${k('BRAKE')} for a boost`,
    gamepad: `Let go of ${k('LT')} for a boost`,
  },
  jump: same('Line up with the ramp on the far straight and hold your speed.'),
  'jump-lean': {
    keyboard: `Lean back. Hold ${k('SHIFT')}`,
    auto: `Lean back. Hold ${k('S')}`,
    touch: `Pull the ${k('STICK')} down`,
    gamepad: `Pull the ${k('LEFT STICK')} down`,
  },
  'jump-again': same('Come around again, and lean back before the edge.'),
  flip: same('Same ramp. This time, flip while you are in the air.'),
  'flip-hold': {
    keyboard: `Press ${k('E')}`,
    touch: `Tap ${k('STUNT')}`,
    gamepad: `Press ${k('RB')}`,
  },
  'flip-ride': same('Now jump. The craft flips and levels out by itself'),
  'flip-lean': {
    keyboard: `Hold ${k('W')} ${k('A')} ${k('S')} or ${k('D')} to turn it yourself, for a longer boost`,
    touch: `Push the ${k('STICK')} to turn it yourself, for a longer boost`,
    gamepad: `Push the ${k('LEFT STICK')} to turn it yourself, for a longer boost`,
  },
  'flip-level': {
    keyboard: 'Let go to land level',
    touch: `Let go of the ${k('STICK')} to land level`,
    gamepad: `Let go of the ${k('LEFT STICK')} to land level`,
  },
  'flip-again': same('Not quite. Come around and try it again.'),
  dive: same('Same ramp. Push the bow down in the air and hold it into the water.'),
  'dive-hold': {
    keyboard: `Lean forward. Hold ${k('C')} into the water`,
    auto: `Lean forward. Hold ${k('W')} into the water`,
    touch: `Push the ${k('STICK')} up and hold it into the water`,
    gamepad: `Push the ${k('LEFT STICK')} up and hold it into the water`,
  },
  'dive-release': {
    keyboard: `Let go of ${k('C')} to leap out`,
    auto: `Let go of ${k('W')} to leap out`,
    touch: `Let go of the ${k('STICK')} to leap out`,
    gamepad: `Let go of the ${k('LEFT STICK')} to leap out`,
  },
  'dive-again': same(
    'Not deep enough. Come around, and push forward in the air, not before the ramp.',
  ),
  tow: same('Follow close behind the rider ahead. Their wake pulls you past top speed.'),
  item: same('Ride through one of the glowing crates.'),
  'item-use': {
    keyboard: `Press ${k('Q')} to fire`,
    touch: `Tap ${k('USE')} to fire`,
    gamepad: `Press ${k('LB')} to fire`,
  },
  start: {
    keyboard: `Let go of ${k('W')}. Press it again right on GO.`,
    auto: `Hold ${k('SPACE')}. Let go right on GO.`,
    touch: `Hold ${k('BRAKE')}. Let go right on GO.`,
    gamepad: `Let go of ${k('RT')}. Press it again right on GO.`,
  },
  'start-again': same('Missed it. Watch the count and try again.'),
};
/** Cues for this very moment are larger, because time has slowed down for them. */
const NOW = /-(lean|hold|release|level|use)$/;

export const schoolHud = `
<section id="school-card" hidden aria-label="Riding school">
  <header><h2 id="school-title"></h2><span id="school-count"></span><button id="school-skip" class="quiet">SKIP</button></header>
  <p id="school-cue" role="status"></p>
  <div class="school-steps" aria-hidden="true">${LESSONS.map(() => '<i></i>').join('')}</div>
</section>
<dialog id="school-done" aria-labelledby="school-done-title"><h2 id="school-done-title">Ready to race</h2><p>Every move works the same in a race, without the slow motion.</p><button id="school-race" class="primary">PICK A COURSE</button><button id="school-again" class="quiet">RIDE THE SCHOOL AGAIN</button></dialog>`;

export class SchoolHud {
  private card = document.getElementById('school-card')!;
  private title = document.getElementById('school-title')!;
  private count = document.getElementById('school-count')!;
  private cue = document.getElementById('school-cue')!;
  private steps = [...this.card.querySelectorAll<HTMLElement>('.school-steps i')];
  private shown = '';

  update(school: School | undefined, active: boolean, autoThrottle: boolean) {
    this.card.hidden = !school || !active || school.complete;
    if (!school || this.card.hidden) return;
    const device = (document.body.dataset.input ?? 'keyboard') as Device,
      next = [school.cue, school.praised, device, autoThrottle].join();
    this.steps.forEach((step, i) => {
      const done = i + 1 < school.number ? 1 : i + 1 === school.number ? school.progress : 0;
      step.style.setProperty('--done', String(Math.min(1, done)));
    });
    if (next === this.shown) return;
    this.shown = next;
    this.title.textContent = TITLES[school.lesson];
    this.count.textContent = `${school.number} / ${LESSONS.length}`;
    const texts = CUES[school.cue],
      auto = device === 'keyboard' && autoThrottle ? texts.auto : undefined;
    this.cue.innerHTML = school.praised ? 'Got it' : (auto ?? texts[device]);
    this.card.dataset.kind = school.praised ? 'done' : NOW.test(school.cue) ? 'now' : 'read';
  }
}
