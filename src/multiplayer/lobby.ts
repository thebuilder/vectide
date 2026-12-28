import { createRacer } from '../game/physics';
import type { Track } from '../game/tracks';
import { waterHeight } from '../game/water';
import { COLORS } from '../game/colors';
import type { Member } from './protocol';

/** A compact raft of five craft per row keeps the whole room visible on a phone. */
export function createLobbyRacers(track: Track, members: Member[]) {
  const gate = track.gates[0];
  return members.map((member, index) => {
    const row = Math.floor(index / 5);
    const columns = Math.min(5, members.length - row * 5);
    const side = ((index % 5) - (columns - 1) / 2) * 5.5;
    const x = gate.x - gate.tx * (22 + row * 7) - gate.tz * side;
    const z = gate.z - gate.tz * (22 + row * 7) + gate.tx * side;
    return Object.assign(createRacer(track, member.slot), {
      x,
      z,
      y: waterHeight(x, z, 0, track) + 0.6,
      name: member.name,
      color: COLORS[member.color],
    });
  });
}
export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
interface Size {
  width: number;
  height: number;
}
/** Row spacing and column spacing in metres, as `createLobbyRacers` parks them. */
const ROW = 7,
  COLUMN = 5.5,
  /** From the hull below the waterline to the top of a name, and half a craft with its rider. */
  LOW = -0.9,
  HIGH = 4.6,
  SIDE = 2.5;
const FOV = 62,
  TAN = Math.tan((FOV * Math.PI) / 360);

/** How a view from `distance` places the raft on the screen, measured from the middle, in pixels. */
function outline(count: number, distance: number, height: number, screen: Size): Rect {
  const rows = Math.ceil(count / 5),
    up = height - AIM,
    reach = Math.hypot(distance, up),
    [sin, cos] = [up / reach, distance / reach],
    scale = screen.height / 2 / TAN,
    box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
  for (let row = 0; row < rows; row++) {
    const columns = Math.min(5, count - row * 5),
      side = ((columns - 1) / 2) * COLUMN + SIDE,
      // Towards the camera, from the middle of the raft.
      near = ((rows - 1) / 2 - row) * ROW;
    for (const y of [LOW, HIGH]) {
      const depth = reach - near * cos - (y - AIM) * sin,
        across = (side * scale) / depth,
        down = ((near * sin - (y - AIM) * cos) * scale) / depth;
      box.left = Math.min(box.left, -across);
      box.right = Math.max(box.right, across);
      box.top = Math.min(box.top, down);
      box.bottom = Math.max(box.bottom, down);
    }
  }
  return box;
}
const AIM = 1.4;
/** Low over the water in front of the riders. Higher for a full room, to see over the first row. */
const eyeHeight = (rows: number, distance: number) => 2.6 + distance * 0.09 + (rows - 1) * 2.4;
/** Close enough to see faces, never closer. */
const NEAREST = 12.5;

/**
 * The view that fits the whole room into the part of the screen that the panels leave free. The
 * shift moves the picture there, in pixels, as `setViewOffset` takes it.
 */
export function lobbyCamera(track: Track, count: number, screen: Size, panels: Rect[] = []) {
  const gate = track.gates[0];
  const rows = Math.ceil(count / 5),
    back = 22 + ((rows - 1) * ROW) / 2,
    x = gate.x - gate.tx * back,
    z = gate.z - gate.tz * back;
  let best = { distance: Infinity, shift: { x: 0, y: 0 } };
  for (const room of freeRooms(panels, screen)) {
    let distance = NEAREST + (rows - 1) * 6;
    for (; distance < 90; distance *= 1.03) {
      const box = outline(count, distance, eyeHeight(rows, distance), screen);
      if (
        box.right - box.left > room.right - room.left ||
        box.bottom - box.top > room.bottom - room.top
      )
        continue;
      if (distance < best.distance)
        best = {
          distance,
          shift: {
            x: screen.width / 2 - (room.left + room.right) / 2,
            // A roomy screen shows the riders below its middle, with the sky over them.
            y:
              screen.height / 2 -
              (room.top + (room.bottom - room.top - (box.bottom - box.top)) * 0.62 - box.top),
          },
        };
      break;
    }
  }
  const distance = Math.min(best.distance, 90);
  return {
    target: { x, y: AIM, z },
    position: {
      x: x + gate.tx * distance - gate.tz * distance * 0.12,
      y: eyeHeight(rows, distance),
      z: z + gate.tz * distance + gate.tx * distance * 0.12,
    },
    shift: best.shift,
  };
}
/** The open parts of the screen: beside a panel, or above and below it. */
export function freeRooms(panels: Rect[], { width, height }: Size): Rect[] {
  const EDGE = 12,
    HEADER = Math.min(56, height * 0.1),
    lefts = [EDGE, ...panels.map((p) => p.right + EDGE)],
    rights = [width - EDGE, ...panels.map((p) => p.left - EDGE)],
    tops = [HEADER, ...panels.map((p) => p.bottom + EDGE)],
    bottoms = [height - EDGE, ...panels.map((p) => p.top - EDGE)],
    rooms: Rect[] = [];
  for (const left of lefts)
    for (const right of rights)
      for (const top of tops)
        for (const bottom of bottoms)
          if (
            right - left > 80 &&
            bottom - top > 40 &&
            panels.every(
              (p) => p.right <= left || p.left >= right || p.bottom <= top || p.top >= bottom,
            )
          )
            rooms.push({ left, top, right, bottom });
  return rooms;
}
