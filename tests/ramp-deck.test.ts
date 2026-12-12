import { Vector3 } from 'three';
import { expect, it } from 'vitest';
import { rampSurface } from '../src/game/physics';
import { createRampDeck } from '../src/game/ramp-deck';
import { TRACKS } from '../src/game/tracks';

it('keeps the illuminated markings just above the physical ramp along the whole incline', () => {
  for (const track of TRACKS) {
    for (const ramp of track.ramps) {
      const deck = createRampDeck(ramp);
      const positions = deck.geometry.getAttribute('position');
      for (let i = 0; i < positions.count; i++) {
        // Sample just inside the edge to allow for rounding in the mesh.
        const point = new Vector3().fromBufferAttribute(positions, i).multiplyScalar(0.99);
        deck.localToWorld(point);
        const surface = rampSurface(
          ramp.x + ramp.tx * point.z + ramp.tz * point.x,
          ramp.z + ramp.tz * point.z - ramp.tx * point.x,
          track,
        );
        expect(surface?.height).toBeCloseTo(ramp.baseHeight + point.y - 0.025, 4);
      }
      deck.geometry.dispose();
      deck.material.dispose();
    }
  }
});
