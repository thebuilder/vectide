import * as T from 'three';
import type { Ramp } from './tracks';

/** Paint the sloping deck. The rigid wedge underneath owns contact and collision. */
export function createRampDeck(ramp: Ramp) {
  const { width, length, height } = ramp;
  const deck = new T.Mesh(
    new T.PlaneGeometry(width, Math.hypot(length, height)),
    new T.ShaderMaterial({
      // Render after the ocean so submerged markings disappear under each wave.
      transparent: true,
      uniforms: { time: { value: 0 } },
      vertexShader: `
        varying vec2 vUv;
        void main(){
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
        }`,
      fragmentShader: `
        varying vec2 vUv;
        uniform float time;
        float stripe(float p, float width) {
          float aa = max(fwidth(p),.001);
          return 1.-smoothstep(width-aa,width+aa,abs(fract(p)-.5));
        }
        void main() {
          float x = abs(vUv.x-.5)*2.;
          float y = 1.-vUv.y;
          float slats = stripe(y*48.,.044);
          float seam = stripe(x*5.+.5,.018);
          vec3 color = mix(vec3(.021,.017,.031),vec3(.11,.044,.032),x);
          color *= 1.-.7*max(slats,seam);
          float arrow = y*10.+x*1.35;
          float chevrons = stripe(arrow,.105) * (1.-smoothstep(.59,.62,x));
          float edge = smoothstep(.71,.74,x)*(1.-smoothstep(.88,.9,x));
          float hatching = stripe(y*24.+x*1.7,.28);
          float rail = smoothstep(.93,.95,x);
          float sweep = pow(.5+.5*cos(6.283*(y*2.-time*1.25)),3.);
          color += vec3(1.,.34,.045)*(rail*1.8+edge*hatching*.85+chevrons*(.48+1.5*sweep));
          color += vec3(.38,.09,.015)*(pow(x,8.)+.22*sweep);
          color += vec3(2.,1.1,.42)*smoothstep(.979,.984,y);
          gl_FragColor = vec4(color,1.);
        }`,
    }),
  );
  // Plane +Y points toward the approach after rotation. The lip is at +Z.
  deck.rotation.x = -Math.PI / 2 - Math.atan2(height, length);
  deck.position.y = height / 2 + 0.025;
  return deck;
}
