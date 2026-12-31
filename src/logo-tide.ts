import './logo-tide.css';
import { clamp } from './game/math';

const WIDTH = 570,
  HEIGHT = 99,
  /** Seconds in which the outlines draw themselves, the water rises, and the V's waterlines calm. */
  DRAWN = 0.9,
  RISE = [0.55, 2.7],
  CALM = 3.5;
const ease = (from: number, to: number, t: number) => {
  const p = clamp((t - from) / (to - from), 0, 1);
  return p * p * (3 - 2 * p);
};

/** Height of the water in the letters, from the top of the logo. `back` is the wave behind it. */
export function tide(x: number, t: number, back = false): number {
  const [start, end] = RISE,
    // It surges in to about two thirds, rocks there, and tops up as it calms down.
    full = 0.68 * ease(start, start + 0.75, t) + 0.32 * ease(start + 1.05, end, t),
    level = HEIGHT + 34 - (HEIGHT + 52) * full,
    size = 1 - 0.75 * ease(start + 0.5, end, t),
    side = back ? -1 : 1,
    // The whole body of water also swings from one end of the word to the other.
    rock = 15 * Math.cos((Math.PI * x) / WIDTH) * Math.cos((t - start) * 5);
  return (
    level +
    size *
      (rock +
        side * 6 * Math.sin(x / 30 - side * t * 6.5) +
        3 * Math.sin(x / 13 + side * t * 8 + 1) -
        (back ? 7 : 0))
  );
}
/** The two cuts through the V start as waves and end as the straight lines of the logo. */
export function waterline(x: number, t: number): number {
  const left = 1 - ease(RISE[0] + 0.9, CALM, t);
  return left * (6 * Math.sin(x / 14 - t * 7) + 2.5 * Math.sin(x / 7 + t * 5));
}
const curve = (from: number, to: number, step: number, y: (x: number) => number) => {
  let path = '';
  for (let x = from; x <= to; x += step) path += `${path ? 'L' : 'M'}${x} ${y(x).toFixed(1)}`;
  return path;
};

/**
 * Brings the logo in the way the title draws its world: first as lines, then the tide fills it. It
 * plays on top of the picture, which is all there is without it.
 */
export class LogoTide {
  private time = 0;
  private last?: number;
  private rate = 1;
  private overlay?: SVGSVGElement;
  constructor(private hero: HTMLElement) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    hero.classList.add('tide');
    void this.build().catch(() => this.finish());
  }
  /** The player is on the way to the menu. The water comes in at once instead of stopping dead. */
  hurry() {
    this.rate = 5;
  }
  private async build() {
    const image = this.hero.querySelector('img')!,
      source = await (await fetch(image.src)).text(),
      letters = new DOMParser()
        .parseFromString(source, 'image/svg+xml')
        .querySelector('g path')!
        .getAttribute('d')!;
    const holder = document.createElement('div');
    holder.innerHTML = `<svg class="logo-tide" viewBox="0 0 ${WIDTH} ${HEIGHT}" fill="none" aria-hidden="true">
      <clipPath id="tide-letters"><path d="${letters}"/></clipPath>
      <mask id="tide-cuts" maskUnits="userSpaceOnUse" x="-10" y="-10" width="${WIDTH + 20}" height="${HEIGHT + 20}">
        <path fill="#fff" d="M-10-10h${WIDTH + 20}v${HEIGHT + 20}H-10z"/>
        <path class="cut" stroke="#000" stroke-width="8"/><path class="cut" stroke="#000" stroke-width="8"/>
      </mask>
      <g mask="url(#tide-cuts)"><path class="outline" d="${letters}"/>
        <g clip-path="url(#tide-letters)"><path class="back"/><path class="front"/><path class="crest"/></g></g></svg>`;
    this.overlay = holder.firstElementChild as SVGSVGElement;
    image.after(this.overlay);
    requestAnimationFrame(this.frame);
  }
  private frame = (now: number) => {
    // A slow frame while the world is being drawn holds the water back instead of making it jump.
    const dt = Math.min(0.05, (now - (this.last ?? now)) / 1000);
    this.last = now;
    if (this.hero.classList.contains('intro-visible')) this.time += dt * this.rate;
    if (this.time >= CALM) return this.finish();
    this.draw(this.time);
    requestAnimationFrame(this.frame);
  };
  private draw(t: number) {
    const part = (name: string) => this.overlay!.querySelector<SVGPathElement>(name)!,
      fill = (surface: string) => `${surface}V${HEIGHT + 5}H-6Z`,
      surface = curve(-6, WIDTH + 6, 6, (x) => tide(x, t));
    part('.front').setAttribute('d', fill(surface));
    part('.crest').setAttribute('d', surface);
    part('.back').setAttribute('d', fill(curve(-6, WIDTH + 6, 6, (x) => tide(x, t, true))));
    this.overlay!.querySelectorAll('.cut').forEach((cut, i) =>
      cut.setAttribute(
        'd',
        curve(-6, 102, 3, (x) => 29.75 + 16 * i + waterline(x, t)),
      ),
    );
    const outline = part('.outline'),
      length = (this.length ??= outline.getTotalLength()),
      // Every letter starts at the same moment, and the longest is a little under a fifth of it all.
      drawn = length * 0.2 * ease(0, DRAWN, t);
    outline.style.strokeDasharray = `${drawn} ${length}`;
    outline.style.opacity = String(1 - ease(RISE[1] - 0.4, RISE[1], t));
  }
  private length?: number;
  private finish() {
    this.overlay?.remove();
    this.hero.classList.remove('tide');
  }
}
