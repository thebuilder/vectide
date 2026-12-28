import { Raycaster, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { bareRamp } from '../src/game/bare-ramp';
import { rampSurface } from '../src/game/physics';
import { TRACKS } from '../src/game/tracks';

it('keeps the worn ramps on the slope that craft ride on', () => {
  let found = 0;
  for (const track of TRACKS.filter((t) => t.sluices?.length)) {
    const [sluice] = track.sluices!,
      ramp = track.ramps.find((r) => Math.hypot(r.x - sluice.x, r.z - sluice.z) < 70)!;
    for (const ice of [false, true]) {
      const slab = bareRamp(ramp, ice);
      slab.updateMatrixWorld();
      for (let along = -0.36; along <= 0.361; along += 0.06)
        for (let side = -0.3; side <= 0.301; side += 0.06) {
          const x = ramp.x + ramp.tx * along * ramp.length - ramp.tz * side * ramp.width,
            z = ramp.z + ramp.tz * along * ramp.length + ramp.tx * side * ramp.width,
            [hit] = new Raycaster(new Vector3(x, 20, z), new Vector3(0, -1, 0)).intersectObject(
              slab,
            );
          expect(Math.abs(hit.point.y - rampSurface(x, z, track)!.height)).toBeLessThan(0.2);
          found++;
        }
    }
  }
  expect(found).toBeGreaterThan(400);
});
