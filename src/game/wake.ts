import * as T from 'three';
import type { Racer } from './physics';
import type { Spectrum } from './spectrum';
import { waterHeight, type WaterProfile } from './water';

type Point = {
  x: number;
  z: number;
  yaw: number;
  time: number;
  pace: number;
  travel: number;
  connected: boolean;
};
const RIDERS = 12,
  POINTS = 72,
  LIFETIME = 2.4;
/** Broken foam fills the widening trail behind each hull and follows the displaced water. */
export class Wake {
  readonly object: T.Mesh<T.BufferGeometry, T.ShaderMaterial>;
  private airborne = new Set<number>();
  private trails = new Map<number, Point[]>();
  private positions = new Float32Array(RIDERS * POINTS * 4 * 3);
  private across = new Float32Array(RIDERS * POINTS * 4);
  private flow = new Float32Array(RIDERS * POINTS * 4 * 2);
  private opacity = new Float32Array(RIDERS * POINTS * 4);
  private indices = new Uint16Array(RIDERS * (POINTS - 1) * 18);
  activeSegments = 0;
  constructor() {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute(
      'position',
      new T.BufferAttribute(this.positions, 3).setUsage(T.DynamicDrawUsage),
    );
    geometry.setAttribute(
      'opacity',
      new T.BufferAttribute(this.opacity, 1).setUsage(T.DynamicDrawUsage),
    );
    geometry.setAttribute(
      'across',
      new T.BufferAttribute(this.across, 1).setUsage(T.DynamicDrawUsage),
    );
    geometry.setAttribute('flow', new T.BufferAttribute(this.flow, 2).setUsage(T.DynamicDrawUsage));
    geometry.setIndex(new T.BufferAttribute(this.indices, 1).setUsage(T.DynamicDrawUsage));
    geometry.setDrawRange(0, 0);
    this.object = new T.Mesh(
      geometry,
      new T.ShaderMaterial({
        uniforms: { uMusic: { value: new T.Vector3() } },
        transparent: true,
        depthWrite: false,
        // Overlapping trails keep the brighter foam. Alpha blending would stack a pack's wakes
        // into a solid white sheet.
        blending: T.CustomBlending,
        blendEquation: T.MaxEquation,
        blendSrc: T.OneFactor,
        blendDst: T.OneFactor,
        side: T.DoubleSide,
        vertexShader: `
          attribute float opacity;
          attribute float across;
          attribute vec2 flow;
          varying float vOpacity;
          varying float vAcross;
          varying vec2 vFlow;
          void main(){
            vOpacity=opacity;
            vAcross=across;
            vFlow=flow;
            vec4 view=modelViewMatrix*vec4(position,1.);
            gl_Position=projectionMatrix*view;
            // The trail is wider than a water facet and cuts through its folds. Test its
            // depth slightly nearer the eye, without moving the foam on screen.
            float away=length(view.xyz);
            vec4 lifted=projectionMatrix*vec4(view.xyz*(1.-.38/max(away,1.)),1.);
            gl_Position.z=lifted.z/lifted.w*gl_Position.w;
          }`,
        fragmentShader: `
          uniform vec3 uMusic;
          varying float vOpacity;
          varying float vAcross;
          varying vec2 vFlow;
          float hash(vec2 p){
            vec3 q=fract(p.xyx*vec3(.1031,.103,.0973));
            q+=dot(q,q.yzx+33.33);
            return fract((q.x+q.y)*q.z);
          }
          float noise(vec2 p){
            vec2 i=floor(p),f=smoothstep(0.,1.,fract(p));
            return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),
                       mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
          }
          void main(){
            // Stretch the foam along the path of the stern. Warp its two
            // diverging crests with slower eddies, leaving a narrow pump trail.
            float edge=abs(vAcross);
            vec2 flow = vFlow*vec2(6.7,3.8);
            float eddy = noise(flow*.52);
            flow += 1.7*vec2(eddy,noise(flow.yx*.73));
            float curl = noise(flow*1.35);
            float fine = noise(flow*vec2(4.,5.));
            float grain = mix(fine,.5,smoothstep(.35,1.5,length(fwidth(flow))*5.));
            float churn = .28*eddy + .33*curl + .39*grain;
            float crest = edge-.7+.23*(eddy-.5)+.12*(curl-.5);
            float ridge = 1.-smoothstep(.015,.195,abs(crest));
            float jet = 1.-smoothstep(.025,.31,abs(vFlow.x+.18*(eddy-.5)));
            float feather = 1.-smoothstep(.76,1.,edge+.18*(.5-curl));
            // Old foam breaks up into patches and lets the sea back through.
            float spent = .2*(1.-smoothstep(.1,.75,vOpacity));
            float foam = smoothstep(.475+spent,.72+spent,churn+.17*ridge+.125*jet);
            float wash = (.17+.39*churn)*(.7+.3*ridge);
            vec3 color=mix(vec3(.016,.22,.28),vec3(.52,.84,.86),foam);
            color+=vec3(.1,.12,.1)*ridge*foam;
            color+=mix(vec3(.015,.1,.07),vec3(.08,.035,.1),uMusic.y)*uMusic.x*foam;
            color+=vec3(.035,.05,.06)*uMusic.z*smoothstep(.63,.8,churn);
            gl_FragColor=vec4(color*vOpacity*mix(wash*.8,.9,foam)*feather,1.);
          }`,
      }),
    );
    this.object.frustumCulled = false;
    this.object.name = 'hull-wakes';
  }
  clear() {
    this.trails.clear();
    this.airborne.clear();
    this.activeSegments = 0;
    this.object.geometry.setDrawRange(0, 0);
  }
  reactToMusic(bands: Spectrum, dt: number, enabled = true) {
    const value = this.object.material.uniforms.uMusic.value as T.Vector3;
    if (!enabled) {
      value.set(0, 0, 0);
      return;
    }
    const blend = 1 - Math.exp(-dt * 3);
    value.x += (bands.low - value.x) * blend;
    value.y += (bands.mid - value.y) * blend;
    value.z += (bands.high - value.z) * blend;
  }
  update(racers: Racer[], time: number, water: WaterProfile) {
    const ids = new Set(racers.map((r) => r.id));
    for (const id of this.trails.keys())
      if (!ids.has(id)) {
        this.trails.delete(id);
        this.airborne.delete(id);
      }
    let vertex = 0,
      index = 0;
    const write = (p: Point, across: number, tip: boolean) => {
      const age = Math.max(0, time - p.time),
        width = 0.76 + age * (1.05 + p.pace * 0.85) + 0.6 * (1 - Math.exp(-age * 6)),
        lateral = across * width,
        x = p.x + Math.cos(p.yaw) * lateral,
        z = p.z - Math.sin(p.yaw) * lateral;
      const offset = vertex * 3;
      this.positions[offset] = x;
      this.positions[offset + 1] = waterHeight(x, z, time, water) + 0.055;
      this.positions[offset + 2] = z;
      this.across[vertex] = across;
      this.flow[vertex * 2] = lateral;
      this.flow[vertex * 2 + 1] = p.travel;
      const contact = tip ? 0 : Math.min(age / 0.045, 1);
      this.opacity[vertex++] =
        contact * (2 - contact) * Math.pow(Math.max(0, 1 - age / LIFETIME), 1.4) * p.pace * 0.92;
    };
    for (const r of racers.slice(0, RIDERS)) {
      let trail = this.trails.get(r.id) ?? [];
      let stern: Point | undefined;
      const x = r.x - Math.sin(r.yaw) * 1.28,
        z = r.z - Math.cos(r.yaw) * 1.28;
      const last = trail.at(-1),
        distance = last ? Math.hypot(x - last.x, z - last.z) : 0,
        speed = Math.hypot(r.vx, r.vz);
      if (
        r.recovery.phase !== 'riding' ||
        (last && !this.airborne.has(r.id) && (time < last.time || distance > 12))
      ) {
        trail = [];
        this.airborne.delete(r.id);
      } else if (r.wet === 0 || r.onRamp) {
        this.airborne.add(r.id);
      } else if (speed > 3) {
        const point = {
          x,
          z,
          yaw: r.yaw,
          time,
          connected: !this.airborne.has(r.id),
          pace: Math.min(speed / 22, 1),
          travel: (last?.travel ?? 0) + distance,
        };
        if (!last || !point.connected || distance >= 0.75) {
          trail.push(point);
          this.airborne.delete(r.id);
        } else if (distance > 0) {
          // Follow the moving contact without retaining an extra sample per frame.
          stern = point;
        }
      }
      trail = trail.filter((p) => time - p.time < LIFETIME).slice(-POINTS);
      this.trails.set(r.id, trail);
      const strip = stern ? [...trail.slice(1 - POINTS), stern] : trail;
      const base = vertex;
      for (let i = 0; i < strip.length; i++) {
        const tip = i === 0 || !strip[i].connected || !strip[i + 1]?.connected;
        write(strip[i], -1, tip);
        write(strip[i], -1 / 3, tip);
        write(strip[i], 1 / 3, tip);
        write(strip[i], 1, tip);
      }
      for (let i = 1; i < strip.length; i++) {
        if (!strip[i].connected) continue;
        for (let side = 0; side < 3; side++) {
          const a = base + (i - 1) * 4 + side,
            b = a + 4;
          this.indices[index++] = a;
          this.indices[index++] = b;
          this.indices[index++] = b + 1;
          this.indices[index++] = a;
          this.indices[index++] = b + 1;
          this.indices[index++] = a + 1;
        }
      }
    }
    this.activeSegments = index / 18;
    this.object.geometry.setDrawRange(0, index);
    this.object.geometry.index!.needsUpdate = true;
    this.object.geometry.attributes.position.needsUpdate = true;
    this.object.geometry.attributes.opacity.needsUpdate = true;
    this.object.geometry.attributes.across.needsUpdate = true;
    this.object.geometry.attributes.flow.needsUpdate = true;
  }
  dispose() {
    this.object.geometry.dispose();
    this.object.material.dispose();
  }
}
