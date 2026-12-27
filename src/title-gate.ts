/** Keys that belong to the browser, or that browsers do not accept as a request to play sound. */
const IGNORED = /^(Escape|Tab|Shift|Control|Alt|AltGraph|Meta|F\d+|\w+Lock)$/;

/**
 * The title waits for one press, which is also the gesture that browsers require before sound.
 * After that press the menu appears and the gate is gone for the rest of the visit.
 */
export class TitleGate {
  waiting = true;
  private button = document.getElementById('title-gate') as HTMLButtonElement;
  constructor(
    private startSound: () => Promise<void>,
    private hasSound: () => boolean,
    private onEnter: () => void,
  ) {
    document.body.classList.add('at-title');
    this.button.onclick = () => this.enter();
    window.addEventListener('pointerup', this.retry, true);
    window.addEventListener('keydown', this.retry, true);
  }
  /** Returns whether the press belonged to the title. */
  key(event: KeyboardEvent) {
    if (!this.waiting) return false;
    if (event.ctrlKey || event.altKey || event.metaKey || IGNORED.test(event.key)) return false;
    this.enter();
    return true;
  }
  /** An invitation opens its room at once; sound then waits for the first press anywhere. */
  enter(silent = false) {
    if (!this.waiting) return;
    this.waiting = false;
    document.body.classList.remove('at-title');
    this.button.hidden = true;
    if (!silent) void this.startSound();
    this.onEnter();
  }
  /** Gamepad buttons do not unlock sound in every browser, so a later press can still do it. */
  private retry = () => {
    if (this.waiting) return;
    if (!this.hasSound()) void this.startSound();
    window.removeEventListener('pointerup', this.retry, true);
    window.removeEventListener('keydown', this.retry, true);
  };
}
