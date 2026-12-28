import { expect, it } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';
import { TRACKS } from '../src/game/tracks';
import { createLobbyRacers, freeRooms, lobbyCamera, type Rect } from '../src/multiplayer/lobby';
import { PRACTICE } from '../src/multiplayer/practice';

const crowd = (count: number) =>
  Array.from({ length: count }, (_, slot) => ({
    slot,
    name: `RACER ${slot}`,
    color: slot,
    connected: true,
  }));
/** The panels as the lobby lays them out on each kind of screen. */
const SCREENS: { name: string; width: number; height: number; panels: Rect[] }[] = [
  {
    name: 'phone',
    width: 390,
    height: 844,
    panels: [
      { left: 16, top: 74, right: 236, bottom: 181 },
      { left: 16, top: 552, right: 374, bottom: 832 },
    ],
  },
  {
    name: 'sideways phone',
    width: 844,
    height: 390,
    panels: [
      { left: 104, top: 68, right: 343, bottom: 175 },
      { left: 18, top: 304, right: 510, bottom: 384 },
      { left: 524, top: 198, right: 824, bottom: 382 },
    ],
  },
  {
    name: 'desktop',
    width: 1280,
    height: 720,
    panels: [
      { left: 124, top: 103, right: 482, bottom: 241 },
      { left: 218, top: 352, right: 1060, bottom: 696 },
    ],
  },
];

it('parks twelve named craft apart from each other', () => {
  for (const track of [...TRACKS, PRACTICE]) {
    const racers = createLobbyRacers(track, crowd(12));
    for (const racer of racers)
      for (const other of racers)
        if (other !== racer)
          expect(Math.hypot(racer.x - other.x, racer.z - other.z)).toBeGreaterThan(5);
    expect(racers.map((r) => r.name)).toEqual(crowd(12).map((m) => m.name));
  }
});

it.each(SCREENS)(
  'shows every rider clear of the panels on a $name',
  ({ width, height, panels }) => {
    for (const count of [1, 2, 5, 6, 12]) {
      const view = lobbyCamera(PRACTICE, count, { width, height }, panels);
      const camera = new PerspectiveCamera(62, width / height, 0.1, 5000);
      camera.setViewOffset(width, height, view.shift.x, view.shift.y, width, height);
      camera.position.copy(view.position as Vector3);
      camera.lookAt(view.target.x, view.target.y, view.target.z);
      camera.updateMatrixWorld();
      for (const racer of createLobbyRacers(PRACTICE, crowd(count)))
        for (const up of [0, 1.8]) {
          const point = new Vector3(racer.x, up, racer.z).project(camera),
            x = ((point.x + 1) / 2) * width,
            y = ((1 - point.y) / 2) * height,
            where = `${count} riders, slot ${racer.id} at ${x.toFixed()}, ${y.toFixed()}`;
          expect(x > 0 && x < width && y > 0 && y < height, where).toBe(true);
          expect(
            panels.some((p) => x > p.left && x < p.right && y > p.top && y < p.bottom),
            where,
          ).toBe(false);
        }
    }
  },
);

it('still shows the riders when panels cover the screen', () => {
  const screen = { width: 390, height: 400 },
    all = { left: 0, top: 0, right: 390, bottom: 400 };
  expect(freeRooms([all], screen)).toEqual([]);
  const view = lobbyCamera(PRACTICE, 12, screen, [all]);
  expect(Object.values(view.position).every(Number.isFinite)).toBe(true);
  expect(view.shift).toEqual({ x: 0, y: 0 });
});
