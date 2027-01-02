import { driftStep } from './game/drift';
import { cancelTrickSetup } from './game/aerial';
import type { Engine, Snapshot } from './game/engine';
import { LATE } from './game/launch';
import { offCourse } from './game/off-course';
/** Pointer capture keeps the stick and action buttons independent during a drag. */
export class TouchControls {
  /** From the countdown until a start no longer counts, the stunt button is the GO button. */
  private starting = false;
  private stuck = false;
  private stuckSince: number | null = null;
  private stick?: { pointer: number; x: number; y: number; radius: number };
  private steer = 0;
  private lean = 0;
  private held = new Map<number, string>();
  /** The pointers above that are fingers. A mouse has no touch events to check against. */
  private fingers = new Set<number>();
  constructor(
    private engine: Engine,
    private root: HTMLElement,
  ) {
    root.addEventListener('pointerdown', (event) => {
      const target = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-touch-key]');
      if (
        !target ||
        target.disabled ||
        root.inert ||
        !['racing', 'freeride', 'countdown'].includes(engine.state)
      )
        return;
      const key = target.dataset.touchKey!;
      // A new finger takes the stick over. The phone may never have told us that the last one left.
      if (key === 'stick' && this.stick) this.held.delete(this.stick.pointer);
      event.preventDefault();
      target.setPointerCapture(event.pointerId);
      if (key === 'stick') {
        const bounds = target.getBoundingClientRect();
        this.stick = {
          pointer: event.pointerId,
          x: bounds.x + bounds.width / 2,
          y: bounds.y + bounds.height / 2,
          radius: bounds.width * 0.32,
        };
        this.moveStick(event);
      }
      if (key === 'reset') {
        engine.reset();
        this.stuckSince = null;
        this.stuck = false;
        target.hidden = true;
        return;
      }
      if (key === 'item') engine.useItem();
      this.held.set(event.pointerId, key);
      if (event.pointerType === 'touch') this.fingers.add(event.pointerId);
      this.apply();
    });
    root.addEventListener('pointermove', (event) => {
      if (event.pointerId !== this.stick?.pointer) return;
      event.preventDefault();
      this.moveStick(event);
      this.apply();
    });
    const release = (event: PointerEvent) => {
      if (this.held.get(event.pointerId) === 'flip' && event.type !== 'pointerup')
        cancelTrickSetup(engine.player);
      if (event.pointerId === this.stick?.pointer) this.resetStick();
      this.held.delete(event.pointerId);
      this.fingers.delete(event.pointerId);
      this.apply();
    };
    root.addEventListener('pointerup', release);
    root.addEventListener('pointercancel', release);
    root.addEventListener('lostpointercapture', release);
    root.addEventListener('contextmenu', (event) => event.preventDefault());
    root.addEventListener('selectstart', (event) => event.preventDefault());
    // Phones sometimes lose the end of a touch, to a system gesture for one. Every touch event lists
    // the fingers that are really on the screen, so whatever no finger holds any more is let go.
    for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel'] as const)
      window.addEventListener(type, (event) => this.dropLost(event.touches), {
        capture: true,
        passive: true,
      });
    window.addEventListener('blur', () => this.clear());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.clear();
    });
    window.addEventListener('resize', () => this.clear());
  }
  sync(snapshot: Snapshot) {
    const { state, player, track, time, speed, missed } = snapshot;
    const mounted = player.recovery.phase === 'riding';
    const riding = state === 'racing' || state === 'freeride';
    const stalled =
      riding &&
      mounted &&
      !this.engine.onlineMenuOpen &&
      document.body.dataset.input === 'touch' &&
      speed < 3;
    this.stuckSince = stalled ? (this.stuckSince ?? time) : null;
    const astray = state === 'racing' && offCourse(track, player);
    if (!riding || !mounted || this.engine.onlineMenuOpen || speed > 6) this.stuck = false;
    if (this.stuckSince !== null && time - this.stuckSince >= 2) this.stuck = true;
    const needsReset =
      mounted &&
      !this.engine.onlineMenuOpen &&
      riding &&
      (this.stuck || (state === 'racing' && (missed || astray)));
    const reset = this.root.querySelector<HTMLElement>('[data-touch-key="reset"]')!;
    reset.hidden = !needsReset;
    // Keep the last reason while the button is away, so it never changes as it leaves.
    const why = reset.querySelector('small');
    if (needsReset && why)
      why.textContent = missed ? 'Missed gate' : astray ? 'Off course' : 'Stuck';
    const stick = this.root.querySelector<HTMLElement>('.touch-stick')!;
    const stunt = riding && mounted && player.air.armed;
    stick.dataset.stunt = stunt ? (this.engine.stuntStick.axis ?? 'ready') : '';
    const label = stunt ? 'FLIP / SPIN' : 'STEER / LEAN';
    if (stick.nextElementSibling!.textContent !== label)
      stick.nextElementSibling!.textContent = label;
    // The rim fills as soon as the button is loaded, and the button calls out in a jump with room.
    const flip = this.root.querySelector<HTMLElement>('[data-touch-key="flip"]')!;
    this.starting =
      state === 'countdown' ||
      (this.starting && state === 'racing' && time < LATE && !player.launched);
    flip.dataset.stunt = this.starting
      ? 'go'
      : stunt
        ? 'on'
        : player.air.buffer > 0
          ? 'loaded'
          : riding && this.engine.stuntOpen
            ? 'open'
            : '';
    this.root.querySelector<HTMLElement>('[data-touch-key="brake"]')!.dataset.drift = String(
      driftStep(player.drift),
    );
    const driving =
      document.body.dataset.input === 'touch' &&
      mounted &&
      !this.engine.onlineMenuOpen &&
      (state === 'racing' || state === 'freeride' || state === 'countdown');
    if (!driving) this.clear();
    this.root.inert = !driving;
  }
  private moveStick(event: PointerEvent) {
    if (!this.stick) return;
    const x = (event.clientX - this.stick.x) / this.stick.radius;
    const y = (event.clientY - this.stick.y) / this.stick.radius;
    const distance = Math.hypot(x, y);
    const magnitude = Math.max(0, Math.min(1, (distance - 0.1) / 0.9));
    this.steer = distance ? (-x / distance) * magnitude : 0;
    this.lean = distance ? (y / distance) * magnitude : 0;
    this.root.style.setProperty('--stick-x', `${-this.steer * this.stick.radius}px`);
    this.root.style.setProperty('--stick-y', `${this.lean * this.stick.radius}px`);
  }
  private dropLost(touches: TouchList) {
    const live = new Set(
      [...touches].map(
        ({ target }) =>
          (target as Element).closest?.<HTMLElement>('[data-touch-key]')?.dataset.touchKey,
      ),
    );
    const lost = [...this.fingers].filter((pointer) => !live.has(this.held.get(pointer)));
    if (!lost.length) return;
    for (const pointer of lost) {
      if (this.held.get(pointer) === 'flip') cancelTrickSetup(this.engine.player);
      if (pointer === this.stick?.pointer) this.resetStick();
      this.held.delete(pointer);
      this.fingers.delete(pointer);
    }
    this.apply();
  }
  private resetStick() {
    this.stick = undefined;
    this.steer = this.lean = 0;
    this.root.style.setProperty('--stick-x', '0px');
    this.root.style.setProperty('--stick-y', '0px');
  }
  private clear() {
    if (this.held.size) cancelTrickSetup(this.engine.player);
    const pointers = [...this.held.keys()];
    this.held.clear();
    this.fingers.clear();
    this.resetStick();
    this.root.querySelectorAll<HTMLElement>('[data-touch-key]').forEach((button) => {
      for (const pointer of pointers)
        if (button.hasPointerCapture(pointer)) button.releasePointerCapture(pointer);
    });
    this.apply();
  }
  private apply() {
    const pressed = new Set(this.held.values());
    Object.assign(this.engine.touchInput, {
      throttle: 0,
      brake: Number(pressed.has('brake')),
      steer: this.steer,
      lean: this.lean,
      trick: Number(pressed.has('flip')),
      use: pressed.has('item'),
    });
    this.root
      .querySelectorAll<HTMLElement>('[data-touch-key]')
      .forEach((button) => button.classList.toggle('held', pressed.has(button.dataset.touchKey!)));
  }
}
