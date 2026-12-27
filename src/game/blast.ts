import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const BLAST_SECONDS = 0.72;

// Direction, reach, size and start delay of each puff. The low ring spreads over the water and
// the upper three carry the column.
const PUFFS: [x: number, y: number, z: number, size: number, delay: number][] = [
  [0, 0.25, 0, 0.62, 0],
  [0.62, 0.12, 0.1, 0.42, 0.04],
  [-0.5, 0.15, 0.42, 0.45, 0.08],
  [-0.12, 0.1, -0.64, 0.4, 0.03],
  [0.34, 0.2, 0.55, 0.36, 0.12],
  [-0.6, 0.18, -0.24, 0.34, 0.14],
  [0.12, 0.85, 0.05, 0.5, 0.05],
  [-0.2, 1.25, -0.1, 0.4, 0.12],
  [0.18, 1.6, 0.12, 0.28, 0.18],
];

export function createBlastGeometry(): T.BufferGeometry {
  const puffs = PUFFS.map(([x, y, z, size, delay]) => {
    const puff = new T.IcosahedronGeometry(1, 5);
    const count = puff.attributes.position.count;
    const fill = (values: number[]) =>
      new T.BufferAttribute(
        new Float32Array(count * values.length).map((_, i) => values[i % values.length]),
        values.length,
      );
    puff.setAttribute('centre', fill([x, y, z]));
    puff.setAttribute('puff', fill([size, delay]));
    return puff;
  });
  const merged = mergeGeometries(puffs);
  puffs.forEach((puff) => puff.dispose());
  return merged;
}

/** A cluster of burning puffs. Each one swells, cools from its edges and burns through to nothing. */
export function createBlastMaterial(): T.ShaderMaterial {
  return new T.ShaderMaterial({
    uniforms: { uAge: { value: 0 }, uSeed: { value: 0 } },
    vertexShader: `
      attribute vec3 centre;
      attribute vec2 puff;
      uniform float uAge, uSeed;
      varying vec3 vGas, vNormalView, vView;
      varying float vAge;
      void main() {
        vAge = clamp((uAge - puff.y) / (1. - puff.y), 0., 1.);
        float open = 1. - pow(1. - vAge, 3.);
        float turn = uSeed + puff.y * 5.;
        mat2 spin = mat2(cos(turn), sin(turn), -sin(turn), cos(turn));
        vec3 place = centre;
        place.xz = spin * place.xz;
        vec3 direction = normalize(position);
        vGas = direction * 1.6 + centre * 3.1 + uSeed;
        vec3 shape = place * open + direction * puff.x * (.25 + open * .85);
        vec4 view = modelViewMatrix * vec4(shape, 1.);
        vNormalView = normalize(normalMatrix * direction);
        vView = -normalize(view.xyz);
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: `
      uniform float uAge;
      varying vec3 vGas, vNormalView, vView;
      varying float vAge;
      float hash(vec3 p) {
        p = fract(p * .3183 + vec3(.71, .113, .419));
        p *= 17.;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }
      float noise(vec3 p) {
        vec3 i = floor(p), f = fract(p);
        f = f * f * (3. - 2. * f);
        return mix(mix(mix(hash(i), hash(i + vec3(1., 0., 0.)), f.x),
                       mix(hash(i + vec3(0., 1., 0.)), hash(i + vec3(1., 1., 0.)), f.x), f.y),
                   mix(mix(hash(i + vec3(0., 0., 1.)), hash(i + vec3(1., 0., 1.)), f.x),
                       mix(hash(i + vec3(0., 1., 1.)), hash(i + 1.), f.x), f.y), f.z);
      }
      void main() {
        vec3 gas = vGas + vec3(0., -vAge * .9, 0.);
        float billow = noise(gas * 1.5) * .62 + noise(gas * 3.6) * .38;
        float facing = clamp(dot(normalize(vNormalView), normalize(vView)), 0., 1.);
        if (billow * .75 + facing * .35 < vAge * 1.18 - .08) discard;
        float heat = facing * .95 + billow * .75 - vAge * 1.75;
        vec3 color = mix(vec3(.02, .014, .022), vec3(.34, .035, .03), smoothstep(-.42, -.18, heat));
        color = mix(color, vec3(1.35, .27, .05), smoothstep(-.02, .12, heat));
        color = mix(color, vec3(2.1, 1.02, .3), smoothstep(.42, .54, heat));
        color = mix(color, vec3(2.6, 2.2, 1.6), smoothstep(.92, 1.04, heat));
        gl_FragColor = vec4(color, 1.);
      }`,
  });
}
