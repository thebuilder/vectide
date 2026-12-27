import type { Snapshot } from './game/engine';
import { raceProgress } from './game/physics';

export const formatTime = (time: number) =>
  `${Math.floor(time / 60)
    .toString()
    .padStart(2, '0')}:${(time % 60).toFixed(3).padStart(6, '0')}`;

export function ordinal(n: number) {
  const teen = n % 100 > 10 && n % 100 < 14;
  return n + (teen ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'));
}

export function setupResults(list: HTMLOListElement) {
  let signature = '';
  return {
    clear() {
      signature = '';
      list.replaceChildren();
    },
    update(s: Snapshot, disconnected: ReadonlySet<number> = new Set()) {
      list.hidden = s.mode !== 'race';
      if (s.state !== 'finished' || list.hidden) return;
      const racers = [...s.racers].sort((a, b) => {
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
      const next = JSON.stringify(
        racers.map((r) => [r.id, r.name, r.finished, r.finishTime, disconnected.has(r.id)]),
      );
      if (next === signature) return;
      signature = next;
      list.replaceChildren(
        ...racers.map((r, i) => {
          const row = document.createElement('li');
          row.dataset.racer = String(r.id);
          if (r.id === s.player.id) row.setAttribute('aria-current', 'true');
          const position = document.createElement('span');
          position.className = 'result-position';
          position.textContent = String(i + 1);
          const name = document.createElement('span');
          name.className = 'result-name';
          name.textContent = r.name;
          const time = document.createElement('strong');
          time.textContent = r.finished
            ? formatTime(r.finishTime)
            : disconnected.has(r.id)
              ? 'Disconnected'
              : 'Racing';
          time.className = r.finished ? 'result-finished' : 'result-pending';
          row.append(position, name, time);
          return row;
        }),
      );
    },
  };
}
