import * as T from 'three';
import { createHull } from './hull';
import { loft, panel, rod } from './modeling';
import { deckContact, shinLength } from './rider-pose';
import { createRider, type RiderRig } from './rider';
import { batchStatic } from './batch';
import type { Racer } from './physics';
import { JetExhaust } from './jet-exhaust';

interface JetRig {
  rider: RiderRig;
  handlebars: T.Group;
  exhaust: JetExhaust;
}
const rigs = new WeakMap<T.Group, JetRig>();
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
  const keel = new T.Mesh(
    loft(
      [
        { at: -1.85, width: 0.49, depth: 0.12, shift: -0.29 },
        { at: -0.7, width: 0.68, depth: 0.16, shift: -0.34 },
        { at: 0.9, width: 0.45, depth: 0.12, shift: -0.16 },
        { at: 1.85, width: 0.035, depth: 0.03, shift: 0.2 },
      ],
      10,
      'z',
    ),
    navy,
  );
  jet.add(keel);
  const pod = new T.Mesh(
    loft(
      [
        { at: -0.15, width: 0.31, depth: 0.14, shift: 0.36 },
        { at: 0.25, width: 0.42, depth: 0.23, shift: 0.4 },
        { at: 0.85, width: 0.4, depth: 0.24, shift: 0.46 },
        { at: 1.55, width: 0.24, depth: 0.15, shift: 0.46 },
        { at: 1.96, width: 0.025, depth: 0.035, shift: 0.38 },
      ],
      10,
      'z',
    ),
    accent,
  );
  jet.add(pod);
  const seat = new T.Mesh(
    loft(
      [
        { at: -1.48, width: 0.23, depth: 0.1, shift: 0.39 },
        { at: -0.95, width: 0.28, depth: 0.12, shift: 0.44 },
        { at: -0.35, width: 0.25, depth: 0.12, shift: 0.49 },
        { at: 0.1, width: 0.19, depth: 0.09, shift: 0.54 },
      ],
      10,
      'z',
    ),
    rubber,
  );
  jet.add(seat);
  // Ribbed saddle and a raised tail fairing behind the rider.
  for (let i = 0; i < 6; i++) {
    const rib = panel(jet, [0.39, 0.045, 0.064], [0, 0.49 + i * 0.017, -1.34 + i * 0.15], graphite);
    rib.rotation.x = -0.1;
  }
  const cowling = new T.Mesh(
    loft(
      [
        { at: -1.84, width: 0.37, depth: 0.08, shift: 0.18 },
        { at: -1.55, width: 0.34, depth: 0.17, shift: 0.29 },
        { at: -1.23, width: 0.31, depth: 0.12, shift: 0.33 },
        { at: -0.42, width: 0.245, depth: 0.1, shift: 0.35 },
      ],
      10,
      'z',
    ),
    accent,
  );
  jet.add(cowling);
  panel(jet, [0.38, 0.09, 0.15], [0, 0.406, -1.51], navy);
  panel(jet, [0.21, 0.023, 0.02], [0, 0.409, -1.59], ivory, 0.006);

  panel(jet, [0.44, 0.23, 1.35], [0, 0.28, -0.72], navy, 0.04);
  for (const side of [-1, 1]) {
    // A continuous rub rail protects the outer edge of the footwell.
    const rail = panel(jet, [0.085, 0.14, 1.66], [side * 0.672, 0.133, -0.765], navy);
    rail.rotation.y = -side * 0.034;
    const lip = panel(jet, [0.048, 0.035, 1.56], [side * 0.672, 0.207, -0.765], accent);
    lip.rotation.y = rail.rotation.y;
    // Footwell moulding joins the grip pad to the curved hull.
    panel(jet, [0.31, 0.24, 1.48], [side * 0.5, 0.105, -0.74], graphite, 0.035);
    panel(jet, [0.29, 0.065, 1.48], [side * 0.5, 0.22, -0.74], rubber, 0.025);
    for (let n = 0; n < 8; n++)
      panel(jet, [0.24, 0.018, 0.025], [side * 0.5, 0.262, -1.35 + n * 0.17], metal, 0.005);
    const blade = panel(jet, [0.13, 0.08, 0.86], [side * 0.216, 0.605, 0.92], ivory);
    blade.rotation.y = -side * 0.21;
    blade.rotation.x = 0.052;
    const vent = panel(jet, [0.035, 0.12, 0.46], [side * 0.395, 0.46, 0.67], navy, 0.025);
    vent.rotation.z = -side * 0.2;
    for (let n = 0; n < 4; n++)
      panel(jet, [0.04, 0.08, 0.025], [side * 0.415, 0.46, 0.5 + n * 0.1], metal, 0.003);
  }
  panel(jet, [0.32, 0.025, 0.74], [0, 0.676, 0.86], navy, 0.015);
  panel(jet, [0.1, 0.035, 0.62], [0, 0.7, 0.87], ivory, 0.01);
  // Recessed transom, with the pump centered below two swept light strips.
  panel(jet, [1.01, 0.38, 0.22], [0, -0.05, -1.82], graphite, 0.07);
  const flange = new T.Mesh(new T.CylinderGeometry(0.24, 0.24, 0.18, 12), navy);
  flange.rotation.x = Math.PI / 2;
  flange.position.set(0, -0.13, -1.91);
  jet.add(flange);
  const nozzle = new T.Mesh(new T.CylinderGeometry(0.16, 0.2, 0.25, 16), graphite);
  nozzle.rotation.x = Math.PI / 2;
  nozzle.position.set(0, -0.13, -2.0);
  jet.add(nozzle);
  const hole = new T.Mesh(new T.CircleGeometry(0.13, 12), rubber);
  hole.rotation.y = Math.PI;
  hole.position.set(0, -0.13, -2.128);
  jet.add(hole);
  for (const [radius, depth, z, finish] of [
    [0.174, 0.022, -2.116, metal],
    [0.223, 0.014, -2.004, accent],
  ] as const) {
    const rim = new T.Mesh(new T.TorusGeometry(radius, depth, 6, 24), finish);
    rim.position.set(0, -0.13, z);
    jet.add(rim);
  }
  const tailLight = new T.MeshStandardMaterial({
    color: 0xff4966,
    emissive: 0xff264a,
    emissiveIntensity: 1.9,
    roughness: 0.4,
  });
  for (const side of [-1, 1]) {
    const corner = new T.Group();
    corner.position.set(side * 0.331, 0.137, -1.875);
    corner.rotation.z = side * 0.24;
    jet.add(corner);
    panel(corner, [0.61, 0.21, 0.28], [0, 0, 0], navy, 0.05);
    panel(corner, [0.62, 0.075, 0.32], [0, 0.098, 0.04], accent, 0.026);
    panel(corner, [0.307, 0.047, 0.031], [-side * 0.093, 0, -0.14], tailLight, 0.009);
    for (let i = 0; i < 3; i++)
      panel(
        corner,
        [0.032, 0.077, 0.03],
        [side * (0.092 + i * 0.067), 0, -0.14],
        tailLight,
        0.006,
      ).rotation.z = -side * 0.4;
    panel(jet, [0.17, 0.185, 0.265], [side * 0.53, -0.046, -1.845], accent, 0.046).rotation.z =
      -side * 0.34;
    for (let i = 0; i < 3; i++)
      panel(jet, [0.114, 0.027, 0.04], [side * 0.36, -0.048 - i * 0.06, -1.934], rubber, 0.009);
  }
  panel(jet, [0.135, 0.092, 0.182], [0, 0.117, -1.91], metal, 0.027);
  const handlebars = new T.Group();
  handlebars.name = 'handlebars';
  handlebars.position.set(0, 1.34, 0.2);
  jet.add(handlebars);

  rod(handlebars, new T.Vector3(-0.53, 0, 0), new T.Vector3(0.53, 0, 0), 0.032, metal);
  for (const side of [-1, 1]) {
    rod(
      handlebars,
      new T.Vector3(side * 0.42, 0, 0),
      new T.Vector3(side * 0.61, 0, 0),
      0.048,
      rubber,
    );
    rod(
      handlebars,
      new T.Vector3(side * 0.42, -0.055, 0.04),
      new T.Vector3(side * 0.57, -0.055, 0.07),
      0.015,
      metal,
    );
  }
  panel(handlebars, [0.2, 0.09, 0.13], [0, -0.01, 0], navy, 0.025);
  const display = panel(
    jet,
    [0.19, 0.015, 0.18],
    [0, 0.75, 0.61],
    new T.MeshStandardMaterial({ color: 0x86fadd, emissive: 0x86fadd, emissiveIntensity: 0.25 }),
    0.008,
  );
  display.rotation.x = 0.3;
  // Scale bodywork in one shared frame, including rotated fittings.
  const bodywork = new T.Group();
  bodywork.name = 'bodywork';
  for (const part of [...jet.children]) if (part !== handlebars) bodywork.add(part);
  bodywork.scale.set(0.82, 1, 0.87);
  jet.add(bodywork);
  const stem = panel(jet, [0.18, 0.78, 0.16], [0, 0.975, 0.483], navy);
  stem.rotation.x = -0.66;
  panel(jet, [0.107, 0.48, 0.166], [0, 0.975, 0.483], accent).rotation.x = -0.66;
  rod(jet, new T.Vector3(0, 0.61, 0.88 * 0.87), new T.Vector3(0, 1.34, 0.2), 0.045, metal);

  batchStatic(jet, [handlebars, hull]);
  const exhaust = new JetExhaust();
  jet.add(exhaust.group);
  const rider = createRider(color, number);
  jet.add(rider.root);
  rigs.set(jet, { rider, handlebars, exhaust });
  return jet;
}
export function animateJet(jet: T.Group, r: Racer, dt: number, throttle?: number): void {
  const rig = rigs.get(jet);
  if (!rig) return;
  rig.exhaust.update(r, dt, throttle);
  rig.handlebars.rotation.y = r.steer * 0.24;
  rig.handlebars.updateMatrix();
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
  rig.rider.update(r, dt, grips, feet);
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
