import { ShaderChunk, Vector2 } from 'three';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { expect, it } from 'vitest';
import { guardBloom } from '../src/game/finite';

// Both patches replace text inside Three.js, so an update could quietly undo them.
it('keeps one broken pixel from spreading', () => {
  expect(ShaderChunk.normal_fragment_begin).toContain('1e-12');
  const bloom = new UnrealBloomPass(new Vector2(1, 1), 0.3, 0.2, 1);
  guardBloom(bloom);
  expect(bloom.materialHighPassFilter.fragmentShader).toContain('isnan');
});
