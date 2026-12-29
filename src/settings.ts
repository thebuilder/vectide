import { COLORS } from './game/colors';
import type { Difficulty } from './game/physics';

const KEY = 'vectide:rider';
export interface RiderSettings {
  /** Unset until the player picks one, so a room can still hand out distinct colors. */
  color?: number;
  difficulty: Difficulty;
  /** Set after the first start boost, which hides the tip. */
  startLearned?: true;
  /** On a keyboard: full throttle by itself, W and S lean and Space brakes. */
  autoThrottle?: boolean;
}

export function loadSettings(): RiderSettings {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return {
      color:
        Number.isInteger(saved?.color) && saved.color >= 0 && saved.color < COLORS.length
          ? saved.color
          : undefined,
      difficulty: ['easy', 'normal', 'expert'].includes(saved?.difficulty)
        ? saved.difficulty
        : 'normal',
      ...(saved?.startLearned === true && { startLearned: true }),
      ...(saved?.autoThrottle === true && { autoThrottle: true }),
    };
  } catch {
    return { difficulty: 'normal' };
  }
}

export function saveSettings(change: Partial<RiderSettings>) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...loadSettings(), ...change }));
  } catch {
    // The selection still applies to this visit.
  }
}
