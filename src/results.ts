import type { Snapshot } from './game/engine';
import { raceProgress } from './game/physics';
import { POINTS, type Championship } from './championship';

export const formatTime = (time: number) =>
  `${Math.floor(time / 60)
    .toString()
    .padStart(2, '0')}:${(time % 60).toFixed(3).padStart(6, '0')}`;

export function ordinal(n: number) {
  const teen = n % 100 > 10 && n % 100 < 14;
  return n + (teen ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'));
}

const nobody: ReadonlySet<number> = new Set();
/** Finishers first, then everyone still riding by how far they have come. */
export function finishingOrder(s: Snapshot, disconnected = nobody) {
  return [...s.racers].sort((a, b) => {
    const ad = disconnected.has(a.id) && !a.finished,
      bd = disconnected.has(b.id) && !b.finished;
    if (ad !== bd) return ad ? 1 : -1;
    if (a.finished !== b.finished) return a.finished ? -1 : 1;
    return (
      (a.finished
        ? a.finishTime - b.finishTime
        : raceProgress(b, s.track) - raceProgress(a, s.track)) || a.id - b.id
    );
  });
}
function resultRow(id: number, own: boolean, cells: [string, string][]) {
  const row = document.createElement('li');
  row.dataset.racer = String(id);
  if (own) row.setAttribute('aria-current', 'true');
  row.append(
    ...cells.map(([className, text]) => {
      const cell = document.createElement(className.startsWith('result-time') ? 'strong' : 'span');
      cell.className = className;
      cell.textContent = text;
      return cell;
    }),
  );
  return row;
}

export function setupResults(list: HTMLOListElement) {
  let signature = '';
  return {
    clear() {
      signature = '';
      list.replaceChildren();
    },
    update(s: Snapshot, disconnected = nobody, cup?: Championship) {
      if (cup && cup.round === cup.rounds) return;
      list.hidden = s.mode !== 'race';
      if (s.state !== 'finished' || list.hidden) return;
      const racers = finishingOrder(s, disconnected);
      const next = JSON.stringify(
        racers.map((r) => [r.id, r.name, r.finished, r.finishTime, disconnected.has(r.id)]),
      );
      if (next === signature) return;
      signature = next;
      list.classList.toggle('with-points', !!cup);
      list.replaceChildren(
        ...racers.map((r, i) =>
          resultRow(r.id, r.id === s.player.id, [
            ['result-position', String(i + 1)],
            ['result-name', r.name],
            r.finished
              ? ['result-time-cell result-finished', formatTime(r.finishTime)]
              : [
                  'result-time-cell result-pending',
                  disconnected.has(r.id) ? 'Disconnected' : 'Racing',
                ],
            ...(cup ? ([['result-points', `+${POINTS[i]}`]] as [string, string][]) : []),
          ]),
        ),
      );
    },
    /** Replaces the race with the cup table. */
    standings(cup: Championship, player: number) {
      list.classList.remove('with-points');
      list.replaceChildren(
        ...cup.standings().map((s, i) =>
          resultRow(s.id, s.id === player, [
            ['result-position', String(i + 1)],
            ['result-name', s.name],
            ['result-time-cell', `${s.points} ${s.points === 1 ? 'point' : 'points'}`],
          ]),
        ),
      );
    },
  };
}
