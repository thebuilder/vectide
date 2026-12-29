import * as T from 'three';
import type { Point, Track } from './tracks';
import { waterHeight } from './water';

const HEIGHT = 190,
  DROPS = 520;

// The funnel leans and snakes. Drops and walls share the same axis.
const axisGLSL = `
  uniform float uTime;
  vec2 axis(float h) {
    float free = h*h*(3.-2.*h);
    return vec2(sin(h*3.1+uTime*.31)*15. + sin(h*8.3-uTime*.8)*3.2,
                cos(h*2.6-uTime*.27)*13. + sin(h*7.1+uTime*.9)*3.2) * free
         + vec2(26., 14.)*h*h;
  }`;

/** Points of the foam it leaves behind, and how long the foam lasts, in seconds. */
export const SPOUT_TRAIL = 12;
export const FOAM_LIFE = 9;
const TRAIL_STEP = 11;

/** Where the column has been: x, z and seconds since, the newest first. */
export class SpoutTrail {
  readonly points: T.Vector3[] = Array.from({ length: SPOUT_TRAIL }, () => new T.Vector3());
  private past: { x: number; z: number; time: number }[] = [];
  update(time: number, { x, z }: Point) {
    const last = this.past[0];
    // A new race or another course starts with clean water.
    if (last && (time < last.time || Math.hypot(x - last.x, z - last.z) > 60)) this.past = [];
    if (!this.past.length || Math.hypot(x - this.past[0].x, z - this.past[0].z) > TRAIL_STEP) {
      this.past.unshift({ x, z, time });
      this.past.length = Math.min(this.past.length, SPOUT_TRAIL - 1);
    } else if (this.past.length === 1) this.past[0].time = time;
    this.points[0].set(x, z, 0);
    for (let i = 1; i < SPOUT_TRAIL; i++) {
      const p = this.past[i - 1] ?? this.past.at(-1)!;
      this.points[i].set(p.x, p.z, time - p.time);
    }
  }
}

