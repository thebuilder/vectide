import * as T from 'three';
import { createHull, HULL_RIBS } from './hull';
import { loft, panel, rod, shell } from './modeling';
import { deckContact, shinLength } from './rider-pose';
import { createRider, type RiderRig } from './rider';
import { batchStatic } from './batch';
import type { Racer } from './physics';
import type { IdlePose } from './idle';
import { JetExhaust } from './jet-exhaust';

interface JetRig {
  rider: RiderRig;
  handlebars: T.Group;
  nozzle: T.Group;
  exhaust: JetExhaust;
}
const rigs = new WeakMap<T.Group, JetRig>();
/** Where the steering nozzle pivots, behind the pump. */
const NOZZLE = new T.Vector3(0, -0.13, -1.72);
function paint(color: T.ColorRepresentation, metalness = 0.15, roughness = 0.38) {
  return new T.MeshStandardMaterial({ color, roughness, metalness, flatShading: true });
}
export function createJet(color: string, number = 1): T.Group {
  const jet = new T.Group();
  const ivory = paint('#e4e6df'),
    accent = paint(color, 0.28),
    navy = paint('#142332'),
    graphite = paint('#304259', 0.35, 0.44),
    rubber = paint('#071317', 0, 0.88),
    metal = paint('#8b9ba5', 0.8, 0.27);
  const hull = createHull(color, number);
  jet.add(hull);
  /** Each row is a position along the craft, then x and y pairs from the side up to the middle. */
  const skin = (rows: number[][], material: T.Material) => {
    const ribs = rows.map(([at, ...points]) => ({
      at,
      half: Array.from({ length: points.length / 2 }, (_, i): [number, number] => [
        points[2 * i],
        points[2 * i + 1],
      ]),
    }));
    jet.add(new T.Mesh(shell(ribs), material));
  };
  // The hood rises from a blunt bow to the front of the saddle, with a crease along each shoulder.
  skin(
    [
      [-0.02, 0.48, 0.24, 0.44, 0.32, 0.27, 0.46, 0.19, 0.71, 0, 0.73],
      [0.22, 0.51, 0.3, 0.47, 0.38, 0.33, 0.53, 0.21, 0.735, 0, 0.755],
      [0.55, 0.468, 0.31, 0.43, 0.4, 0.32, 0.53, 0.19, 0.69, 0, 0.71],
      [0.95, 0.388, 0.32, 0.35, 0.41, 0.25, 0.5, 0.12, 0.585, 0, 0.6],
      [1.36, 0.27, 0.32, 0.24, 0.39, 0.17, 0.43, 0.07, 0.465, 0, 0.475],
      [1.72, 0.1, 0.3, 0.09, 0.33, 0.06, 0.345, 0.03, 0.355, 0, 0.36],
    ],
    accent,
  );
  // The rider grips the saddle with the knees, and drops onto it after a hard landing.
  skin(
    [
      [-1.56, 0.2, 0.17, 0.15, 0.3, 0, 0.33],
      [-1.3, 0.23, 0.22, 0.2, 0.52, 0, 0.55],
      [-0.95, 0.25, 0.22, 0.22, 0.52, 0, 0.54],
      [-0.5, 0.25, 0.22, 0.215, 0.51, 0, 0.53],
      [0.03, 0.24, 0.22, 0.205, 0.58, 0, 0.6],
    ],
    accent,
  );
  skin(
    [
      [-1.42, 0.12, 0.44, 0.13, 0.47, 0.09, 0.5, 0, 0.51],
      [-1.26, 0.17, 0.5, 0.19, 0.6, 0.13, 0.7, 0, 0.715],
      [-1.08, 0.19, 0.5, 0.215, 0.6, 0.16, 0.695, 0, 0.71],
      [-0.9, 0.2, 0.5, 0.23, 0.55, 0.18, 0.62, 0, 0.632],
      [-0.5, 0.19, 0.5, 0.22, 0.55, 0.16, 0.632, 0, 0.645],
      [-0.12, 0.17, 0.52, 0.2, 0.6, 0.13, 0.7, 0, 0.715],
      [0.1, 0.15, 0.56, 0.17, 0.68, 0.1, 0.77, 0, 0.78],
    ],
    rubber,
  );
  for (let i = 0; i < 5; i++)
    panel(
      jet,
      [0.3, 0.02, 0.03],
      [0, 0.638 + (i > 3 ? 0.006 : 0), -0.82 + i * 0.11],
      graphite,
      0.008,
    );
  panel(jet, [0.22, 0.05, 0.03], [0, 0.6, -1.352], accent, 0.012).rotation.x = -0.9;

  // Bars on a cowled column, not a bare pole, so the load path runs into the hood.
  const column = new T.Mesh(
    loft(
      [
        { at: 0.6, width: 0.2, depth: 0.3, shift: 0.6 },
        { at: 0.82, width: 0.165, depth: 0.22, shift: 0.5 },
        { at: 1.05, width: 0.125, depth: 0.145, shift: 0.36 },
        { at: 1.24, width: 0.1, depth: 0.085, shift: 0.25 },
      ],
      8,
    ),
    navy,
  );
  jet.add(column);
  const cowl = new T.Mesh(
    loft(
      [
        { at: 0.62, width: 0.15, depth: 0.09, shift: 0.88 },
        { at: 0.86, width: 0.15, depth: 0.08, shift: 0.69 },
        { at: 1.09, width: 0.13, depth: 0.05, shift: 0.49 },
        { at: 1.25, width: 0.09, depth: 0.02, shift: 0.385 },
      ],
      8,
    ),
    accent,
  );
  jet.add(cowl);
  const display = panel(
    jet,
    [0.13, 0.015, 0.1],
    [0, 1.13, 0.195],
    new T.MeshStandardMaterial({ color: 0x86fadd, emissive: 0x86fadd, emissiveIntensity: 0.25 }),
    0.008,
  );
  display.rotation.x = -1.78;

  // A rubber bumper wraps the bow and carries on aft along the gunwales.
  panel(jet, [0.15, 0.085, 0.08], [0, 0.262, 1.815], rubber, 0.03);
  for (const side of [-1, 1]) {
    for (let i = 2; i < HULL_RIBS.length - 1; i++) {
      const [a, b] = [HULL_RIBS[i], HULL_RIBS[i + 1]];
      rod(
        jet,
        new T.Vector3(side * (a.width - 0.012), a.gunwale - 0.02, a.at),
        new T.Vector3(side * (b.width - 0.012), b.gunwale - 0.02, b.at),
        0.022,
        rubber,
        6,
      );
    }
    panel(jet, [0.25, 0.024, 1.2], [side * 0.405, 0.245, -0.66], rubber, 0.01);
    for (let n = 0; n < 9; n++)
      panel(jet, [0.21, 0.014, 0.022], [side * 0.405, 0.26, -1.2 + n * 0.134], graphite, 0.005);
    // Sponsons hold the edge of the hull in a turn.
    panel(jet, [0.05, 0.1, 0.74], [side * 0.592, -0.13, -1.02], navy, 0.02).rotation.z = side * 0.2;
    panel(jet, [0.03, 0.02, 0.7], [side * 0.61, -0.075, -1.02], accent, 0.008);
    const blade = panel(jet, [0.07, 0.03, 0.62], [side * 0.225, 0.602, 0.77], ivory, 0.012);
    blade.rotation.set(0.24, -side * 0.18, -side * 0.72);
    const vent = panel(jet, [0.02, 0.13, 0.34], [side * 0.378, 0.468, 0.42], navy, 0.01);
    vent.rotation.set(0, -side * 0.12, side * 0.72);
    for (let n = 0; n < 4; n++)
      panel(
        jet,
        [0.03, 0.1, 0.018],
        [side * 0.383, 0.472, 0.31 + n * 0.072],
        metal,
        0.004,
      ).rotation.z = side * 0.72;
  }

  // Boarding deck, tow eye and tail lights on the transom.
  panel(jet, [0.76, 0.02, 0.18], [0, 0.192, -1.53], rubber, 0.008);
  for (let n = 0; n < 3; n++)
    panel(jet, [0.68, 0.012, 0.018], [0, 0.205, -1.58 + n * 0.05], graphite, 0.004);
  const tailLight = new T.MeshStandardMaterial({
    color: 0xff4966,
    emissive: 0xff264a,
    emissiveIntensity: 1.9,
    roughness: 0.4,
  });
  panel(jet, [0.86, 0.2, 0.07], [0, 0.06, -1.655], navy, 0.03);
  panel(jet, [0.88, 0.035, 0.1], [0, 0.165, -1.65], accent, 0.014);
  for (const side of [-1, 1]) {
    const light = panel(jet, [0.26, 0.042, 0.03], [side * 0.235, 0.085, -1.692], tailLight, 0.009);
    light.rotation.z = side * 0.2;
    for (let i = 0; i < 2; i++)
      panel(
        jet,
        [0.028, 0.07, 0.028],
        [side * (0.382 + i * 0.045), 0.118, -1.69],
        tailLight,
        0.006,
      ).rotation.z = -side * 0.4;
  }
  rod(jet, new T.Vector3(-0.05, 0.03, -1.71), new T.Vector3(0.05, 0.03, -1.71), 0.014, metal);

  // The pump draws water through a grate in the keel. The ride plate below it steadies the trim.
  panel(jet, [0.24, 0.05, 0.6], [0, -0.415, -1.39], metal, 0.015);
  for (let n = -2; n <= 2; n++)
    panel(jet, [0.018, 0.05, 0.42], [n * 0.04, -0.435, -0.82], metal, 0.006);
  const flange = new T.Mesh(new T.CylinderGeometry(0.2, 0.22, 0.1, 16), graphite);
  flange.rotation.x = Math.PI / 2;
  flange.position.set(0, NOZZLE.y, -1.69);
  jet.add(flange);

  const nozzle = new T.Group();
  nozzle.name = 'nozzle';
  nozzle.position.copy(NOZZLE);
  jet.add(nozzle);
  const cone = new T.Mesh(new T.CylinderGeometry(0.125, 0.175, 0.15, 16), navy);
  cone.rotation.x = -Math.PI / 2;
  cone.position.z = -0.055;
  nozzle.add(cone);
  const bore = new T.Mesh(new T.CircleGeometry(0.108, 16), rubber);
  bore.rotation.y = Math.PI;
  bore.position.z = -0.132;
  nozzle.add(bore);
  const rim = new T.Mesh(new T.TorusGeometry(0.116, 0.014, 6, 20), accent);
  rim.position.z = -0.13;
  nozzle.add(rim);

  const handlebars = new T.Group();
  handlebars.name = 'handlebars';
  handlebars.position.set(0, 1.34, 0.2);
  jet.add(handlebars);
  for (const side of [-1, 1]) {
    // The bar rises from the clamp, then runs level through the grip.
    const clamp = new T.Vector3(side * 0.05, -0.07, 0.04),
      bend = new T.Vector3(side * 0.24, 0, 0);
    rod(handlebars, clamp, bend, 0.022, metal);
    rod(handlebars, bend, new T.Vector3(side * 0.61, 0, 0), 0.022, metal);
    rod(
      handlebars,
      new T.Vector3(side * 0.42, 0, 0),
      new T.Vector3(side * 0.61, 0, 0),
      0.042,
      rubber,
    );
    rod(
      handlebars,
      new T.Vector3(side * 0.4, -0.02, 0.05),
      new T.Vector3(side * 0.57, -0.03, 0.08),
      0.013,
      metal,
    );
  }
  panel(handlebars, [0.17, 0.1, 0.12], [0, -0.06, 0.035], navy, 0.03);
  panel(handlebars, [0.24, 0.06, 0.07], [0, 0.005, 0], accent, 0.025);

  batchStatic(jet, [handlebars, hull, nozzle]);
  // The bars and nozzle turn, so each batches in its own frame.
  for (const part of [handlebars, nozzle]) {
    part.removeFromParent();
    const { x, y, z } = part.position;
    part.position.set(0, 0, 0);
    batchStatic(part, []);
    part.position.set(x, y, z);
    jet.add(part);
  }
  const exhaust = new JetExhaust();
  exhaust.group.position.sub(NOZZLE);
  nozzle.add(exhaust.group);
  const rider = createRider(color, number);
  jet.add(rider.root);
  rigs.set(jet, { rider, handlebars, nozzle, exhaust });
  return jet;
}
export function animateJet(
  jet: T.Group,
  r: Racer,
  dt: number,
  throttle?: number,
  idle?: IdlePose,
): void {
  const rig = rigs.get(jet);
  if (!rig) return;
  rig.exhaust.update(r, dt, throttle);
  rig.handlebars.rotation.y = r.steer * 0.24;
  rig.handlebars.updateMatrix();
  // The craft steers by turning its jet, so the stern is pushed away from the turn.
  rig.nozzle.rotation.y = -r.steer * 0.32;
  const root = rig.rider.root,
    recovery = r.recovery;
  if (recovery.phase === 'riding') {
    root.position.set(0, 0, 0);
    root.quaternion.identity();
  } else {
    jet.updateMatrixWorld(true);
    const mount =
      recovery.phase === 'remounting' ? T.MathUtils.smoothstep(recovery.elapsed / 1.35, 0, 1) : 0;
    const position = new T.Vector3(recovery.x, recovery.y, recovery.z).lerp(
      jet.getWorldPosition(new T.Vector3()),
      mount,
    );
    root.position.copy(jet.worldToLocal(position));
    const craft = jet.getWorldQuaternion(new T.Quaternion());
    const upright = new T.Quaternion()
      .setFromEuler(new T.Euler(0, recovery.heading, 0))
      .slerp(craft, mount);
    root.quaternion.copy(craft).invert().multiply(upright);
  }
  root.updateWorldMatrix(true, false);
  const local = (v: T.Vector3) => root.worldToLocal(jet.localToWorld(v));
  const grips = [-1, 1].map((side) =>
    local(new T.Vector3(side * 0.52, 0, 0).applyMatrix4(rig.handlebars.matrix)),
  );
  const feet = [-1, 1].map((side) => local(deckContact(side)));
  rig.rider.update(r, dt, grips, feet, idle);
}

/** Copy of contact errors and pose values for the existing read-only runtime diagnostics. */
export function inspectJet(jet: T.Group) {
  const rig = rigs.get(jet);
  if (!rig) return null;
  const tip = (mesh: T.Mesh, length: number) =>
    new T.Vector3(0, length, 0).applyQuaternion(mesh.quaternion).add(mesh.position);
  return {
    compression: rig.rider.pose.compression,
    forward: rig.rider.pose.forward,
    lean: rig.rider.pose.lean,
    pelvis: rig.rider.body.position.toArray(),
    feetWorld: rig.rider.legs.map((leg) => leg.contact.getWorldPosition(new T.Vector3()).toArray()),
    knees: rig.rider.legs.map((leg) => leg.joint.position.toArray()),
    footErrors: rig.rider.legs.map((leg) =>
      tip(leg.lower, shinLength).distanceTo(leg.contact.position),
    ),
    handErrors: rig.rider.arms.map((arm) => tip(arm.lower, 0.405).distanceTo(arm.contact.position)),
  };
}
