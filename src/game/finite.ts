import { ShaderChunk } from 'three';
import type { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

/**
 * A flat-shaded pixel takes its normal from its neighbors. Now and then those line up, the normal has
 * no length, and the pixel becomes NaN. Bloom then spreads that one pixel into a large black shape.
 */
const flat = 'normalize( cross( fdx, fdy ) )';
ShaderChunk.normal_fragment_begin = ShaderChunk.normal_fragment_begin.replace(
  flat,
  'normalize( cross( fdx, fdy ) + vec3( 0., 0., 1e-12 ) )',
);

/** Whatever else goes wrong in one pixel should stay in that pixel. */
export function guardBloom(bloom: UnrealBloomPass) {
  const material = bloom.materialHighPassFilter;
  material.fragmentShader = material.fragmentShader.replace(
    'vec4 texel = texture2D( tDiffuse, vUv );',
    `vec4 texel = texture2D( tDiffuse, vUv );
      if ( any( isnan( texel ) ) || any( isinf( texel ) ) ) texel = vec4( 0. );`,
  );
}
