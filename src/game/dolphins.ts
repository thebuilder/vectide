import * as T from 'three';
import { poseDolphin } from './dolphin-pose';
import { createDolphinModel } from './dolphin-model';
import { waterHeight, type WaterProfile } from './water';
import { VoxelSpray } from './spray';
import type { Whitewater } from './whitewater';
import { BERTH, FORESIGHT, steerDolphin } from './dolphin-ai';
import { openWater } from './open-water';
import { courseStyle } from './course-style';
import { nearestPoint, type Point, type Track } from './tracks';
import type { Racer } from './physics';

const speedOf = (a: { vx: number; vz: number }) => Math.hypot(a.vx, a.vz);
/** How the pod swims along this time: places beside the rider, and when and how high each one jumps. */
function rehearse(random: () => number) {
  const both = random() < 0.5,
    first = random() < 0.5 ? 1 : -1,
    // Sometimes all three go up together, otherwise one after another.
    together = random() < 0.3,
    interval = 1.7 + 0.7 * random(),
    leads = [16, 21, 26].sort(() => random() - 0.5);
  return leads.map((lead, i) => ({
    lead,
    side: (8 + random() * 1.5 + (both ? 0 : i * 1.6)) * (both && i % 2 ? -first : first),
    delay: together ? 0.3 + i * 0.12 : 0.15 + i * 0.6 + 0.35 * random(),
    interval: together ? interval : interval + 0.5 * random(),
    lift: 4.6 + 1.3 * random(),
    spins: random() < 0.45,
    // Some dive under your bow and come up on the other side.
    crosses: random() < 0.4,
    stay: 8 + 3 * random(),
  }));
}
/** They come back this many seconds after they left, for a rider who does not count laps. */
const RETURN = 45;
/** Jumps in front of the rider that make a meeting. After fewer, they try again further on. */
const SHOWN = 3;
/**
 * A pod that meets the rider once a lap. The meeting place moves: each lap uses another stretch
 * with room for them, in a new order every race.
 */
