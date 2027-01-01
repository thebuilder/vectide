import { expect, it } from 'vitest';
import { gatePointClear } from '../src/game/course-layout';
import { missedGate, offCourse } from '../src/game/off-course';
import { TRACKS } from '../src/game/tracks';

const track = TRACKS[5],
  gate = (name: string) => track.gates.findIndex((g) => g.name === name);

it.each([
  [
    'the wide line through the creek bend',
    'Creek bend',
    [
      [222, -104],
      [250, -90],
      [260, -66],
    ],
  ],
  [
    'the jump over the reed spit',
    'Reed spit',
    [
      [205, -10],
      [180, 6],
      [146, 28],
    ],
  ],
  [
    'the way around the reed spit',
    'Reed spit',
    [
      [215, 44],
      [180, 62],
    ],
  ],
  [
    'the far side of the bridge pier',
    'Bridge',
    [
      [-28, -60],
      [-36, -120],
      [-34, -180],
    ],
  ],
  [
    'the wide line into the creek',
    'Creek mouth',
    [
      [245, -330],
      [242, -290],
    ],
  ],
  [
    'the wide line around the hairpin',
    'Creek hairpin',
    [
      [120, -185],
      [97, -165],
    ],
  ],
] as const)('raises no warning on %s', (_, next, spots) => {
  for (const [x, z] of spots) {
    expect(gatePointClear(x, z, track.land), `water at ${x}, ${z}`).toBe(true);
    const rider = { x, z, nextGate: gate(next) };
    expect(offCourse(track, rider), `off course at ${x}, ${z}`).toBe(false);
    expect(missedGate(track, rider), `missed at ${x}, ${z}`).toBe(false);
  }
});

it.each(TRACKS)('accepts the full width between the gates on $name', (course) => {
  const { points, gates, length } = course,
    n = points.length;
  for (let i = 0; i < n; i += 8) {
    const next = Math.max(
        0,
        gates.findIndex((g) => g.routeIndex! > i),
      ),
      p = points[i],
      q = points[(i + 1) % n],
      step = Math.hypot(q.x - p.x, q.z - p.z) || 1,
      reach = Math.min(gates[next].width, gates[(next || gates.length) - 1].width) / 2;
    // The last metres before a gate are its own business.
    if ((((gates[next].routeIndex! - i + n) % n) * length) / n < 40) continue;
    for (const side of [-reach, reach]) {
      const x = p.x - ((q.z - p.z) / step) * side,
        z = p.z + ((q.x - p.x) / step) * side;
      if (!gatePointClear(x, z, course.land)) continue;
      expect(offCourse(course, { x, z }), `${x}, ${z}`).toBe(false);
      expect(missedGate(course, { x, z, nextGate: next }), `missed ${x}, ${z}`).toBe(false);
    }
  }
});

it('still notices a rider who leaves the course or passes a gate', () => {
  expect(offCourse(track, { x: -90, z: -450 })).toBe(true);
  const g = track.gates[gate('Reed spit')];
  expect(
    missedGate(track, { x: g.x + g.tx * 15, z: g.z + g.tz * 15, nextGate: gate('Reed spit') }),
  ).toBe(true);
});
