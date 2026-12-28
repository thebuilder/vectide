import { courseStyle } from './course-style';
import * as T from 'three';
import { auroraGLSL, auroraUniforms, paintAurora } from './aurora';
import type { Track } from './tracks';

export const sunDirection = new T.Vector3(2300, 330, 390).normalize();

export function createSky(track: Track) {
  const style = courseStyle(track.id);
  const aurora = style.showpieces.includes('aurora'),
    lit = !style.dark;
  const sky = new T.Mesh(
    new T.SphereGeometry(3000, 32, 16),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: {
        top: { value: new T.Color(track.sky) },
        bottom: { value: new T.Color(track.horizon) },
        sunDir: { value: sunDirection },
        corona: { value: new T.Color(style.corona) },
        disc: { value: new T.Color(style.disc) },
        bass: { value: 0 },
        time: { value: 0 },
        flash: { value: new T.Vector4(1, 0, 0, 0) },
        ...(aurora ? auroraUniforms : {}),
      },
      vertexShader: `
        varying vec3 vRay;
        void main(){
          vRay = position - cameraPosition;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
        }`,
      fragmentShader: `
        varying vec3 vRay;
        uniform vec3 top, bottom, sunDir, corona, disc;
        uniform float bass, time;
        uniform vec4 flash;
        ${aurora ? auroraGLSL : ''}
        float hash(vec2 p) {
          vec3 q = fract(p.xyx * vec3(.1031,.1030,.0973));
          q += dot(q,q.yzx+33.33);
          return fract((q.x+q.y)*q.z);
        }
        float noise(vec2 p) {
          vec2 i=floor(p), f=fract(p);
          f=f*f*(3.-2.*f);
          return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
        }
        void main() {
          vec3 ray = normalize(vRay);
          float h = max(0.,ray.y);
          float d = length(ray-sunDir);
          vec3 color = mix(bottom,top,smoothstep(.0,.43,h));
          color += corona*(.15*exp(-h*17.)${lit ? '+.34*exp(-d*6.)' : ''});
          // Wind-sheared cloud banks, common to every viewing direction.
          vec2 p = ray.xz/(h+.09) * 1.8 + vec2(time*.013,0.);
          float cloud = noise(p)*.65 + noise(p*2.7)*.25 + noise(p*7.5)*.1;
          float veil = smoothstep(.02,.13,h)*(1.-smoothstep(.26,.65,h));
          ${
            style.day
              ? `// Flat banks of cloud with a bright lower edge, cut from the same few colors as the coast.
          float soft = fwidth(cloud)+.006;
          float bank = smoothstep(.555-soft,.555+soft,cloud), heart = smoothstep(.62-soft,.62+soft,cloud);
          float toSun = pow(.5+.5*dot(ray,sunDir),1.5);
          vec3 lit = mix(vec3(.78,.2,.24),disc,toSun*.55);
          color = mix(color,mix(lit,top*.75+vec3(.07,.02,.07),heart),veil*bank*.8);`
              : `color *= 1.-.44*smoothstep(.50,.68,cloud)*veil;`
          }
          ${lit && !style.day ? 'color += corona*veil*.065*(.2+.8*exp(-d*1.5))*(1.-smoothstep(.0,.055,abs(cloud-.54)));' : ''}
          ${aurora ? 'color += auroraLight(ray)*(1.-.6*smoothstep(.45,.7,cloud)*veil);' : ''}
          // Lightning lights the cloud from inside, brightest around the strike.
          float bolt = max(0.,dot(ray,normalize(flash.xyz+vec3(0.,.001,0.))));
          color += vec3(.42,.55,.75)*flash.w*(.05+1.05*pow(bolt,22.))*(.12+1.25*cloud*cloud)*smoothstep(-.02,.1,h);
          ${
            lit
              ? `// A striped solar disc with a bright limb and an atmospheric halo.
          float radius = .084 + .002*bass;
          float y = (ray.y-sunDir.y)/radius;
          float aa = max(fwidth(d),.0001);
          float mask = 1.-smoothstep(radius-aa*.5,radius+aa*.5,d);
          float stripe = abs(fract(y*5.2+.5)-.5);
          float stripes = smoothstep(.0,.065,stripe-clamp(-y*.23,0.,.26));
          mask *= mix(stripes,1.,smoothstep(-.05,.01,y));
          color += corona*(.16*exp(-abs(d-radius)*45.)+.035*exp(-abs(d-.107)*500.));
          vec3 solar = mix(corona,disc,smoothstep(-1.,.75,y));
          color = mix(color,solar*(1.15+.6*smoothstep(.0,.95,y)),mask);`
              : ''
          }
          gl_FragColor = vec4(color,1.);
        }`,
    }),
  );
  if (aurora) paintAurora(sky);
  return sky;
}
