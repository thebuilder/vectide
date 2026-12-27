import { choice } from './choice';
import { TRACKS } from './game/tracks';

export function courseCards(id: string) {
  const items = TRACKS.map((t, i) => {
    const route = `M${t.points
      .filter((_, index) => index % 8 === 0)
      .map((point) => `${point.x},${point.z}`)
      .join('L')}Z`;
    return {
      value: String(i),
      attributes: `style="--course-accent:${t.accent}"`,
      html: `<span class="course-name">${t.name}<small>${t.sea}</small></span><svg class="course-line" viewBox="${Math.min(...t.points.map((p) => p.x)) - 20} ${Math.min(...t.points.map((p) => p.z)) - 20} ${Math.max(...t.points.map((p) => p.x)) - Math.min(...t.points.map((p) => p.x)) + 40} ${Math.max(...t.points.map((p) => p.z)) - Math.min(...t.points.map((p) => p.z)) + 40}" aria-hidden="true"><path d="${route}"/><path class="course-tracer" d="${route}" pathLength="1"/></svg>`,
    };
  });
  return choice(id, 'Course', 'courses', items);
}