export function createDolphins(
  track: Track,
  whitewater?: Whitewater,
  random: () => number = Math.random,
) {
  const group = new T.Group();
  group.name = 'dolphin-pod';
  const spray = new VoxelSpray(1100);
  spray.object.name = 'dolphin-water';
  const model = createDolphinModel();
  const animals = rehearse(random).map((swimmer, i) => {
    const mesh = model.clone();
    mesh.scale.setScalar(1.3 + i * 0.07);
    // Heading first, then pitch along the body, then roll about the spine.
    mesh.rotation.order = 'YXZ';
    mesh.visible = false;
    group.add(mesh);
    return {
      ...swimmer,
      mesh,
      x: 0,
      z: 0,
      vx: 0,
      vz: 0,
      yaw: 0,
      turnRate: 0,
      room: FORESIGHT,
      mode: 'approach' as 'approach' | 'escort',
      depth: 3,
      stroke: i * 2.1,
      jumpAt: -Infinity,
      jumpY: 0,
      nextJump: 0,
      targetId: null as number | null,
      interestUntil: 0,
      departAt: Infinity,
      wasAirborne: false,
      foam: 0,
      drops: 0,
      pitch: 0,
      roll: 0,
      jumps: 0,
      twist: 0,
    };
  });
  let started = -Infinity,
    lastLap = -1,
    previousTime = 0,
    shown = 0;
  const { wildlife } = courseStyle(track.id);
  let stretches: number[] = [],
    stretch = -1,
    location: Point | undefined;
  const choosePlace = () => {
    if (!stretches.length) {
      stretches = wildlife.map((_, i) => i).sort(() => random() - 0.5);
      if (stretches.length > 1 && stretches[0] === stretch) stretches.reverse();
    }
    stretch = stretches.shift()!;
    const [from, to] = wildlife[stretch];
    location = track.points[Math.floor((from + (to - from) * random()) * track.points.length)];
  };
  /** The next stretch on the way, for a rider who missed them. */
  const chooseNext = (player: Racer) => {
    const lap = nearestPoint(track, player) / track.points.length,
      ahead = ([from]: [number, number]) => (from - lap + 1) % 1;
    stretch = wildlife.reduce((best, w, i) => (ahead(w) < ahead(wildlife[best]) ? i : best), 0);
    const [from, to] = wildlife[stretch];
    location = track.points[Math.floor((from + (to - from) * 0.3) * track.points.length)];
  };
  const clear = openWater(track);
  return {
    group,
    waterEffects: spray.object,
    /** Where they wait for the rider in this lap. Empty once they have met. */
    get place() {
      return location;
    },
    onSound: undefined as ((sound: 'dolphin' | 'splash', x: number, z: number) => void) | undefined,
    update(
      t: number,
      player: Racer,
      racers: readonly Racer[] = [player],
      water: WaterProfile = track,
    ) {
      if (t < previousTime) {
        lastLap = -1;
        location = undefined;
        started = -Infinity;
        spray.clear();
      }
      const dt = Math.min(Math.max(t - previousTime, 0), 0.1);
      previousTime = t;
      const speed = Math.hypot(player.vx, player.vz);
      const fx = speed > 1 ? player.vx / speed : Math.sin(player.yaw);
      const fz = speed > 1 ? player.vz / speed : Math.cos(player.yaw);
      const lap = Math.max(1, player.lap);
      if (lap !== lastLap) {
        lastLap = lap;
        choosePlace();
      }
      if (!location && lap === lastLap && animals.every((a) => !a.mesh.visible)) {
        if (shown < SHOWN) chooseNext(player);
        else if (t - started > RETURN) choosePlace();
      }
      if (
        location &&
        speed > 6 &&
        animals.every((a) => !a.mesh.visible) &&
        Math.hypot(player.x - location.x, player.z - location.z) < 60
      ) {
        started = t;
        shown = 0;
        location = undefined;
        const act = rehearse(random),
          pace = Math.max(16, speed * 0.95);
        animals.forEach((a, i) => {
          Object.assign(a, act[i]);
          // Begin underwater in open ocean; the visible encounter starts only after the approach.
          const offshore = 32 + i * 7;
          const ahead = a.lead + 8;
          for (const side of [Math.sign(a.side), -Math.sign(a.side)]) {
            a.x = player.x + fx * ahead + fz * offshore * side;
            a.z = player.z + fz * ahead - fx * offshore * side;
            if (clear(a.x, a.z, BERTH)) {
              a.side = Math.abs(a.side) * side;
              break;
            }
          }
          a.yaw = Math.atan2(player.x + player.vx * 2.5 - a.x, player.z + player.vz * 2.5 - a.z);
          a.vx = Math.sin(a.yaw) * pace;
          a.vz = Math.cos(a.yaw) * pace;
          a.turnRate = 0;
          a.room = FORESIGHT;
          a.mode = 'approach';
          a.depth = 3;
          a.jumpAt = -Infinity;
          a.nextJump = t + a.delay;
          a.targetId = null;
          a.interestUntil = Infinity;
          a.departAt = Infinity;
          a.wasAirborne = false;
          a.foam = 0;
          a.drops = 0;
          a.pitch = 0;
          a.roll = 0;
          a.jumps = 0;
          a.twist = 0;
        });
      }
      const age = t - started;
      for (const [i, a] of animals.entries()) {
        const departure = Math.max(0, t - a.departAt);
        a.mesh.visible = age >= 0 && age < 18 && departure < 2.5;
        whitewater?.swimmers[i].setW(0);
        if (!a.mesh.visible) continue;
        let flight = t - a.jumpAt;
        const duration = (2 * a.lift) / 9.81;
        const approaching = a.mode === 'approach';
        const target = steerDolphin(a, animals, racers, clear, t, flight >= duration ? dt : 0, [
          player,
        ]);
        if (approaching && a.mode === 'escort') {
          a.nextJump = t + a.delay;
          this.onSound?.('dolphin', a.x, a.z);
        }
        const distance = target ? Math.hypot(target.x - a.x, target.z - a.z) : 100;
        // Rivals are used to them, so only a craft right on top makes them dive.
        const boatClearance = Math.min(
          ...racers.map((r) => Math.hypot(r.x - a.x, r.z - a.z) + (r === player ? 0 : 4)),
        );
        const previousDepth = a.depth;
        // Anything it cannot get around in time, it goes under.
        const cornered = (a.room ?? FORESIGHT) < 0.9;
        const swimDepth = cornered
          ? 2.6
          : boatClearance < 10
            ? 1.8
            : 0.38 + Math.max(0, Math.min(1.6, (distance - 30) * 0.06));
        a.depth +=
          (swimDepth - a.depth) * (1 - Math.exp(-dt * (cornered || boatClearance < 10 ? 5 : 1.6)));
        a.stroke += dt * (4.5 + speedOf(a) * 0.14);
        const targetSpeed = target ? Math.hypot(target.vx, target.vz) : 0;
        const tx = target ? target.vx / targetSpeed : fx;
        const tz = target ? target.vz / targetSpeed : fz;
        if (flight >= duration) {
          if (
            t >= a.nextJump &&
            target &&
            a.mode === 'escort' &&
            a.depth < 0.55 &&
            speedOf(a) > 7 &&
            // Wait through tight turns; a breach holds its takeoff heading.
            (a.vx * tx + a.vz * tz) / speedOf(a) > 0.94 &&
            Math.abs((a.x - target.x) * tz - (a.z - target.z) * tx - a.side) < 7 &&
            // Clear all the way through the air, and for a moment after it lands.
            [0, 0.2, 0.4, 0.6, 0.8, 1, 1.25, 1.5].every(
              (fraction) =>
                clear(a.x + a.vx * duration * fraction, a.z + a.vz * duration * fraction, 1.5) &&
                racers.every(
                  (r) =>
                    Math.hypot(
                      a.x + a.vx * duration * fraction - r.x - r.vx * duration * fraction,
                      a.z + a.vz * duration * fraction - r.z - r.vz * duration * fraction,
                    ) > 6,
                ),
            )
          ) {
            a.jumpAt = t;
            a.jumpY = waterHeight(a.x, a.z, t, water) - a.depth;
            a.nextJump = t + a.interval + Math.sin(t * 1.7 + a.lead) * 0.35;
            flight = 0;
            // A full twist every other time, turning away from the rider.
            a.twist = a.spins && a.jumps % 2 === 1 ? Math.sign(a.side) : 0;
            a.jumps++;
            const ahead = (a.x - player.x) * fx + (a.z - player.z) * fz;
            if (ahead > 0 && ahead < 45 && ahead > distance * 0.75) shown++;
            // Only one that swims well ahead has the room for it.
            if (a.crosses && a.lead > 18 && a.jumps === 1) a.side = -a.side;
          }
        }
        const nextX = a.x + a.vx * dt,
          nextZ = a.z + a.vz * dt;
        if (clear(nextX, nextZ)) {
          a.x = nextX;
          a.z = nextZ;
        }
        const sea = waterHeight(a.x, a.z, t, water);
        const airborne = flight < duration;
        let y = sea - a.depth - Math.min(departure * 2.5, 5);
        let vertical = (previousDepth - a.depth) / Math.max(dt, 0.001) - (departure > 0 ? 2.5 : 0);
        if (airborne) {
          y = a.jumpY + a.lift * flight - 4.905 * flight * flight;
          vertical = a.lift - 9.81 * flight;
          // A moving crest can catch a diving dolphin before its nominal flight ends.
          if (vertical < 0 && y < sea - a.depth) {
            a.jumpAt = -Infinity;
            y = sea - a.depth;
          }
        }
        a.mesh.visible &&= clear(a.x, a.z);
        const aboveWater = y > sea - 0.15;
        if (a.mesh.visible && aboveWater !== a.wasAirborne) {
          spray.splash(a.x, sea, a.z, a.vx, a.vz, 1, !aboveWater);
          whitewater?.add(a.x, a.z, aboveWater ? 0.6 : 1);
          if (!aboveWater) this.onSound?.('splash', a.x, a.z);
        }
        a.wasAirborne = aboveWater;
        // The fin cuts the surface until the back is well under.
        const cut = airborne ? 0 : T.MathUtils.clamp((0.95 - a.depth) / 0.5, 0, 1);
        if (a.mesh.visible && departure === 0)
          whitewater?.swimmers[i].set(a.x, a.z, a.yaw, cut * Math.min(1, speedOf(a) / 9));
        if (a.mesh.visible && !aboveWater && departure === 0) {
          a.foam += dt * Math.min(22, speedOf(a)) * Math.max(0, 1 - a.depth / 0.7);
          while (a.foam >= 1) {
            spray.foamTrail(a.x, a.z, a.vx, a.vz, 0.55);
            a.foam--;
          }
        }
        a.mesh.position.set(a.x, y, a.z);
        if (a.mesh.visible && aboveWater) {
          a.drops += dt * 34 * Math.max(0, 1 - flight / duration);
          for (; a.drops >= 1; a.drops--) spray.drip(a.x, y - 0.3, a.z, a.vx, a.vz);
        }
        const pitch = -Math.atan2(vertical, Math.max(8, speedOf(a)));
        // In the air the body follows its path closely. In the water it levels out more slowly.
        a.pitch += (pitch - a.pitch) * (1 - Math.exp(-dt * (airborne ? 16 : 6)));
        const bank = T.MathUtils.clamp(-a.turnRate * 0.55, -0.6, 0.6);
        a.roll += (bank - a.roll) * (1 - Math.exp(-dt * 4));
        const turn = airborne ? T.MathUtils.smootherstep(flight / duration, 0.12, 0.88) : 0;
        a.mesh.rotation.set(a.pitch, a.yaw, a.roll + turn * a.twist * Math.PI * 2);
        poseDolphin(a.mesh, Number.isFinite(flight) ? flight : duration + 1, duration, a.stroke);
      }
      spray.update(dt, [], track, t, water);
    },
  };
}
