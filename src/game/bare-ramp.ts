import * as T from 'three';
import { noiseGLSL } from './dam';
import { iceMaterial, paint } from './ice';
import { swell } from './math';
import type { Ramp } from './tracks';

/**
 * A tipped floe or a worn slab of concrete. The middle is flat, because craft ride on the plain
 * slope underneath. Toward the sides it rounds off and ends in a broken edge.
 */
function brokenSlab({ width, length, height, baseHeight }: Ramp, ice: boolean): T.BufferGeometry {
  const w = width / 2,
    l = length / 2,
    steps = ice ? 64 : 88,
    // Ice wears down to an oval. Concrete keeps its shape and loses chips.
    corner = ice ? 5 : 11,
    chips = ice ? 1 : 0.7,
    waves = ice ? 1 : 0.25;
  const slope = (z: number) => (Math.min(z, l) / length + 0.5) * height;
  const noise = (i: number, salt: number) => {
    const n = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
    return n - Math.floor(n);
  };
  const columns = Array.from({ length: steps }, (_, i) => {
    const angle = (i / steps) * Math.PI * 2,
      [sin, cos] = [Math.sin(angle), Math.cos(angle)],
      round = (Math.abs(sin) ** corner + Math.abs(cos) ** corner) ** (-1 / corner),
      // A few columns make one piece of the edge, sunk or broken off by its own amount.
      piece = Math.floor(i / 3.3 + 0.8 * Math.sin(i * 0.41)),
      sunk = noise(piece, 1),
      back = chips * (0.75 * noise(piece, 2) ** (ice ? 1.5 : 3) + 0.2 * noise(i, 3)),
      reach = 1 + waves * (0.035 * Math.sin(angle * 3 + 1) + 0.025 * Math.sin(angle * 7));
    const at = (out: number, drop: number, depth = 0, share = 1) => {
      const x = sin * round * (w * share * reach + out),
        z = cos * round * (l * share * reach + out),
        hump = waves * 0.09 * swell(x + 40, z, 3.4, 5) * (1 - share * 0.4);
      return { x, y: slope(z) + hump - drop, z, depth };
    };
    /** Down to a height above the sea instead of below the slope. */
    const sea = (out: number, y: number, depth: number) => {
      const corner = at(out, 0, depth);
      return { ...corner, y: Math.min(corner.y - 0.25, y - baseHeight) };
    };
    return [
      at(0, 0, 0, 0.4),
      at(0, 0, 0, 0.7),
      at(-0.75, 0.02 + 0.05 * sunk),
      at(-0.2 - 0.5 * back, 0.12 + 0.18 * sunk),
      at(0.3 - back, 0.38 + 0.34 * sunk, 0.15),
      sea(0.1 - back, 0.55 + 0.25 * noise(i, 4), 0.55 * noise(i, 5)),
      sea(0.6 - 0.4 * back, 0.24, 0.1),
      sea(0.75, -0.1, 0),
      sea(0.3, -3, 0),
    ];
  });
  const positions: number[] = [],
    depths: number[] = [];
  type Corner = (typeof columns)[number][number];
  const face = (...corners: Corner[]) => {
    for (const { x, y, z, depth } of corners) {
      positions.push(x, y + baseHeight, z);
      depths.push(depth);
    }
  };
  const middle = { x: 0, y: slope(0), z: 0, depth: 0 };
  columns.forEach((column, i) => {
    const next = columns[(i + 1) % steps];
    face(middle, column[0], next[0]);
    for (let ring = 0; ring < column.length - 1; ring++) {
      face(column[ring], column[ring + 1], next[ring]);
      face(next[ring], column[ring + 1], next[ring + 1]);
    }
  });
  return paint(positions, depths, 3);
}

const concrete = (color: T.ColorRepresentation) =>
  new T.ShaderMaterial({
    uniforms: { slab: { value: new T.Color(color) } },
    vertexShader: `
      varying vec3 vAt, vUp;
      void main(){
        vAt = position;
        vUp = normalize(mat3(modelMatrix)*normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec3 vAt, vUp;
      uniform vec3 slab;
      ${noiseGLSL}
      void main() {
        vec2 p = vAt.xz;
        float top = smoothstep(.75,.95,vUp.y);
        float broad = noise(p*.35+40.)*.6+noise(p*.9+47.)*.4;
        float grain = noise(vec2(p.x+p.y*.3,p.y+vAt.y*2.)*vec2(5.,3.)+60.);
        vec3 color = slab*(.5+.55*broad+.16*grain);
        // Poured in slabs: open joints, dark runs of water and pale scuffs.
        vec2 bay = vec2(2.9,4.1), joint = abs(fract(p/bay+.5)-.5)*bay;
        color *= 1.-.6*top*(1.-smoothstep(.04,.13,min(joint.x,joint.y)));
        color *= 1.-.4*smoothstep(.55,.8,noise(vec2(p.x*1.3,p.y*.18)+30.));
        color += slab*.35*top*smoothstep(.7,.85,noise(vec2(p.x*3.,p.y*.35)+49.));
        // Broken faces show the darker, coarser inside.
        color *= mix(.42+.2*noise(vec2(p.x+p.y,vAt.y)*4.+80.),1.,smoothstep(.2,.85,vUp.y));
        // Weed and water where the sea washes over it.
        float wet = 1.-smoothstep(.15,.9+.5*broad,vAt.y);
        color = mix(color,color*vec3(.42,.52,.42),wet);
        gl_FragColor = vec4(color,1.);
      }`,
  });

/** What stands in front of a hidden way through. It has no markings, and looks like part of the coast. */
export function bareRamp(ramp: Ramp, ice: boolean) {
  const slab = new T.Mesh(brokenSlab(ramp, ice), ice ? iceMaterial() : concrete(0x5a544c));
  slab.name = 'bare ramp';
  slab.position.set(ramp.x, 0, ramp.z);
  slab.rotation.y = Math.atan2(ramp.tx, ramp.tz);
  return slab;
}