/** A column of spray and cloud between the storm and the sea. `spout.ts` moves it. */
export function createWaterspout(track: Track) {
  const group = new T.Group();
  group.name = 'waterspout';
  const uniforms = {
    uTime: { value: 0 },
    uFlash: { value: 0 },
    uSun: { value: new T.Color('#a9d8ff') },
    uCloud: { value: new T.Color(track.horizon) },
  };
  const wall = new T.CylinderGeometry(1, 1, 1, 40, 56, true).translate(0, 0.5, 0);
  // A dense core inside a thin, faster veil gives the column depth without volume rendering.
  for (const [layer, scale, density, spin] of [
    [0, 0.66, 1.15, 1],
    [1, 1, 0.7, 1.5],
  ]) {
    const funnel = new T.Mesh(
      wall,
      new T.ShaderMaterial({
        uniforms: {
          ...uniforms,
          uScale: { value: scale },
          uDensity: { value: density },
          uSpin: { value: spin },
        },
        transparent: true,
        depthWrite: false,
        vertexShader: `
          uniform float uScale;
          varying float vH;
          varying vec2 vAround;
          varying vec3 vNormal, vView;
          varying float vNear;
          ${axisGLSL}
          void main() {
            float h = position.y;
            // Narrow over the sea, then opening into the cloud base.
            float r = 4.2 + 4.*h + 9.*exp(-h*26.) + 62.*pow(smoothstep(.42,1.,h),2.6);
            r *= uScale*(1.+.07*sin(h*31.-uTime*4.));
            vec2 out2 = position.xz;
            vec3 local = vec3(out2.x*r, h*${HEIGHT}., out2.y*r);
            local.xz += axis(h);
            vec4 world = modelMatrix * vec4(local, 1.);
            vH = h;
            vAround = out2;
            vNormal = normalize(vec3(out2.x, -.25*smoothstep(.4,1.,h), out2.y));
            vView = normalize(cameraPosition - world.xyz);
            vNear = distance(cameraPosition, world.xyz);
            gl_Position = projectionMatrix * viewMatrix * world;
          }`,
        fragmentShader: `
          uniform float uTime, uFlash, uDensity, uSpin;
          uniform vec3 uSun, uCloud;
          varying float vH;
          varying vec2 vAround;
          varying vec3 vNormal, vView;
          varying float vNear;
          float hash(vec2 p) {
            vec3 q = fract(p.xyx*vec3(.1031,.1030,.0973));
            q += dot(q,q.yzx+33.33);
            return fract((q.x+q.y)*q.z);
          }
          // Wraps every "period" cells, so the seam behind the column never shows.
          float noise(vec2 p, float period) {
            vec2 i = floor(p), f = fract(p);
            f = f*f*(3.-2.*f);
            float l = mod(i.x,period), r = mod(i.x+1.,period);
            return mix(mix(hash(vec2(l,i.y)),hash(vec2(r,i.y)),f.x),
                       mix(hash(vec2(l,i.y+1.)),hash(vec2(r,i.y+1.)),f.x),f.y);
          }
          void main() {
            float turn = atan(vAround.y,vAround.x)/6.2831853+.5;
            // Water climbs in a spiral, faster near the sea where the funnel is tight.
            float wind = turn + vH*2.6 - uTime*.42*uSpin;
            float rise = vH*15. - uTime*1.7*uSpin;
            float ropes = noise(vec2(wind*7.,rise*.55),7.);
            float strands = noise(vec2(wind*23.,rise*1.5+4.),23.);
            float mist = ropes*.62+strands*.38;
            float facing = abs(dot(normalize(vNormal),vView));
            // Thin at the silhouette, so the edge dissolves instead of ending in a line.
            float body = smoothstep(.02,.62,facing);
            float top = 1.-smoothstep(.74,1.,vH);
            // It opens around the camera and thins into the spray at sea level, so a wall never cuts
            // across the picture or draws a line on the water.
            float open = smoothstep(7.,26.,vNear)*smoothstep(.006,.04,vH);
            float alpha = uDensity*body*smoothstep(.2,.72,mist+.22)*top*open;
            float moon = pow(max(0.,dot(normalize(vNormal),normalize(vec3(.98,.14,.17)))),1.5);
            vec3 deep = mix(vec3(.05,.10,.14), uCloud*.52, smoothstep(.05,.8,vH));
            vec3 color = deep + vec3(.22,.33,.38)*mist*mist*(1.-.55*vH);
            color += uSun*moon*(.12+.42*strands)*(1.-.5*vH);
            // Lightning behind the column shows through its thin parts.
            color += vec3(.65,.8,1.)*uFlash*(.35+.8*mist)*(1.2-facing);
            gl_FragColor = vec4(color,alpha);
          }`,
      }),
    );
    funnel.frustumCulled = false;
    funnel.renderOrder = 1 + layer * 0.1;
    group.add(funnel);
  }
  // Spray torn off the surface, thrown outward and pulled back up around the foot.
  const seeds = new Float32Array(DROPS * 3);
  let seed = 29;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < seeds.length; i++) seeds[i] = random();
  const drops = new T.BufferGeometry();
  drops.setAttribute('position', new T.BufferAttribute(seeds, 3));
  const spray = new T.Points(
    drops,
    new T.ShaderMaterial({
      uniforms: { ...uniforms, uPixels: { value: 600 } },
      transparent: true,
      depthWrite: false,
      vertexShader: `
        uniform float uPixels;
        varying float vAlpha;
        ${axisGLSL}
        void main() {
          float life = fract(position.x + uTime*(.16+.16*position.z));
          float climbs = step(.62, position.y);
          float r = mix(9. + 17.*life*(.5+position.z), 6. + 5.*position.z, climbs);
          float y = mix(15.*life*(1.-life)*(.6+2.*position.z), 62.*life, climbs);
          float a = position.y*41. + uTime*(2.6-1.1*climbs) + life*3.;
          vec3 local = vec3(cos(a)*r, y, sin(a)*r);
          local.xz += axis(y/${HEIGHT}.);
          vec4 view = viewMatrix * modelMatrix * vec4(local, 1.);
          vAlpha = smoothstep(0.,.12,life)*(1.-smoothstep(.45,1.,life))*mix(.3,.2,climbs);
          gl_Position = projectionMatrix * view;
          gl_PointSize = clamp(uPixels*(3.4+7.*life)/max(1.,-view.z), 2., 90.);
        }`,
      fragmentShader: `
        uniform float uFlash;
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord-.5)*2.;
          float puff = (1.-d)*(1.-d)*step(d,1.);
          gl_FragColor = vec4(vec3(.34,.47,.52)*(1.+.4*uFlash), puff*vAlpha*1.1);
        }`,
    }),
  );
  spray.name = 'waterspout-spray';
  spray.frustumCulled = false;
  spray.renderOrder = 1.2;
  const size = new T.Vector2();
  spray.onBeforeRender = (renderer, _scene, camera) => {
    const target = renderer.getRenderTarget();
    const height = target ? target.height : renderer.getDrawingBufferSize(size).y;
    spray.material.uniforms.uPixels.value = (height * camera.projectionMatrix.elements[5]) / 2;
  };
  group.add(spray);
  return {
    group,
    update(time: number, { x, z }: Point, flash = 0, reducedMotion = false) {
      const t = reducedMotion ? 0 : time;
      group.position.set(x, waterHeight(x, z, time, track) * 0.5 - 1, z);
      uniforms.uTime.value = t;
      uniforms.uFlash.value = flash;
    },
  };
}
