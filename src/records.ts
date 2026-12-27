import { formatTime } from './results';
import { TRACKS } from './game/tracks';

/** A change that makes laps faster or slower starts new records for that course. */
export const courseVersion = (id: string) =>
  id === 'storm' ? 'v18' : id === 'harbor' ? 'v17' : 'v13';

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

/** Course cards describe the water until there is a best lap to beat. */
export function showBestLaps(picker: HTMLElement, mode: RecordMode, pickups: boolean) {
  picker.querySelectorAll<HTMLElement>('.course-name small').forEach((line, i) => {
    let best = Infinity;
    try {
      best = readBest(TRACKS[i].id, mode, pickups);
    } catch {
      // Without storage there is nothing to show.
    }
    const known = Number.isFinite(best);
    line.classList.toggle('is-best', known);
    // Laps take under a minute, and the narrowest cards have no room for a leading 00:.
    line.textContent = known ? `Best ${formatTime(best).replace(/^00:/, '')}` : TRACKS[i].sea;
  });
}
