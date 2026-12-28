import { currentAt, type Current } from './current';
import type { ShoreField } from './shore';

/** The speed of the water in every cell of the shore grid, along x and z. */
export function currentWater(currents: readonly Current[], field: ShoreField): Float32Array {
  const cells = new Float32Array(field.width * field.height * 2);
  for (let row = 0; row < field.height; row++)
    for (let column = 0; column < field.width; column++) {
      const { x, z } = currentAt(
        field.x + column * field.spacing,
        field.z + row * field.spacing,
        currents,
      );
      cells.set([x, z], (row * field.width + column) * 2);
    }
  return cells;
}

/**
 * A current is a lane of bright turquoise between darker, still water. Flecks of foam ride along
 * at the speed the current pushes a craft. The pattern moves for a few seconds and then starts over,
 * and a second copy, half a turn later, hides the moment it does.
 */
export const flowGLSL = `
        float rush=length(vDam);
        if(rush>.05) {
          float pull=smoothstep(.2,3.4,rush);
          vec3 fast=mix(vec3(.0,.2,.235),vec3(.02,.42,.4),.2+.8*broadNoise);
          color=mix(color,fast,pull*(.62+.12*crest)*(1.-.3*fresnel));
          if(distanceToCamera<190.) {
            float cover=0., dents=0.;
            for(int i=0;i<2;i++) {
              float phase=fract(uTime*.34+.5*float(i)+.37*noise(vWorld.xz*.021));
              vec2 q=vWorld.xz-vDam*(phase-.5)*2.94+vec2(37.,11.)*float(i);
              float weight=1.-abs(phase*2.-1.);
              // Boils rise to the surface as smooth rounds, and the foam collects between them.
              float boil=noise(q*.16)*.62+noise(q*.37+8.)*.38;
              float edge=1.-smoothstep(.0,.11+.09*pull,abs(boil-.5));
              float web=cellWall(q*1.3+vec2(noise(q*1.1),noise(q*1.1+17.))*1.9+vec2(noise(q*4.),noise(q*4.+5.))*.35);
              float fleck=smoothstep(.5,.78,noise(q*1.35+3.)*.6+noise(q*3.3)*.4+edge*.2);
              float lace=1.-smoothstep(.02,.17,web);
              cover+=weight*(edge*(.35+.65*lace)*smoothstep(.3,.62,noise(q*2.1)*.7+noise(q*8.)*.3)+fleck*.5*lace);
              dents+=weight*(boil-.5);
            }
            // Loose foam gathers along the line where fast water passes slow water.
            float seam=smoothstep(.15,.9,rush)*(1.-smoothstep(1.,2.8,rush));
            cover*=.75*pull+.75*seam;
            float fade=1.-smoothstep(90.,190.,distanceToCamera);
            color*=1.+dents*.55*pull*fade;
            color=mix(color,vec3(.6,.86,.78),clamp(cover,0.,1.)*.62*fade);
          }
        }`;
