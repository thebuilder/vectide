import './course-intro.css';
import type { Championship } from './championship';
import { courseStyle } from './game/course-style';
import type { Engine } from './game/engine';
import type { Track } from './game/tracks';

/** The route as one line in a 200 by 160 box, starting at the start gate. */
export function routePath({ points }: Track): string {
  const xs = points.map((p) => p.x),
    zs = points.map((p) => p.z),
    [left, top] = [Math.min(...xs), Math.min(...zs)],
    [wide, tall] = [Math.max(...xs) - left, Math.max(...zs) - top],
    scale = Math.min(200 / wide, 160 / tall);
  // Bottom left, like the name under it.
  const at = (p: { x: number; z: number }) =>
    `${((p.x - left) * scale).toFixed(1)} ${(160 - (top + tall - p.z) * scale).toFixed(1)}`;
  return `M${points
    .filter((_, i) => i % 3 === 0)
    .map(at)
    .join('L')}Z`;
}

/** The name and the map of the course over the flyover. */
export class CourseIntro {
  private root = document.getElementById('course-intro')!;
  private part = (name: string) => document.getElementById(`course-intro-${name}`)!;
  private call = 0;
  constructor(private engine: Engine) {
    window.addEventListener('pointerdown', ({ target }) => {
      if (!(target as Element).closest?.('button')) engine.skipFlyover();
    });
  }
  show(track: Track, cup?: Championship) {
    const { laps } = courseStyle(track.id);
    this.root.style.setProperty('--course-accent', track.accent);
    this.part('map').setAttribute('d', routePath(track));
    this.part('round').textContent = cup ? `Race ${cup.round + 1} of ${cup.rounds}` : '';
    this.part('name').textContent = track.name;
    this.part('laps').textContent =
      this.engine.mode === 'trial' ? 'Time trial' : `${laps} laps of ${Math.round(track.length)} m`;
    // Starts the drawing over when the last one has not been hidden yet.
    this.root.hidden = true;
    void this.root.offsetWidth;
    this.update();
    // The voice comes in as the name does, unless the rider has skipped ahead by then.
    clearTimeout(this.call);
    this.call = window.setTimeout(() => {
      if (this.engine.touring) this.engine.audio.announce(track.id);
    }, 400);
  }
  update() {
    const flying = this.engine.state === 'flyover';
    document.body.classList.toggle('flying', flying);
    this.root.hidden = !flying;
    this.root.classList.toggle('leaving', !this.engine.touring);
  }
}
