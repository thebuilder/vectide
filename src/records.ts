import { courseStyle } from './game/course-style';
import { formatTime } from './results';
import { TRACKS } from './game/tracks';

export const courseVersion = (id: string) => courseStyle(id).records;

export type RecordMode = 'race' | 'trial' | 'online';

const bestKey = (course: string, mode: RecordMode, pickups: boolean) =>
  `vectide:best:${courseVersion(course)}:${course}:${mode === 'race' ? 'race-v2' : mode}${pickups ? ':pickups' : ''}`;

/** The best lap in seconds, or Infinity before the first one. Throws when storage is blocked. */
export function readBest(course: string, mode: RecordMode, pickups: boolean): number {
  const value = Number(localStorage.getItem(bestKey(course, mode, pickups)) ?? NaN);
  return value > 0 ? value : Infinity;
}
export function saveBest(course: string, mode: RecordMode, pickups: boolean, seconds: number) {
  localStorage.setItem(bestKey(course, mode, pickups), String(seconds));
}

/** Writes the lap to beat on each course card, or nothing before the first one. */
export function showBestLaps(picker: HTMLElement, mode: RecordMode, pickups: boolean) {
  picker.querySelectorAll<HTMLElement>('.course-best').forEach((line, i) => {
    let best = Infinity;
    try {
      best = readBest(TRACKS[i].id, mode, pickups);
    } catch {
      // Without storage there is nothing to show.
    }
    // Laps take under a minute, and the narrowest cards have no room for a leading 00:.
    line.textContent = Number.isFinite(best) ? `Best ${formatTime(best).replace(/^00:/, '')}` : '';
  });
}
