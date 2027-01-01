import * as T from 'three';
import { DRIFT_COLORS, driftStep } from './drift';
import type { Racer } from './physics';
import { landingStrength } from './rider-load';
import type { Track } from './tracks';
import { waterHeight, type WaterProfile } from './water';

/** A droplet's long axis follows its velocity in view space. Once it
 * splashes down the same instance becomes a horizontal foam patch. */
function sprayMaterial() {
  return new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute float aFoam;
      attribute float aLife;
      varying vec2 vUv;
      varying float vOpacity;
      varying float vFoam;
      varying float vWidth;
      varying float vSeed;
      varying vec3 vTint;
      void main() {
        vUv = uv * 2. - 1.;
        vOpacity = clamp(aLife / (aFoam > 1.5 ? 1. : .14),0.,1.);
        vFoam = aFoam;
        vSeed = fract(float(gl_InstanceID)*.61803);
        vWidth = length(instanceMatrix[0].xyz);
        vTint = vec3(.63,.88,.84);
        #ifdef USE_INSTANCING_COLOR
          vTint = instanceColor;
        #endif
        vec4 center = modelViewMatrix * instanceMatrix[3];
        if(aFoam > .5){
          vec3 offset = instanceMatrix[0].xyz * position.x - instanceMatrix[2].xyz * position.y;
          center.xyz += mat3(modelViewMatrix) * offset;
        } else {

          vec3 axis = mat3(modelViewMatrix) * instanceMatrix[2].xyz;
          vec2 dir = length(axis.xy) > .0001 ? normalize(axis.xy) : vec2(0.,1.);
          vec2 across = vec2(dir.y,-dir.x);
          center.xy += across*position.x*vWidth + dir*position.y*max(vWidth,length(axis.xy));
        }
        gl_Position = projectionMatrix * center;
      }`,
    fragmentShader: `
      varying vec2 vUv;
      varying float vOpacity;
      varying float vFoam;
      varying float vWidth;
      varying float vSeed;
      varying vec3 vTint;
      vec2 hash(vec2 p) {
        vec3 q = fract(p.xyx * vec3(.1031,.103,.0973));
        q += dot(q,q.yzx+33.33);
        return fract((q.xx+q.yz)*q.zy);
      }
      void main(){
        float r = length(vUv);
        float mist = 1.-smoothstep(.05,1.,r);
        float core = 1.-smoothstep(.09,.34,r);
        float halo = 1.-smoothstep(.28,.65,r);
        // Each wide sheet contains fine, broken streaks. Keep a soft veil
        // when individual flecks fall below a pixel.
        vec2 cell = vUv * vec2(6.,4.) + vSeed*31.;
        vec2 seed = hash(floor(cell));
        float fleck = 1.-smoothstep(.035,.24,length(fract(cell)-.2-.6*seed));
        float detail = 1.-smoothstep(.32,1.,length(fwidth(cell)));
        float sheet = mist*(.085+mix(.016,.54*fleck*seed.y,detail));
        // The broad landing fans break up into streaks and a veil of mist.
        if (vWidth > .55 && vFoam < .5) {
          vec2 spray = vUv*vec2(14.,6.) + vSeed*47.;
          vec2 grain = hash(floor(spray));
          float streak = length((fract(spray)-.2-.6*grain)*vec2(1.6,.7));
          float tips = (1.-smoothstep(.03,.24,streak))*grain.y;
          sheet = mist*(.026 + detail*(tips + .68*fleck*seed.y));
        }
        float drop = mix(.66*core+.09*halo+.03*mist,sheet,smoothstep(.15,.23,vWidth));
        float foam = .13*mist + .07*halo;
        vec3 tint = mix(vTint,vec3(.77,.94,1.),.45)*.82;
        if (vFoam > 1.5) {
          // Behind a swimmer it is thicker, and thins out slowly.
          foam = .36*mist;
          tint = vec3(.66,.88,.9);
        }
        gl_FragColor = vec4(tint, mix(drop,foam,min(vFoam,1.))*vOpacity);
      }`,
  });
}

export class VoxelSpray {
  readonly object: T.InstancedMesh<T.PlaneGeometry, T.ShaderMaterial>;
  private positions: Float32Array;
  private velocities: Float32Array;
  private life: Float32Array;
  private sizes: Float32Array;
  private foam: Uint8Array;
  private cursor = 0;
  private emission = new Map<number, number>();
  private lastWet = new Map<number, number>();
  private lastVy = new Map<number, number>();
  private splashes = new Map<number, { strength: number; age: number; emitted: number }>();
  onLanding?: (id: number, strength: number) => void;
  /** The hull goes under, or comes back out with this upward speed. */
  onDive?: (id: number, out: number) => void;
  private sunk = new Set<number>();
  private streaming = new Map<number, number>();
  private dummy = new T.Object3D();
  private white = new T.Color('#ddfff3');
  private blue = new T.Color('#87dfcf');
  private charged = DRIFT_COLORS.map((c) => new T.Color(...c));
  activeCount = 0;

  constructor(private readonly capacity = 4200) {
    this.positions = new Float32Array(capacity * 3);
    this.velocities = new Float32Array(capacity * 3);
    this.life = new Float32Array(capacity);
    this.sizes = new Float32Array(capacity);
    this.foam = new Uint8Array(capacity);
    this.object = new T.InstancedMesh(new T.PlaneGeometry(1, 1), sprayMaterial(), this.capacity);
    this.object.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.object.frustumCulled = false;
    this.object.renderOrder = 1;
    this.object.geometry.setAttribute(
      'aFoam',
      new T.InstancedBufferAttribute(this.foam, 1).setUsage(T.DynamicDrawUsage),
    );
    this.object.geometry.setAttribute(
      'aLife',
      new T.InstancedBufferAttribute(this.life, 1).setUsage(T.DynamicDrawUsage),
    );
    this.clear();
  }
  dispose() {
    this.object.dispose();
    this.object.geometry.dispose();
    this.object.material.dispose();
  }

  clear() {
    this.life.fill(0);
    this.lastWet.clear();
    this.lastVy.clear();
    this.splashes.clear();
    this.emission.clear();
    this.sunk.clear();
    this.streaming.clear();
    this.activeCount = 0;
    this.dummy.position.set(0, -999, 0);
    this.dummy.scale.setScalar(0);
    this.dummy.updateMatrix();
    for (let i = 0; i < this.capacity; i++) this.object.setMatrixAt(i, this.dummy.matrix);
    this.object.instanceMatrix.needsUpdate = true;
  }
  burst(x: number, y: number, z: number, strength = 1) {
    for (let n = 0; n < Math.ceil(140 * strength); n++) {
      const i = this.cursor++ % this.capacity,
        j = i * 3;
      const theta = Math.random() * Math.PI * 2;
      const speed = (5 + Math.random() * 14) * Math.sqrt(strength);
      this.foam[i] = 0;
      this.life[i] = 0.9 + Math.random() * 0.8;
      this.sizes[i] = (0.12 + Math.random() * 0.35) * (0.5 + strength * 0.5);
      this.positions[j] = x + Math.sin(theta) * 0.7;
      this.positions[j + 1] = y + 0.4;
      this.positions[j + 2] = z + Math.cos(theta) * 0.7;
      this.velocities[j] = Math.sin(theta) * speed;
      this.velocities[j + 1] = (4 + Math.random() * 12) * Math.sqrt(strength);
      this.velocities[j + 2] = Math.cos(theta) * speed;
      this.object.setColorAt(i, n % 4 ? this.white : this.blue);
    }
  }
  /**
   * An animal breaks the surface: water is thrown up around it, carried along its way, and foam
   * stays behind. Coming down throws up more than going out. The size is 1 for a dolphin.
   */
  splash(x: number, y: number, z: number, vx: number, vz: number, size = 1, down = false) {
    const speed = Math.max(1, Math.hypot(vx, vz)),
      fx = vx / speed,
      fz = vz / speed,
      force = Math.sqrt(size),
      water = Math.round((down ? 170 : 100) * force),
      foam = Math.round((down ? 22 : 12) * force);
    for (let n = 0; n < water + foam; n++) {
      const i = this.cursor++ % this.capacity,
        j = i * 3,
        theta = Math.random() * Math.PI * 2,
        along = Math.cos(theta),
        across = Math.sin(theta),
        // Most of it stays low. A few drops go twice as high.
        fan = Math.random() ** 1.6,
        flat = n >= water,
        mist = !flat && n % 3 === 0,
        from = (flat ? Math.random() * (down ? 1.5 : 1) : 0.35 + Math.random() * 0.3) * size,
        out = (flat ? 1.8 : down ? 1 + fan * 2.6 : 0.5 + fan * 1.5) * force,
        carry = flat ? 0.12 : (down ? 0.2 : 0.4) + Math.random() * 0.3;
      this.foam[i] = flat ? 2 : 0;
      this.life[i] =
        (flat
          ? (down ? 1.6 : 1.1) + Math.random() * 1.6
          : mist
            ? 0.3 + Math.random() * 0.3
            : 0.6 + Math.random() * 0.6) * force;
      this.sizes[i] =
        (flat
          ? 0.25 + Math.random() * 0.35
          : mist
            ? 0.55 + Math.random() * 0.6
            : 0.09 + Math.random() * 0.15) * force;
      // The hole a body leaves is longer than it is wide.
      this.positions[j] = x + fx * along * from * 1.7 + fz * across * from;
      this.positions[j + 1] = y;
      this.positions[j + 2] = z + fz * along * from * 1.7 - fx * across * from;
      this.velocities[j] = vx * carry + (fx * along + fz * across) * out;
      this.velocities[j + 1] = flat ? 0 : (1.6 + (down ? 6.4 : 4.6) * (1 - fan * 0.6)) * force;
      this.velocities[j + 2] = vz * carry + (fz * along - fx * across) * out;
      this.object.setColorAt(i, n % 5 ? this.white : this.blue);
    }
  }
  /** A whale breathing out: a tall plume of mist that hangs for a moment. */
  blow(x: number, y: number, z: number, vx: number, vz: number, size = 1) {
    const force = Math.sqrt(size);
    for (let n = 0; n < Math.round(46 * force); n++) {
      const i = this.cursor++ % this.capacity,
        j = i * 3,
        rise = Math.random(),
        theta = Math.random() * Math.PI * 2,
        out = (0.2 + rise * 0.9) * Math.random();
      this.foam[i] = 0;
      this.life[i] = (0.55 + rise * 0.65) * force;
      this.sizes[i] = (0.35 + rise * 0.75) * force;
      this.positions[j] = x;
      this.positions[j + 1] = y;
      this.positions[j + 2] = z;
      this.velocities[j] = vx * 0.6 + Math.sin(theta) * out;
      this.velocities[j + 1] = (3 + rise * 5.5) * force;
      this.velocities[j + 2] = vz * 0.6 + Math.cos(theta) * out;
      this.object.setColorAt(i, this.white);
    }
  }
  /** Water running off a body in the air. It keeps part of the body's speed and falls behind. */
  drip(x: number, y: number, z: number, vx: number, vz: number) {
    const i = this.cursor++ % this.capacity,
      j = i * 3;
    this.foam[i] = 0;
    this.life[i] = 0.35 + Math.random() * 0.3;
    this.sizes[i] = 0.05 + Math.random() * 0.07;
    this.positions[j] = x + (Math.random() - 0.5) * 0.4;
    this.positions[j + 1] = y;
    this.positions[j + 2] = z + (Math.random() - 0.5) * 0.4;
    this.velocities[j] = vx * 0.7 + (Math.random() - 0.5) * 1.2;
    this.velocities[j + 1] = Math.random() * 1.5;
    this.velocities[j + 2] = vz * 0.7 + (Math.random() - 0.5) * 1.2;
    this.object.setColorAt(i, this.white);
  }
  /** Heavy water thrown straight up by a blast, falling back over about two seconds. */
  column(x: number, y: number, z: number) {
    for (let n = 0; n < 110; n++) {
      const i = this.cursor++ % this.capacity,
        j = i * 3;
      const theta = Math.random() * Math.PI * 2,
        rise = Math.random();
      this.foam[i] = 0;
      this.life[i] = 0.8 + rise * 1.1;
      this.sizes[i] = 0.2 + Math.random() * 0.5;
      this.positions[j] = x + Math.sin(theta) * Math.random();
      this.positions[j + 1] = y;
      this.positions[j + 2] = z + Math.cos(theta) * Math.random();
      const out = (1 - rise) * 4.5;
      this.velocities[j] = Math.sin(theta) * out;
      this.velocities[j + 1] = 6 + rise * 13;
      this.velocities[j + 2] = Math.cos(theta) * out;
      this.object.setColorAt(i, this.white);
    }
  }
  /** A small surface trail for swimmers and torpedoes, without a hull's powered spray. */
  foamTrail(x: number, z: number, vx: number, vz: number, lasts = 0.18) {
    const speed = Math.max(1, Math.hypot(vx, vz));
    for (let n = 0; n < 2; n++) {
      const side = Math.random() * 2 - 1;
      const i = this.cursor++ % this.capacity,
        j = i * 3;
      this.foam[i] = lasts > 0.3 ? 2 : 1;
      this.life[i] = lasts * (1 + Math.random());
      this.sizes[i] = 0.2 + Math.random() * 0.14;
      this.positions[j] = x - (vx / speed) * 1.2 + (vz / speed) * side * 0.5;
      this.positions[j + 2] = z - (vz / speed) * 1.2 - (vx / speed) * side * 0.5;
      this.velocities[j] = vx * 0.06 + (vz / speed) * side * 0.7;
      this.velocities[j + 1] = 0;
      this.velocities[j + 2] = vz * 0.06 - (vx / speed) * side * 0.7;
      this.object.setColorAt(i, this.white);
    }
  }
  /** Air dragged under with the hull rises behind it and spreads over the surface. */
  private boil(r: Racer, wide: number) {
    const i = this.cursor++ % this.capacity,
      j = i * 3,
      fx = Math.sin(r.yaw),
      fz = Math.cos(r.yaw),
      aft = Math.random() * 3.4 - 0.6,
      beam = (Math.random() - 0.5) * (1.1 + aft * 0.5) * wide;
    this.foam[i] = 1;
    this.life[i] = 0.5 + Math.random() * 1.1;
    this.sizes[i] = 0.35 + Math.random() * 0.75;
    this.positions[j] = r.x - fx * aft + fz * beam;
    this.positions[j + 2] = r.z - fz * aft - fx * beam;
    this.velocities[j] = r.vx * 0.12 + fz * beam * 1.6;
    this.velocities[j + 1] = 0;
    this.velocities[j + 2] = r.vz * 0.12 - fx * beam * 1.6;
    this.object.setColorAt(i, Math.random() > 0.3 ? this.white : this.blue);
  }
  /** The sheet of water a leaping hull pulls up with it. */
  private breach(r: Racer, strength: number, count: number) {
    const fx = Math.sin(r.yaw),
      fz = Math.cos(r.yaw);
    for (let n = 0; n < count; n++) {
      const i = this.cursor++ % this.capacity,
        j = i * 3,
        side = n % 2 ? 1 : -1,
        fan = Math.random(),
        along = Math.random() * 3.6 - 1.7,
        out = side * (0.35 + fan * 0.5),
        spread = side * (0.6 + fan * 4.2) * strength,
        carry = 0.45 + Math.random() * 0.45;
      const mist = Math.random() < 0.3;
      this.foam[i] = 0;
      this.life[i] = mist ? 0.35 + Math.random() * 0.3 : 0.55 + Math.random() * 0.75;
      this.sizes[i] = mist ? 0.6 + Math.random() * 0.4 : 0.04 + Math.random() * 0.13;
      this.positions[j] = r.x + fx * along + fz * out;
      this.positions[j + 1] = r.y + 0.1;
      this.positions[j + 2] = r.z + fz * along - fx * out;
      this.velocities[j] = r.vx * carry + fz * spread;
      this.velocities[j + 1] = (1.5 + Math.random() * 6.5 * (1.1 - fan * 0.5)) * strength;
      this.velocities[j + 2] = r.vz * carry - fx * spread;
      this.object.setColorAt(i, Math.random() > 0.25 ? this.white : this.blue);
    }
  }
  /** Follows a craft through the surface both ways. Returns true while it is under. */
  private dive(r: Racer, dt: number, time: number, water: WaterProfile, detail: number): boolean {
    const riding = r.recovery.phase === 'riding';
    // Only a dive takes the hull this deep, so skip the water lookup for everyone else.
    const was = this.sunk.has(r.id),
      depth =
        riding && (was || r.air.diving || r.air.rising)
          ? waterHeight(r.x, r.z, time, water) - r.y
          : 0;
    const under = riding && depth > (was ? 0.35 : 0.75);
    if (under && !was) {
      this.sunk.add(r.id);
      this.splashes.set(r.id, { strength: 0.62, age: 0, emitted: 0 });
      this.onDive?.(r.id, 0);
    } else if (was && !under) {
      this.sunk.delete(r.id);
      if (riding && r.vy > 2.5) {
        const strength = Math.min(1.25, r.vy / 6);
        this.breach(r, strength, Math.round(330 * strength * detail));
        this.streaming.set(r.id, 0.75);
        this.onDive?.(r.id, r.vy);
      }
    }
    if (under) {
      let count = (this.emission.get(r.id) ?? 0) + dt * 260 * detail;
      for (; count >= 1; count--) this.boil(r, 1.4);
      this.emission.set(r.id, count);
    }
    // Water keeps running off the hull for a moment after it leaves the sea.
    const left = this.streaming.get(r.id) ?? 0;
    if (left > 0 && r.wet === 0) {
      for (let n = 0; n < dt * 260 * left * detail; n++) {
        const along = Math.random() * 3.2 - 1.6;
        this.drip(
          r.x + Math.sin(r.yaw) * along,
          r.y + Math.sin(r.pitch) * along,
          r.z + Math.cos(r.yaw) * along,
          r.vx,
          r.vz,
        );
      }
    }
    this.streaming.set(r.id, r.wet > 0 && left < 0.7 ? 0 : Math.max(0, left - dt));
    return under;
  }
  private emit(
    r: Racer,
    side: number,
    impact: number,
    isFoam: boolean,
    time: number,
    water: WaterProfile,
  ) {
    const i = this.cursor++ % this.capacity,
      j = i * 3,
      fx = Math.sin(r.yaw),
      fz = Math.cos(r.yaw),
      speed = Math.hypot(r.vx, r.vz),
      pace = Math.min(speed / 22, 1),
      strength = Math.max(pace, impact);
    this.foam[i] = isFoam ? 1 : 0;
    this.life[i] = isFoam
      ? 0.35 + strength * (0.95 + Math.random() * 0.8)
      : 0.2 + strength * (0.25 + Math.random() * 0.65);
    const fan = Math.random();
    // Faster droplets spread into a fine outer fan. Lower, wider clouds
    // fill the sheet between the hull and the tips of the spray.
    const mist = !isFoam && Math.random() < (impact ? 0.32 : 0.44);
    this.sizes[i] = isFoam
      ? 0.14 + strength * (0.18 + Math.random() * 0.32)
      : (mist ? 0.32 + Math.random() * 0.19 : 0.028 + Math.random() * 0.077) *
        (0.55 + strength * 0.55);
    if (mist) this.life[i] = Math.min(this.life[i], 0.27 + Math.random() * 0.16);
    // Displace water along both chines on entry. The inner curtain stays
    // with the bow longer than the fine, fast droplets at its outer edge.
    if (impact) {
      if (isFoam) this.sizes[i] *= 1 + impact;
      else if (mist) this.sizes[i] = 0.61 + impact * 0.23 * Math.random();
      else this.sizes[i] *= 1 + impact * 0.52;
    }
    const aft = impact
      ? Math.random() * 2.45 - 1.28
      : isFoam
        ? 1.65 + Math.random() * 0.45
        : 0.18 + Math.random() * 1.35;
    const beam = side * (0.53 + Math.random() * 0.18);
    this.positions[j] = r.x - fx * aft + fz * beam;
    this.positions[j + 2] = r.z - fz * aft - fx * beam;
    // Lift spray from the moving water on each side, even when the
    // center of the ski is below the crest or banked out of the water.
    this.positions[j + 1] = waterHeight(this.positions[j], this.positions[j + 2], time, water);
    const carve = Math.max(0, -side * r.steer);
    const lateral =
      side * (0.28 + pace * (1.6 + fan * 3.25 + carve * 4.1) + impact * (2 + 5 * fan));
    const carry = 0.1 + Math.random() * 0.28 + (isFoam ? 0 : impact * (0.56 - 0.2 * fan));
    this.velocities[j] = r.vx * carry + fz * lateral - fx * 1.6 * pace;
    this.velocities[j + 1] = isFoam
      ? 0
      : 0.25 +
        pace * (1.25 + fan * 1.8 + carve * 1.85 + Math.random() * 1.45) * (mist ? 0.6 : 1) +
        impact * (mist ? 3.8 + fan * 2.4 : 3.5 + Math.random() * 6);
    this.velocities[j + 2] = r.vz * carry - fx * lateral - fz * 1.6 * pace;
    // A charged drift colors the sheet on the outside of the slide.
    const charge = driftStep(r.drift);
    if (charge && side * r.drift < 0 && !isFoam && Math.random() < 0.45 + charge * 0.15)
      this.object.setColorAt(i, this.charged[charge - 1]);
    else this.object.setColorAt(i, Math.random() > 0.23 ? this.white : this.blue);
  }
  update(
    dt: number,
    racers: Racer[],
    track: Track,
    time: number,
    water: WaterProfile = track,
    localId = 0,
  ) {
    for (const r of racers) {
      const speed = Math.hypot(r.vx, r.vz);
      const local = r.id === localId;
      const landing = landingStrength(r, this.lastWet.get(r.id) ?? 1, this.lastVy.get(r.id) ?? 0);
      if (landing && !this.splashes.has(r.id)) {
        this.splashes.set(r.id, { strength: landing, age: 0, emitted: 0 });
        this.onLanding?.(r.id, landing);
      }
      const under = this.dive(r, dt, time, water, local ? 1 : 0.5);
      const splash = this.splashes.get(r.id);
      if (splash) {
        splash.age += dt;
        const t = Math.min(1, splash.age / (0.14 + 0.22 * splash.strength));
        if (r.wet && !r.onRamp && r.recovery.phase === 'riding') {
          // A sharp initial slap, then a decreasing flow as the hull sinks.
          // Use cumulative counts so a low frame rate doesn't thin out the spray.
          const total = (36 + 430 * splash.strength) * (local ? 1 : 0.52);
          const count = total * (1 - 0.78 * (1 - t) ** 2);
          while (splash.emitted < count) {
            const n = splash.emitted++;
            const force = splash.strength * (1 - (0.75 * n) / total);
            this.emit(r, n % 2 ? 1 : -1, force, n % 5 === 0, time, water);
          }
        } else {
          // Keep the cooldown through a brief skip, without resuming the fan.
          splash.emitted = Infinity;
        }
        if (t >= 1) this.splashes.delete(r.id);
      }
      if (r.wet > 0 && !r.onRamp && !under && r.recovery.phase === 'riding' && speed > 0.5) {
        let count =
          (this.emission.get(r.id) ?? 0) +
          dt *
            640 *
            (1 + Math.abs(r.steer) * 0.7 + (r.drift ? 0.6 : 0)) *
            Math.pow(Math.min(speed / 22, 1), 1.6) *
            r.wet *
            (local ? 1 : 0.44);
        while (count >= 1) {
          this.emit(
            r,
            Math.random() < 0.5 + r.steer * 0.3 ? -1 : 1,
            0,
            Math.random() < 0.18,
            time,
            water,
          );
          count--;
        }
        this.emission.set(r.id, count);
      }
      this.lastWet.set(r.id, r.wet);
      this.lastVy.set(r.id, r.vy);
    }
    this.activeCount = 0;
    for (let i = 0; i < this.capacity; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      const j = i * 3;
      if (this.life[i] <= 0) {
        this.dummy.scale.setScalar(0);
        this.dummy.updateMatrix();
        this.object.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      this.activeCount++;
      if (this.foam[i]) {
        this.positions[j] += this.velocities[j] * dt * 0.3;
        this.positions[j + 2] += this.velocities[j + 2] * dt * 0.3;
        this.positions[j + 1] =
          waterHeight(this.positions[j], this.positions[j + 2], time, water) + 0.06;
      } else {
        this.velocities[j + 1] -= 9.81 * dt;
        for (let k = 0; k < 3; k++) this.positions[j + k] += this.velocities[j + k] * dt;
        const surface = waterHeight(this.positions[j], this.positions[j + 2], time, water);
        if (this.positions[j + 1] < surface && this.velocities[j + 1] < 0) {
          this.foam[i] = 1;
          this.positions[j + 1] = surface + 0.06;
          this.sizes[i] *= 1.35;
          this.life[i] = Math.min(this.life[i], 0.45);
        }
      }
      const fade = Math.min(1, this.life[i] * 4),
        size = this.sizes[i] * (this.foam[i] ? fade : 1);
      this.dummy.position.fromArray(this.positions, j);
      if (this.foam[i]) {
        this.dummy.rotation.set(0, i, 0);
        this.dummy.scale.set(size, 0.035, size * 1.5);
      } else {
        // Align the long axis with the ballistic arc. Fast drops streak
        // outwards on a carve and turn down as they fall back to the sea.
        const vx = this.velocities[j],
          vy = this.velocities[j + 1],
          vz = this.velocities[j + 2];
        const horizontal = Math.hypot(vx, vz);
        const stretch = Math.min(3.8, 1 + Math.hypot(horizontal, vy) * 0.23);
        this.dummy.rotation.set(-Math.atan2(vy, horizontal), Math.atan2(vx, vz), i, 'YXZ');
        this.dummy.scale.set(size, size, size * stretch);
      }
      this.dummy.updateMatrix();
      this.object.setMatrixAt(i, this.dummy.matrix);
    }
    this.object.instanceMatrix.needsUpdate = true;
    if (this.object.instanceColor) this.object.instanceColor.needsUpdate = true;
    this.object.geometry.attributes.aFoam.needsUpdate = true;
    this.object.geometry.attributes.aLife.needsUpdate = true;
  }
}
