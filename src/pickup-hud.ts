import { ITEMS, ITEM_REVEAL_SECONDS } from './game/pickups';
import { itemIcon } from './item-icons';
import type { Racer } from './game/physics';

const GLYPHS = '!<>-_\\/[]{}=+*^?#|';
/** How long the slot flashes after its item is fired. */
const SPENT_MS = 220;

/**
 * The held item. Keyboard and gamepad riders see a panel, and on touch the USE button itself shows
 * the item. Both render from simulation time, so pausing and host reconciliation keep the reveal
 * in sync.
 */
export class PickupHud {
  private readonly reduced = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly slots: HTMLElement[];
  private readonly description: HTMLElement;
  private frame = -1;
  private held = 0;
  private spentAt = -Infinity;

  constructor(
    panel: HTMLElement,
    private readonly button: HTMLButtonElement,
    private readonly announcement: HTMLElement,
  ) {
    this.slots = [panel, button];
    this.description = panel.querySelector<HTMLElement>('#item-description')!;
  }

  private setName(text: string) {
    for (const slot of this.slots) slot.querySelector('.item-name')!.textContent = text;
  }

  update(player: Racer, active: boolean) {
    const live = active && !player.finished;
    const held = live ? player.item : 0;
    if (!held) {
      if (this.held) {
        this.held = 0;
        this.announcement.textContent = '';
        this.button.disabled = true;
        if (live) this.spentAt = performance.now();
      }
      const spent = live && performance.now() - this.spentAt < SPENT_MS;
      for (const slot of this.slots) {
        slot.hidden = !spent;
        slot.classList.toggle('spent', spent);
      }
      return;
    }
    const item = ITEMS[held];
    const ready = player.itemReadyIn <= 0;
    if (held !== this.held) {
      this.frame = -1;
      this.held = held;
      this.description.textContent = item.description;
      this.button.setAttribute('aria-label', `Use ${item.name.toLowerCase()}`);
      this.announcement.textContent = '';
      for (const slot of this.slots) {
        slot.querySelector('.item-tile')!.innerHTML = itemIcon(held);
        slot.style.setProperty('--item-color', item.color);
      }
    }
    // Finish the text just before the simulation unlocks use.
    const elapsed = ITEM_REVEAL_SECONDS - player.itemReadyIn;
    const progress = Math.min(1, elapsed / 0.7);
    this.button.disabled = !ready;
    for (const slot of this.slots) {
      slot.hidden = false;
      slot.classList.remove('spent');
      slot.dataset.ready = String(ready);
      slot.setAttribute('aria-busy', String(!ready));
      slot.style.setProperty('--fill', String(ready ? 1 : elapsed / ITEM_REVEAL_SECONDS));
    }
    const frame = Math.floor((elapsed * 1000) / 34);
    if (frame !== this.frame) {
      const resolved =
        this.reduced.matches || progress >= 1
          ? item.name.length
          : Math.floor(progress * item.name.length);
      this.setName(
        [...item.name]
          .map((c, i) =>
            i < resolved || c === ' ' ? c : GLYPHS[Math.floor(Math.random() * GLYPHS.length)],
          )
          .join(''),
      );
    }
    this.frame = frame;
    if (ready && !this.announcement.textContent)
      this.announcement.textContent = `${item.name} ready`;
  }
}
