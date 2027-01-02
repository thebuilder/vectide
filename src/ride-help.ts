import { choice, onChoice, showChoice, toggle } from './choice';
import './ride-help.css';

/** One control: the key or button it lives on for each device, and what it does. */
const control = (
  name: string,
  keyboard: string,
  touch: string,
  gamepad: string,
  action: string,
  note = '',
  auto = keyboard,
) =>
  `<div class="control control-${name}"><dt data-keyboard="${keyboard}" data-touch="${touch}" data-gamepad="${gamepad}" data-auto="${auto}">${keyboard}</dt><dd>${action}${note && `<small>${note}</small>`}</dd></div>`;

const move = (title: string, drawing: string, text: string) =>
  `<li><svg viewBox="0 0 64 40" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true">${drawing}</svg><h3>${title}</h3><p>${text}</p></li>`;

const CRAFT = '<path fill="currentColor" stroke="none" d="m0-7 4.5 5V7h-9V-2z"/>';
const craft = (x: number, y: number, turn: number) =>
  `<g transform="translate(${x} ${y}) rotate(${turn})">${CRAFT}</g>`;
const SEA =
  '<path class="move-sea" d="M0 34c5 0 5-3 10.7-3s5.6 3 10.6 3 5.7-3 10.7-3 5.6 3 10.7 3 5.6-3 10.6-3 5.7 3 10.7 3"/>';

export const rideHelp = `
<dialog id="help-dialog" aria-labelledby="help-title">
  <header><h2 id="help-title" tabindex="-1" autofocus>Controls</h2>${choice(
    'help-page',
    'Show',
    'help-pages',
    [
      { value: 'controls', html: 'Buttons' },
      { value: 'moves', html: 'Moves' },
    ],
  )}</header>
  <div class="help-body">
    <section id="help-controls">
      <dl>
        ${control('throttle', 'W', 'AUTOMATIC', 'RT', 'Throttle', '', 'AUTO')}
        ${control('steer', 'A D', 'STICK', 'LEFT STICK', 'Steer')}
        ${control('brake', 'S', 'DRIFT', 'LT', 'Drift', 'Hold while you steer<span class="touch-hide">. Brakes without throttle</span>', 'SPACE')}
        ${control('lean', 'C SHIFT', 'STICK', 'LEFT STICK', 'Lean', 'Forward and back', 'W S')}
        ${control('stunt', 'E', 'STUNT', 'RB', 'Stunt', 'In any jump')}
        ${control('item', 'Q', 'USE', 'LB', 'Use a pickup')}
        ${control('reset', 'R', 'RESET', 'X', 'Back to the last gate')}
        <div class="control auto-throttle keyboard-only"><dt>${toggle('auto-throttle', 'auto-throttle-label', false)}</dt><dd><span id="auto-throttle-label">Auto throttle</span><small>T while riding</small></dd></div>
      </dl>
      <p class="help-objective">Ride between each pair of glowing buoys, in order. The amber chevrons point to the next one.</p>
    </section>
    <ul id="help-moves" hidden>
      ${move('Start boost', `<path d="M8 36V6m48 30V6M8 9h48" stroke-dasharray="6 4"/>${craft(32, 24, 0)}`, 'Open the throttle, or let go of the drift button, right on GO.')}
      ${move('Drift', `<path d="M8 36C8 14 24 8 58 8" stroke-dasharray="4 4"/>${craft(19, 17, 75)}`, 'Stay on the throttle and hold the drift button while you steer. You turn tighter, and the spray changes color as a boost builds up. Let go to fire it.')}
      ${move('Tight carve', `<path d="M12 38C12 16 22 8 56 8" stroke-dasharray="4 4"/>${craft(18, 20, 32)}`, 'Lean forward while you steer. The bow bites and the turn gets tighter.')}
      ${move('Slipstream', `${craft(48, 20, 90)}<path d="M38 15H20m18 5H20m18 5H20" stroke-dasharray="7 3"/>${craft(10, 20, 90)}`, 'Follow close behind a rival. After a second their wake pulls you past top speed.')}
      ${move('Big air', `${SEA}<path d="M10 28C20 6 44 6 54 28" stroke-dasharray="4 4"/>${craft(32, 12, 90)}`, 'Lean back before a crest or ramp to jump higher. Steer in the air to aim your landing.')}
      ${move('Dive', `${SEA}<path d="M4 6C14 2 20 38 34 38S50 16 60 8" stroke-dasharray="4 4"/>${craft(56, 11, 62)}`, 'Push forward in the air on a real jump and hold it into the water. You go under, below mines and waves. Let go to leap out, or pull back to jump higher.')}
      ${move('Flip and spin', `${SEA}<path d="M32 4a11 11 0 1 1-10 6m0 0-1-6m1 6 6-1"/>${craft(32, 15, 135)}`, 'Press stunt just before a jump or in the air for a simple backflip. For a real one, hold a direction to turn and let go as you come level. Push the other way to correct.')}
      ${move('Landing boost', `${SEA}<path d="M4 6 22 24"/>${craft(32, 26, 90)}<path d="m46 20 6 6-6 6m8-12 6 6-6 6"/>`, 'The closer to level you land, the longer the boost. Land far off and you are thrown.')}
    </ul>
  </div>
  <button id="close-help" class="primary">GOT IT</button>
</dialog>`;

export function setupRideHelp() {
  const dialog = document.getElementById('help-dialog') as HTMLDialogElement;
  const heading = document.getElementById('help-title')!;
  let origin: HTMLElement | undefined;
  const show = (page: string) => {
    document.getElementById('help-controls')!.hidden = page !== 'controls';
    document.getElementById('help-moves')!.hidden = page !== 'moves';
    dialog.querySelector('.help-body')!.scrollTop = 0;
  };
  onChoice('help-page', show);
  for (const id of ['help', 'pause-help']) {
    const button = document.getElementById(id)!;
    button.onclick = () => {
      origin = button;
      showChoice('help-page', 'controls');
      show('controls');
      dialog.showModal();
      heading.focus({ preventScroll: true });
    };
  }
  document.getElementById('close-help')!.onclick = () => dialog.close();
  dialog.addEventListener('close', () => {
    if (origin?.getClientRects().length && !origin.closest('[hidden],[inert]'))
      origin.focus({ preventScroll: true });
  });
}
