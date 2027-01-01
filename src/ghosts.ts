import { parseGhost, type Ghost } from './game/ghost';
import { courseVersion } from './records';

/** Who to ride against in a time trial, from easy to hard. `mine` is the rider's own best lap. */
export const GHOSTS = {
  easy: { label: 'Easy', color: '#9dff8a' },
  fast: { label: 'Fast', color: '#ffc14d' },
  expert: { label: 'Expert', color: '#ff7fb6' },
  mine: { label: 'My best', color: '#85ebff' },
} as const;
export type GhostName = keyof typeof GHOSTS;
export const GHOST_NAMES = Object.keys(GHOSTS) as GhostName[];
export type Ghosts = Partial<Record<GhostName, Ghost>>;

/** Seconds from GO to the finish. */
export const ghostTime = (ghost?: Ghost) => ghost?.splits.at(-1) ?? Infinity;

const key = (course: string) => `vectide:ghost:${courseVersion(course)}:${course}`;
export function readMine(course: string): Ghost | undefined {
  try {
    return parseGhost(localStorage.getItem(key(course)));
  } catch {
    return undefined;
  }
}
/** Keeps a lap that is faster than the one before it. Throws when storage is blocked. */
export function saveMine(course: string, ghost: Ghost) {
  if (ghostTime(ghost) < ghostTime(readMine(course)))
    localStorage.setItem(key(course), JSON.stringify(ghost));
}

const loading = new Map<string, Promise<Ghosts>>();
/** The set ghosts come from `pnpm ghosts`. Without them a time trial still works. */
async function fetchSet(course: string): Promise<Ghosts> {
  try {
    const response = await fetch(`/ghosts/${course}.json?${courseVersion(course)}`, {
      signal: AbortSignal.timeout(4000),
    });
    const file = await response.json();
    return Object.fromEntries(
      GHOST_NAMES.flatMap((name) => {
        const ghost = parseGhost(JSON.stringify(file[name] ?? null));
        return ghost ? [[name, ghost]] : [];
      }),
    );
  } catch {
    // Another try the next time somebody asks.
    loading.delete(course);
    return {};
  }
}
export async function loadGhosts(course: string): Promise<Ghosts> {
  if (!loading.has(course)) loading.set(course, fetchSet(course));
  const set = await loading.get(course);
  return { ...set, mine: readMine(course) };
}

/** A set ghost is beaten once the rider's own lap is faster. */
export const beaten = (ghosts: Ghosts, name: GhostName) =>
  name !== 'mine' && ghostTime(ghosts.mine) < ghostTime(ghosts[name]);
/** The easiest ghost that is still faster than the rider, and after all of them their own. */
export const nextGhost = (ghosts: Ghosts): GhostName =>
  GHOST_NAMES.find((name) => name !== 'mine' && ghosts[name] && !beaten(ghosts, name)) ?? 'mine';
