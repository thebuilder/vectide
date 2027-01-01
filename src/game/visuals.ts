import { courseStyle } from './course-style';
import * as T from 'three';
import type { MusicSpectrum, Spectrum } from './spectrum';
import { MusicWater } from './music-water';
import { batchStatic, batchSteps } from './batch';
import { CELL, waterHeight, type WaterProfile } from './water';
import {
  createFarWaterMaterial,
  createWaterMaterial,
  updateFlightShadows,
  updateFloatFoam,
  updateHullContacts,
  updateWaterPulses,
} from './water-material';
import type { Point, Ramp, Track } from './tracks';
import { type Racer } from './physics';

import { box, dark, glowing, outlined } from './geometry';
import { finish, type Steps } from './steps';
import { terrainSteps } from './terrain-visuals';
import { createDolphins } from './dolphins';
import { createOrcas } from './orcas';
import { Whitewater } from './whitewater';
import { createCargoBoat } from './cargo-boat';
import { createLightDragon } from './light-dragon';
import { createLightning } from './lightning';
import { SPOUT_START } from './spout';
import { createWaterspout, SpoutTrail } from './waterspout';
import { bareRamp } from './bare-ramp';
import { createRampDeck } from './ramp-deck';
import { createSky } from './sky';
import { createMusicVisuals } from './music-visuals';
import { addLandmarks } from './landmarks';
import { createCheckpointPost } from './checkpoint-model';
import { addCourseGuidance } from './course-guidance';
import { createDam } from './dam';
import { createEstuary } from './estuary';
import { createGlacier } from './ice';
import { iceBlockSteps } from './ice-blocks';
import { updateAurora } from './aurora';
import { GateFloats, type Float } from './floats';
export interface World {
  group: T.Group;
  water: T.Mesh;
  waterMaterial: T.ShaderMaterial;
  gates: T.Group[];
  ramps: T.Group;
  turbines: T.Group[];
  /** Foam that splashes leave on the sea. */
  whitewater: Whitewater;
  dolphins?: ReturnType<typeof createDolphins>;
  lightning?: ReturnType<typeof createLightning>;
  glacier?: ReturnType<typeof createGlacier>;
  orcas?: ReturnType<typeof createOrcas>;
  /** How strongly a lightning strike lights the scene right now, from 0 to 1. */
  flash: () => number;
  /** The floats of every gate on show. */
  floats: () => Float[];
  update: (
    t: number,
    player: Racer,
    bands?: Spectrum,
    surface?: WaterProfile,
    reducedMotion?: boolean,
    music?: MusicSpectrum,
    racers?: readonly Racer[],
    spoutAt?: Point,
    /** Where the detailed sea is needed, when the camera is away from the player. */
    eye?: Point,
  ) => void;
  dispose: () => void;
}
/** Every course uses the same sea grid, so it is built and uploaded once. */
const seaGrid = new T.PlaneGeometry(1536, 1536, 1536 / CELL, 1536 / CELL).rotateX(-Math.PI / 2);

