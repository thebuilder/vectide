import { choice } from './choice';
import { TRACKS, type Track } from './game/tracks';

/** The route, drawn to scale and seen from above. */
function route({ points }: Track) {
  const xs = points.map((p) => p.x),
    zs = points.map((p) => p.z),
    [left, top] = [Math.min(...xs) - 20, Math.min(...zs) - 20],
    [right, bottom] = [Math.max(...xs) + 20, Math.max(...zs) + 20];
  const path = `M${points
    .filter((_, i) => i % 8 === 0)
    .map((p) => `${p.x},${p.z}`)
    .join('L')}Z`;
  return `<svg class="course-line" viewBox="${left} ${top} ${right - left} ${bottom - top}" aria-hidden="true"><path d="${path}"/><path class="course-tracer" d="${path}" pathLength="1"/></svg>`;
}

/** Which part of the picture a narrow card shows, from left to right in percent. */
const FOCUS: Record<string, number> = { palms: 72, harbor: 62, storm: 30, spillway: 88, floes: 60 };

/**
 * Each card is a photo of the course that turns into its outlines around the name. Both pictures
 * come from the same camera, and `pnpm pictures` takes them again.
 */
export function courseCards(id: string) {
  const picture = (name: string, className: string) =>
    `<img class="${className}" src="/courses/${name}.webp" width="640" height="400" alt="" decoding="async" fetchpriority="low" draggable="false">`;
  const items = TRACKS.map((track, i) => ({
    value: String(i),
    attributes: `style="--course-accent:${track.accent};--course-focus:${FOCUS[track.id] ?? 50}%"`,
    html: `<span class="course-art">${picture(track.id, 'course-photo')}${picture(`${track.id}-lines`, 'course-wire')}</span>${route(track)}<span class="course-name">${track.name}<small>${track.sea}</small></span>`,
  }));
  return choice(id, 'Course', 'courses', items);
}
