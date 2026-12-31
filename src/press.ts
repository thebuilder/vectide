import './press.css';
import type { Press } from './game/sound-effects';

const FLASH_MS = 240;

/**
 * Menu buttons blink before they act, the way arcade menus do, so a press on glass feels answered.
 * The click is held back and sent again once the blink is over. Buttons inside a form, and buttons
 * that copy to the clipboard, act at once because browsers only allow that during the press itself.
 */
export function setupPress(sound: (kind: Press) => void) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let pending = false,
    passing = false;
  document.addEventListener(
    'click',
    (event) => {
      if (passing || !(event.target instanceof Element)) return;
      const pick = event.target.closest<HTMLElement>('ui-segmented-control-item, ui-switch');
      if (pick && !pick.matches('[data-disabled]')) {
        sound('pick');
        if (!reduced.matches) flash(pick);
        return;
      }
      // The color list opens and closes at once, and only clicks.
      if (event.target.closest('ui-select')) return sound('pick');
      const button = event.target.closest<HTMLButtonElement>(
        '#menu button, dialog button, .lobby-actions button',
      );
      if (!button || button.disabled) return;
      const kind = (button.dataset.press ?? 'confirm') as Press;
      if (button.form) return sound(kind);
      if (pending) {
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      sound(kind);
      if (reduced.matches) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      pending = true;
      flash(button);
      setTimeout(() => {
        pending = false;
        if (!button.isConnected || button.disabled) return;
        passing = true;
        button.dispatchEvent(
          new MouseEvent('click', { bubbles: true, cancelable: true, detail: event.detail }),
        );
        passing = false;
      }, FLASH_MS);
    },
    true,
  );
}

function flash(element: HTMLElement) {
  element.classList.remove('is-pressed');
  // Reading a size restarts the animation when the same button is pressed twice in a row.
  void element.offsetWidth;
  element.classList.add('is-pressed');
  setTimeout(() => element.classList.remove('is-pressed'), FLASH_MS);
}
