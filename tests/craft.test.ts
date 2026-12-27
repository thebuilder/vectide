import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { Box3, Group, Mesh, Vector3 } from 'three';
import { hullPoints } from '../src/game/hull-contact';
import { HULL_RIBS } from '../src/game/hull';
import { animateJet, createJet, inspectJet } from '../src/game/jets';
import { shell } from '../src/game/modeling';
import { createRacer, stepRacer } from '../src/game/physics';
import { TRACKS } from '../src/game/tracks';

beforeAll(() => {
  const context = new Proxy({}, { get: () => () => ({ addColorStop: () => {} }), set: () => true });
  vi.stubGlobal('document', {
    createElement: () => ({ width: 0, height: 0, getContext: () => context }),
  });
});
afterAll(() => vi.unstubAllGlobals());

const settle = (jet: Group, racer: ReturnType<typeof createRacer>) => {
  for (let i = 0; i < 90; i++) animateJet(jet, racer, 1 / 60, 0);
  jet.updateMatrixWorld(true);
};

it('draws a planing hull: straight keel aft, a V below the chine and a lifted bow', () => {
  const aft = HULL_RIBS.filter((rib) => rib.at > -1.5 && rib.at < 0);
  for (const rib of aft) expect(rib.keel).toBeCloseTo(aft[0].keel, 5);
  for (const rib of HULL_RIBS) {
    expect(rib.chine).toBeGreaterThan(rib.keel + 0.04);
    expect(rib.gunwale).toBeGreaterThan(rib.chine);
  }
  const bow = HULL_RIBS[HULL_RIBS.length - 1];
  expect(bow.keel).toBeGreaterThan(aft[0].keel + 0.5);
});

it('collides with the hull that is drawn', () => {
  const racer = createRacer(TRACKS[0], 0);
  Object.assign(racer, { x: 0, z: 0, yaw: 0 });
  // The starboard half of the outline, from the stern to the bow.
  const outline = hullPoints(racer)
    .filter((p) => p.x > 0)
    .sort((a, b) => a.z - b.z);
  for (const rib of HULL_RIBS) {
    const n = outline.findIndex((p) => p.z >= rib.at);
    const [a, b] = [outline[Math.max(0, n - 1)], outline[n]];
    const t = b.z === a.z ? 0 : Math.min(1, Math.max(0, (rib.at - a.z) / (b.z - a.z)));
    expect(Math.abs(rib.width - (a.x + (b.x - a.x) * t)), `rib at ${rib.at}`).toBeLessThan(0.04);
  }
});

it('makes closed skins whose faces point outwards', () => {
  const box = shell([-1, 1].map((at) => ({ at, half: [[0.5, 0], [0.5, 1]] }))); // prettier-ignore
  const position = box.getAttribute('position'),
    normal = box.getAttribute('normal');
  expect(position.count / 3).toBe(12);
  for (let i = 0; i < position.count; i++) {
    const out = new Vector3().fromBufferAttribute(position, i).sub(new Vector3(0, 0.5, 0));
    expect(out.dot(new Vector3().fromBufferAttribute(normal, i))).toBeGreaterThan(0);
  }
});

it('turns the nozzle toward the inside of the turn, along with the bars', () => {
  const calm = { ...TRACKS[0], wave: 0, waveZones: [], ramps: [], land: [], obstacles: [] };
  for (const steer of [-1, 1]) {
    const racer = createRacer(calm, 0);
    const yaw = racer.yaw;
    for (let i = 0; i < 60; i++)
      stepRacer(racer, { throttle: 1, brake: 0, steer, lean: 0 }, calm, i / 120, 1 / 120);
    const turn = Math.sign(racer.yaw - yaw);
    const jet = createJet('#ffffff');
    settle(jet, racer);
    // With the bow at +z, positive yaw turns the craft toward +x.
    const outlet = new Vector3(0, 0, -1).applyQuaternion(jet.getObjectByName('nozzle')!.quaternion);
    expect(outlet.x * turn).toBeGreaterThan(0.02);
    expect(jet.getObjectByName('handlebars')!.rotation.y * turn).toBeGreaterThan(0.02);
  }
});

it('keeps hands on the bars and boots on the decks, and seats the rider on the saddle', () => {
  const jet = createJet('#ffffff'),
    racer = createRacer(TRACKS[0], 0);
  for (const [steer, compression] of [
    [0, 0],
    [1, 0.2],
    [-1, 0.45],
  ]) {
    // prettier-ignore
    racer.steer = steer;
    racer.body.compression = compression;
    settle(jet, racer);
    const rider = inspectJet(jet)!;
    for (const error of [...rider.footErrors, ...rider.handErrors])
      expect(error).toBeLessThan(0.01);
    // The saddle top is 0.65 m up. The hips never sink into it.
    expect(rider.pelvis[1]).toBeGreaterThan(0.7);
  }
});

it('stays cheap to draw', () => {
  const jet = createJet('#ffffff');
  let meshes = 0;
  jet.traverse((part) => {
    if (part instanceof Mesh) meshes++;
  });
  expect(meshes).toBeLessThanOrEqual(40);
  jet.getObjectByName('jet-exhaust')!.removeFromParent();
  const size = new Box3().setFromObject(jet).getSize(new Vector3());
  expect(size.z).toBeLessThan(3.9);
  expect(size.x).toBeLessThan(1.35);
});