export const createWorld = (track: Track) => finish(worldSteps(track));
export function* worldSteps(track: Track): Steps<World> {
  const group = new T.Group(),
    ramps = new T.Group(),
    gates: T.Group[] = [],
    turbines: T.Group[] = [];
  ramps.name = 'ramps';
  group.add(ramps);
  const sky = createSky(track);
  group.add(sky);
  const musicWater = new MusicWater();
  const whitewater = new Whitewater();
  const waterMaterial = createWaterMaterial(track, musicWater, whitewater);
  const water = new T.Mesh(seaGrid, waterMaterial);
  water.frustumCulled = false;
  water.renderOrder = -1;
  group.add(water);
  const farWater = new T.Mesh(
    new T.PlaneGeometry(7000, 7000).rotateX(-Math.PI / 2),
    createFarWaterMaterial(track),
  );
  farWater.position.y = -4;
  group.add(farWater);
  const floats: GateFloats[] = [];
  const checkpointPosts: ReturnType<typeof createCheckpointPost>[][] = [];
  yield;
  // The course is marked along both banks, leaving the middle open for racing lines.
  for (const [i, g] of (track.practiceRadius ? [] : track.gates).entries()) {
    const gate = new T.Group();
    gate.position.set(g.x, 0, g.z);
    const posts = [-1, 1].map((side) => {
      const post = createCheckpointPost(side < 0 ? 0xff5b82 : 0x86fadd);
      post.group.position.set(((-g.tz * g.width) / 2) * side, 0, ((g.tx * g.width) / 2) * side);
      post.group.rotation.y = Math.atan2(-g.tx * side, -g.tz * side);
      gate.add(post.group);
      return post;
    });
    checkpointPosts.push(posts);
    const arch = i === 0 ? new T.Group() : undefined;
    if (arch) {
      const bar = box(
        arch,
        g.width + 2,
        0.3,
        0.3,
        0,
        11,
        0,
        track.accent,
        glowing(track.accent, 0.2),
      );
      bar.rotation.y = Math.atan2(-g.tx, -g.tz);
      for (const side of [-1, 1])
        box(
          arch,
          0.3,
          11,
          0.3,
          ((-g.tz * g.width) / 2) * side,
          5.5,
          ((g.tx * g.width) / 2) * side,
          track.accent,
          glowing(track.accent, 0.15),
        );
      const banner = new T.Group();
      banner.position.y = 10;
      banner.rotation.y = Math.atan2(g.tx, g.tz);
      for (let x = 0; x < 16; x++)
        for (let y = 0; y < 2; y++) {
          const tile = new T.Mesh(
            new T.BoxGeometry(g.width / 16, 0.7, 0.18),
            new T.MeshStandardMaterial({
              color: (x + y) % 2 === 0 ? 0xeafff7 : 0x07171e,
              emissive: (x + y) % 2 === 0 ? 0x86fadd : 0x000000,
              emissiveIntensity: 0.12,
            }),
          );
          tile.position.set(((x - 7.5) * g.width) / 16, y * 0.7, 0);
          banner.add(tile);
        }
      arch.add(banner);
      batchStatic(arch, []);
      arch.name = 'arch';
      gate.add(arch);
    }
    floats.push(
      new GateFloats(
        g,
        gate,
        posts.map((post) => post.group),
        arch,
      ),
    );
    const marker = new T.Group();
    marker.name = 'next';
    const chevron = new T.Shape();
    chevron.moveTo(-1.8, 1);
    chevron.lineTo(-1.8, 0.2);
    chevron.lineTo(0, -1);
    chevron.lineTo(1.8, 0.2);
    chevron.lineTo(1.8, 1);
    chevron.lineTo(0, -0.15);
    chevron.closePath();
    const geometry = new T.ShapeGeometry(chevron);
    for (let j = 0; j < 2; j++) {
      const backing = new T.Mesh(
        geometry,
        new T.MeshBasicMaterial({ color: 0x07171e, side: T.DoubleSide }),
      );
      backing.position.set(0, 11 + j * 2.4, -0.04);
      backing.scale.setScalar(1.65);
      const arrow = new T.Mesh(
        geometry,
        new T.MeshBasicMaterial({ color: 0xffc65a, side: T.DoubleSide, toneMapped: false }),
      );
      arrow.position.y = 11 + j * 2.4;
      arrow.scale.setScalar(1.4);
      marker.add(backing, arrow);
    }
    gate.add(marker);
    gates.push(gate);
    group.add(gate);
    yield;
  }
  const leadsUnder = (r: Ramp) =>
    track.sluices?.some(
      (s) => Math.hypot(r.x - s.x, r.z - s.z) < 70 && r.tx * s.tx + r.tz * s.tz > 0.9,
    );
  const decks = track.ramps.flatMap((r) => {
    if (leadsUnder(r)) {
      ramps.add(bareRamp(r));
      return [];
    }
    const geo = new T.BufferGeometry();
    const w = r.width / 2,
      l = r.length / 2,
      h = r.height;
    geo.setAttribute(
      'position',
      new T.Float32BufferAttribute(
        [-w, 0, -l, w, 0, -l, -w, h, l, w, h, l, -w, -1, -l, w, -1, -l, -w, -1, l, w, -1, l],
        3,
      ),
    );
    geo.setIndex([
      0, 2, 1, 1, 2, 3, 0, 4, 2, 4, 6, 2, 1, 3, 5, 5, 3, 7, 2, 6, 3, 3, 6, 7, 0, 1, 4, 1, 5, 4, 4,
      5, 6, 5, 7, 6,
    ]);
    geo.computeVertexNormals();
    const ramp = outlined(
      geo,
      0xffbc57,
      new T.MeshStandardMaterial({ color: 0x382934, side: T.DoubleSide, roughness: 0.6 }),
    );
    ramp.rotation.y = Math.atan2(r.tx, r.tz);
    ramp.position.set(r.x, r.baseHeight, r.z);
    ramps.add(ramp);
    const deck = createRampDeck(r);
    ramp.add(deck);
    return deck;
  });
  let seed = 17;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  turbines.push(...(yield* terrainSteps(group, track)));
  yield;
  const guidance = addCourseGuidance(group, track);
  yield;
  // Skyline and angular mountains frame the course, well beyond the racing water.
  const { skyline: skylineCount, ridge: ridgeColor, showpieces, day } = courseStyle(track.id);
  for (let i = 0; i < skylineCount; i++) {
    const a = (i / skylineCount) * Math.PI * 2,
      radius = 650 + random() * 350,
      x = 220 + Math.cos(a) * radius,
      z = Math.sin(a) * radius;
    if (ridgeColor !== undefined) {
      // Displace shared ridge vertices identically, keeping the facets watertight.
      const geo = new T.IcosahedronGeometry(1, 2);
      const vertices = geo.getAttribute('position');
      for (let j = 0; j < vertices.count; j++) {
        const vx = vertices.getX(j),
          vy = vertices.getY(j),
          vz = vertices.getZ(j);
        const ridge = 0.75 + 0.27 * Math.sin(vx * 9 + i) + 0.18 * Math.sin(vz * 11);
        vertices.setY(j, vy * ridge);
      }
      geo.computeVertexNormals();
      const mountain = new T.Mesh(
        geo,
        new T.MeshStandardMaterial({
          color: ridgeColor,
          emissive: track.horizon,
          emissiveIntensity: day ? 0.1 : 0.055,
          flatShading: true,
        }),
      );
      mountain.position.set(x, -8, z);
      // Low, distant hills where the horizon itself is bright.
      mountain.scale.set(120 + random() * 130, (48 + random() * 65) * (day ? 0.62 : 1), 95);
      if (day) mountain.position.multiplyScalar(1.6);
      mountain.rotation.y = random() * Math.PI;
      group.add(mountain);
    } else {
      const h = 35 + random() * 150,
        w = 18 + random() * 30;
      const tower = new T.Group();
      tower.position.set(x, 0, z);
      tower.rotation.y = random() * 0.8;
      group.add(tower);
      if (i % 3 === 0) {
        box(tower, w * 1.6, h * 0.35, w * 1.1, 0, h * 0.175, 0, track.accent);
        box(tower, w, h * 0.45, w * 0.8, 0, h * 0.575, 0, track.accent);
        const crown = outlined(new T.ConeGeometry(w * 0.65, h * 0.3, 4), track.accent);
        crown.position.y = h * 0.95;
        tower.add(crown);
      } else if (i % 3 === 1) {
        const body = outlined(new T.CylinderGeometry(w * 0.45, w * 0.65, h, 6), track.accent);
        body.position.y = h / 2;
        tower.add(body);
        box(tower, 1, h * 0.3, 1, 0, h * 1.15, 0, track.accent, glowing(track.accent));
      } else box(tower, w, h, w * 0.65, 0, h / 2, 0, track.accent);
      for (let y = 12; i % 3 === 2 && y < h; y += 18)
        box(group, w + 0.2, 0.2, w + 0.2, x, y, z, track.accent, glowing(track.accent, 0.6));
    }
  }
  // Sparse stars, seeded so course switching is stable. The sun has put them out by day.
  const stars = new Float32Array(450 * 3);
  for (let i = 0; i < 450; i++) {
    const a = random() * Math.PI * 2,
      e = 0.15 + random() * 1.25;
    stars.set(
      [Math.cos(a) * Math.cos(e) * 2500, Math.sin(e) * 2500, Math.sin(a) * Math.cos(e) * 2500],
      i * 3,
    );
  }
  const starGeo = new T.BufferGeometry();
  starGeo.setAttribute('position', new T.BufferAttribute(stars, 3));
  if (!day)
    group.add(
      new T.Points(
        starGeo,
        new T.PointsMaterial({ color: 0xaab9d4, size: 2.1, sizeAttenuation: true }),
      ),
    );
  if (track.practiceRadius) {
    const radius = track.practiceRadius;
    for (let i = 0; i < 96; i++) {
      const a = (i * Math.PI) / 48;
      const rail = box(
        group,
        (2 * Math.PI * radius) / 96 + 0.1,
        0.75,
        0.8,
        Math.sin(a) * radius,
        0.65,
        Math.cos(a) * radius,
        0xffbc57,
        new T.MeshStandardMaterial({ color: i % 2 ? 0x143c39 : 0xffbc57 }),
      );
      rail.rotation.y = a;
      if (i % 4 === 0) {
        box(
          group,
          0.4,
          3.2,
          0.4,
          Math.sin(a) * radius,
          1.8,
          Math.cos(a) * radius,
          0xffbc57,
          glowing(0xffbc57, 0.5),
        );
      }
    }
  } else addLandmarks(group, track);
  yield;
  const musicVisuals = createMusicVisuals(track);
  group.add(musicVisuals.group);
  yield;
  // Each course has its own showpiece.
  const dolphins = showpieces.includes('dolphins') ? createDolphins(track, whitewater) : undefined;
  const dragon = showpieces.includes('dragon') ? createLightDragon(track) : undefined;
  const boat = showpieces.includes('boat') ? createCargoBoat(track) : undefined;
  const spout = showpieces.includes('waterspout') ? createWaterspout(track) : undefined,
    trail = new SpoutTrail();
  if (spout) waterMaterial.uniforms.uSpout.value = trail.points;
  const lightning = showpieces.includes('lightning') ? createLightning() : undefined;
  const dam = showpieces.includes('dam') ? createDam(track) : undefined;
  const glacier = showpieces.includes('glacier') ? createGlacier(track, waterMaterial) : undefined;
  if (glacier) glacier.group.add(yield* iceBlockSteps(track));
  const orcas = showpieces.includes('orcas') ? createOrcas(track, whitewater) : undefined;
  const estuary = showpieces.includes('starlings') ? createEstuary(track) : undefined;
  const moving: T.Object3D[] = [
    dolphins,
    dragon,
    boat,
    spout,
    dam,
    glacier,
    orcas,
    estuary,
  ].flatMap((piece) => piece?.group ?? []);
  if (lightning) moving.push(lightning.object);
  if (moving.length) group.add(...moving);
  let flash = 0;
  const afloat = () => floats.flatMap((gate, i) => (gates[i].visible ? gate.floats : []));
  yield;
  batchStatic(ramps, []);
  yield* batchSteps(group, [
    water,
    ramps,
    ...gates,
    ...turbines,
    ...moving,
    ...guidance.boards,
    musicVisuals.group,
  ]);
  for (const animals of [dolphins, orcas]) if (animals) group.add(animals.waterEffects);
  const pulseMaterials = new Map<T.MeshStandardMaterial, number>();
  const outlines = new Map<T.LineBasicMaterial, { color: T.Color; opacity: number }>();
  group.traverse((object) => {
    if (object instanceof T.LineSegments && object.material instanceof T.LineBasicMaterial)
      outlines.set(object.material, {
        color: object.material.color.clone(),
        opacity: object.material.opacity,
      });
    if (
      object instanceof T.Mesh &&
      object.material instanceof T.MeshStandardMaterial &&
      object.material.emissiveIntensity > 0 &&
      object.material.emissive.getHex() !== 0
    )
      pulseMaterials.set(object.material, object.material.emissiveIntensity);
  });
  return {
    group,
    water,
    waterMaterial,
    whitewater,
    gates,
    ramps,
    turbines,
    dolphins,
    lightning,
    glacier,
    orcas,
    flash: () => flash,
    floats: afloat,
    update(
      t,
      player,
      bands = { low: 0, mid: 0, high: 0 },
      surface = track,
      reducedMotion = false,
      music,
      racers = [player],
      spoutAt = SPOUT_START,
      eye = player,
    ) {
      musicWater.update(t, music, !reducedMotion);
      updateWaterPulses(waterMaterial, surface, t);
      updateHullContacts(waterMaterial, racers);
      updateFlightShadows(waterMaterial, racers, player, surface, t);
      const outlinePulse = Math.min(1, bands.low * 0.75 + bands.mid * 0.2 + bands.high * 0.15);
      outlines.forEach((base, material) => {
        material.color.copy(base.color).multiplyScalar(1 + outlinePulse * 2.5);
        material.opacity = base.opacity + (1 - base.opacity) * outlinePulse;
      });
      pulseMaterials.forEach(
        (base, material) =>
          (material.emissiveIntensity = base * (1 + bands.low * 0.5 + bands.high * 0.15)),
      );
      musicVisuals.update(t, bands, music, reducedMotion);
      sky.material.uniforms.bass.value = reducedMotion ? 0 : bands.low;
      sky.material.uniforms.time.value = reducedMotion ? 0 : t;
      for (const deck of decks) deck.material.uniforms.time.value = reducedMotion ? 0 : t;
      waterMaterial.uniforms.uMusic.value.set(bands.low, bands.mid, bands.high);
      dolphins?.update(t, player, racers, surface);
      dragon?.update(t, player, bands, music, reducedMotion);
      if (player) guidance.update(t, player, reducedMotion);
      boat?.update(t);
      dam?.update(t, reducedMotion);
      glacier?.update(t, player, surface, racers, reducedMotion);
      orcas?.update(t, player, racers, surface, reducedMotion);
      estuary?.update(t, surface, racers, reducedMotion);
      // The curtains brighten with the bass.
      if (glacier) updateAurora(t, bands.low, reducedMotion);
      if (lightning) {
        flash = lightning.update(t, player, reducedMotion);
        const { x, y, z } = lightning.foot;
        sky.material.uniforms.flash.value.set(x - player.x, y + 110, z - player.z, flash);
      }
      spout?.update(t, spoutAt, flash, reducedMotion);
      if (spout) trail.update(t, spoutAt);
      whitewater.update(t);
      waterMaterial.uniforms.uTime.value = t;
      water.position.x = Math.floor(eye.x / CELL) * CELL;
      water.position.z = Math.floor(eye.z / CELL) * CELL;
      gates.forEach((g, i) => {
        if (g.visible) floats[i].update(t, surface, racers, reducedMotion);
        const active = g.visible && i === player.nextGate;
        checkpointPosts[i].forEach((post) =>
          post.update(t, active, music?.beatStrength ?? 0, reducedMotion),
        );
        const marker = g.getObjectByName('next')!;
        marker.visible = i !== 0 && i === player.nextGate;
        marker.position.y = reducedMotion ? 0 : (Math.sin(t * 4) + 1) * 0.5;
      });
      updateFloatFoam(waterMaterial, afloat());
      turbines.forEach((r, i) => (r.rotation.z = t * 0.3 + i));
    },
    dispose() {
      const geometries = new Set<T.BufferGeometry>(),
        materials = new Set<T.Material>();
      group.traverse((o) => {
        if (o instanceof T.Mesh || o instanceof T.Line || o instanceof T.Points) {
          geometries.add(o.geometry);
          (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => {
            if (m !== dark) materials.add(m);
          });
        }
      });
      geometries.delete(seaGrid);
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
