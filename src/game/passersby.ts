import * as T from 'three';
import { createDolphinModel } from './dolphin-model';
import { poseDolphin } from './dolphin-pose';
import { animateJet, createJet } from './jets';
import { angle, clamp, createRacer, restingHeight, stepRacer, type Racer } from './physics';
import { openWater } from './open-water';
import type { Point, Track } from './tracks';
import { waterHeight, type WaterProfile } from './water';

/** Racer ids that no real rider uses, so wakes and spray are kept apart. */
const FIRST_ID = 40;
const GAP: [number, number] = [11, 21];
/** Half the way they cover, from out of view to out of view. */
const REACH = 78;
/** Half the way the pod covers, and the meters between one dolphin and the next. */
const SPAN = REACH * 0.42,
  LANES = 3.4;
const DOLPHIN = { speed: 8.5, lift: 5.4, rest: 1.5 };

interface Dolphin {
  mesh: T.Object3D;
  lane: number;
  lag: number;
  above: boolean;
}
/**
 * Life around a waiting rider: a pod of dolphins one time, two riders out for a run the next. They
 * cross the view beyond the craft and are gone again.
 */
export class Passersby {
  readonly group = new T.Group();
  /** Out on the water right now, for their wake and spray. */
  racers: Racer[] = [];
  onSplash?: (x: number, y: number, z: number, vx: number, vz: number, down: boolean) => void;
  private jets: T.Group[] = [];
  private pod: Dolphin[] = [];
  private act?: {
    kind: 'riders' | 'dolphins';
    age: number;
    way: 1 | -1;
    from: Point;
    view: number;
  };
  private next = 5;
  private previous?: 'riders' | 'dolphins';
  constructor(private random: () => number = Math.random) {
    this.group.name = 'passersby';
  }
  get passing() {
    return this.act?.kind;
  }
  /** Where the nearest of them is, while there is something to look at. */
  get attention() {
    const { act } = this;
    if (!act) return;
    if (act.kind === 'riders') {
      const [lead] = this.racers;
      return lead && { x: lead.x, y: lead.y + 1, z: lead.z };
    }
    const { position } = this.pod[0].mesh;
    return act.age > 0.8 ? { x: position.x, y: position.y, z: position.z } : undefined;
  }
  /** Send them off now. Dolphins stay away from a view where something stands in their way. */
  send(
    kind: 'riders' | 'dolphins',
    stage: Point,
    view: number,
    track: Track,
    time: number,
    farther = 0,
  ) {
    const way = this.random() < 0.5 ? 1 : -1;
    this.act = { kind, age: 0, way, from: { x: stage.x, z: stage.z }, view };
    this.previous = kind;
    if (kind === 'dolphins') {
      const near = this.freeLane(15 + farther + this.random() * 7, track);
      if (near === undefined) {
        this.act = undefined;
        return;
      }
      if (!this.pod.length) {
        const model = createDolphinModel();
        this.pod = [0, 1, 2].map((i) => {
          const mesh = model.clone();
          mesh.scale.setScalar(1.35 + i * 0.08);
          mesh.rotation.order = 'YXZ';
          mesh.visible = false;
          this.group.add(mesh);
          return { mesh, lane: 0, lag: 0, above: false };
        });
      }
      this.pod.forEach((d, i) => {
        d.lane = near + i * LANES;
        d.lag = i * (0.5 + this.random() * 0.5);
        d.above = false;
      });
      return;
    }
    if (!this.jets.length)
      this.jets = ['#ff5b82', '#ffbc57'].map((color, i) => {
        const jet = createJet(color, i + 2);
        this.group.add(jet);
        return jet;
      });
    const lane = 25 + this.random() * 9;
    this.racers = this.jets.map((jet, i) => {
      jet.visible = true;
      const { x, z } = this.at(-REACH - i * 9, lane + i * 7),
        racer = createRacer(track, i + 1, 0),
        yaw = view + (way * Math.PI) / 2;
      return Object.assign(racer, {
        id: FIRST_ID + i,
        x,
        z,
        y: waterHeight(x, z, time, track) + restingHeight,
        yaw,
        vx: Math.sin(yaw) * 24,
        vz: Math.cos(yaw) * 24,
      });
    });
  }
  /** How far out the pod can cross with open water all the way, starting from where it would like to. */
  private freeLane(wanted: number, track: Track) {
    const clear = openWater(track);
    return [0, 4, -4, 8, 12, 16]
      .map((aside) => Math.max(15, wanted + aside))
      .find((near) => {
        for (let along = -SPAN - 6; along <= SPAN + 6; along += 2)
          for (let i = 0; i < 3; i++) {
            const { x, z } = this.at(along, near + i * LANES);
            if (!clear(x, z, 1.5)) return false;
          }
        return true;
      });
  }
  /** A point along their way, and so far beyond the rider. */
  private at(along: number, beyond: number): Point {
    const { from, view, way } = this.act!;
    return {
      x: from.x + Math.sin(view) * beyond + Math.cos(view) * along * way,
      z: from.z + Math.cos(view) * beyond - Math.sin(view) * along * way,
    };
  }
  clear() {
    this.act = undefined;
    this.racers = [];
    for (const { mesh } of this.pod) mesh.visible = false;
    for (const jet of this.jets) jet.visible = false;
  }
  update(
    dt: number,
    time: number,
    stage: Point,
    view: number,
    track: Track,
    water: WaterProfile,
    kinds: ('riders' | 'dolphins')[] = ['riders', 'dolphins'],
    farther = 0,
  ) {
    if (!this.act) {
      this.next -= dt;
      if (this.next > 0 || !kinds.length) return;
      const [low, high] = GAP;
      this.next = low + this.random() * (high - low);
      this.send(
        kinds.find((kind) => kind !== this.previous) ?? kinds[0],
        stage,
        view,
        track,
        time,
        farther,
      );
    }
    const act = this.act!;
    act.age += dt;
    if (act.kind === 'riders') this.ride(dt, time, track);
    else this.swim(act.age, time, water);
  }
  private ride(dt: number, time: number, track: Track) {
    const { from, view, way } = this.act!;
    let gone = true;
    this.racers.forEach((r, i) => {
      const along = ((r.x - from.x) * Math.cos(view) - (r.z - from.z) * Math.sin(view)) * way,
        // They weave a little and drift apart, instead of running on rails.
        goal = this.at(along + 22, 28 + i * 8 + Math.sin(along * 0.055 + i * 2) * 5),
        turn = angle(Math.atan2(goal.x - r.x, goal.z - r.z) - r.yaw),
        steps = Math.max(1, Math.ceil(dt * 120));
      for (let n = 0; n < steps; n++)
        stepRacer(
          r,
          { throttle: 1, brake: 0, lean: 0, steer: clamp(turn * 1.6, -0.8, 0.8) },
          track,
          time - dt + ((n + 1) * dt) / steps,
          dt / steps,
        );
      const jet = this.jets[i];
      jet.position.set(r.x, r.y, r.z);
      jet.rotation.set(0, r.yaw + r.air.yaw, 0);
      jet.rotateX(-r.pitch - r.air.pitch);
      jet.rotateZ(r.roll);
      animateJet(jet, r, dt, 1);
      if (along < REACH) gone = false;
    });
    if (gone || this.act!.age > 20) this.clear();
  }
  private swim(age: number, time: number, water: WaterProfile) {
    const { view, way } = this.act!,
      { speed, lift, rest } = DOLPHIN,
      yaw = view + (way * Math.PI) / 2,
      flight = (2 * lift) / 9.81,
      beat = flight + rest;
    let gone = true;
    for (const d of this.pod) {
      const along = (age - d.lag) * speed - SPAN,
        { x, z } = this.at(along, d.lane + Math.sin(along * 0.08 + d.lane) * 1.2),
        sea = waterHeight(x, z, time, water),
        phase = (((age - d.lag) % beat) + beat) % beat,
        jumping = phase < flight && Math.abs(along) < SPAN,
        // Under the surface between jumps, and deeper at both ends of the way.
        dip = Math.sin(clamp((phase - flight) / rest, 0, 1) * Math.PI) * 1.1,
        height = jumping ? lift * phase - 4.905 * phase * phase : -dip,
        rate = jumping
          ? lift - 9.81 * phase
          : -Math.cos(clamp((phase - flight) / rest, 0, 1) * Math.PI) * lift;
      d.mesh.visible = Math.abs(along) < SPAN + 6;
      if (along < SPAN + 6) gone = false;
      if (!d.mesh.visible) {
        d.above = false;
        continue;
      }
      d.mesh.position.set(x, sea - 0.45 + height, z);
      d.mesh.rotation.set(-Math.atan2(rate, speed), yaw, 0);
      poseDolphin(d.mesh as T.Group, jumping ? phase : flight + 1, flight, age * 5 + d.lane);
      const above = height > 0.5;
      if (above !== d.above)
        this.onSplash?.(x, sea, z, Math.sin(yaw) * speed, Math.cos(yaw) * speed, !above);
      d.above = above;
    }
    if (gone) this.clear();
  }
  dispose() {
    this.group.removeFromParent();
    this.group.traverse((o) => {
      if (!(o instanceof T.Mesh || o instanceof T.LineSegments || o instanceof T.Line)) return;
      o.geometry.dispose();
      for (const m of [o.material].flat()) (m as T.Material).dispose();
    });
  }
}
