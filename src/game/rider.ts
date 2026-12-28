import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createHelmet } from './helmet';
import { loft, panel } from './modeling';
import {
  ridingFoot,
  hipAnchor,
  shoulderAnchor,
  vestScale,
  thighLength,
  shinLength,
  solePivot,
  createRiderPose,
  solveJoint,
  stepRiderPose,
  fitRootToContacts,
  boneOrientation,
  type RiderPose,
} from './rider-pose';
import type { Racer } from './physics';
import type { IdlePose } from './idle';

interface Limb {
  upper: T.Mesh;
  lower: T.Mesh;
  joint: T.Mesh;
  contact: T.Group;
}
export interface RiderRig {
  root: T.Group;
  body: T.Group;
  head: T.Group;
  legs: Limb[];
  arms: Limb[];
  pose: RiderPose;
  update: (
    r: Racer,
    dt: number,
    grips: T.Vector3[],
    deckFeet?: T.Vector3[],
    idle?: IdlePose,
  ) => void;
}
function material(color: T.ColorRepresentation, roughness = 0.6, metalness = 0.05) {
  return new T.MeshStandardMaterial({ color, roughness, metalness, flatShading: true });
}
function segment(parent: T.Group, length: number, width: number, mat: T.Material): T.Mesh {
  const geometry = loft(
    [
      { at: 0, width: width * 0.8, depth: width * 0.8 },
      { at: length * 0.2, width, depth: width * 0.9 },
      { at: length * 0.6, width: width * 0.86, depth: width * 0.77 },
      { at: length, width: width * 0.59, depth: width * 0.63 },
    ],
    8,
  );
  const mesh = new T.Mesh(geometry, mat);
  parent.add(mesh);
  return mesh;
}
function placeBone(mesh: T.Mesh, a: T.Vector3, b: T.Vector3) {
  mesh.position.copy(a);
  mesh.quaternion.copy(boneOrientation(a, b));
}
/** Combine solid-colour pieces per moving joint, leaving painted surfaces separate. */
function combinePanels(parent: T.Group | T.Mesh, fabric: T.Material) {
  const parts = [...(parent instanceof T.Mesh ? [parent] : []), ...parent.children].filter(
    (part): part is T.Mesh<T.BufferGeometry, T.MeshStandardMaterial> =>
      part instanceof T.Mesh &&
      part.material instanceof T.MeshStandardMaterial &&
      !part.material.map &&
      !part.material.vertexColors,
  );
  if (parts.length < 2) return;
  const geometries = parts.map((part) => {
    const geo = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone();
    geo.deleteAttribute('uv');
    if (part !== parent) {
      part.updateMatrix();
      geo.applyMatrix4(part.matrix);
      part.removeFromParent();
    }
    const colors = new Float32Array(geo.getAttribute('position').count * 3);
    for (let i = 0; i < colors.length; i += 3) part.material.color.toArray(colors, i);
    geo.setAttribute('color', new T.BufferAttribute(colors, 3));
    part.geometry.dispose();
    return geo;
  });
  const merged = mergeGeometries(geometries);
  if (!merged) throw new Error('Incompatible rider panels');
  for (const geo of geometries) geo.dispose();
  if (parent instanceof T.Mesh) {
    parent.geometry = merged;
    parent.material = fabric;
  } else parent.add(new T.Mesh(merged, fabric));
}

function raceBadge(color: string, number: number): T.Mesh {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#0b192c';
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(256, 0);
  ctx.lineTo(256, 173);
  ctx.lineTo(128, 203);
  ctx.lineTo(0, 173);
  ctx.fill();
  ctx.fillStyle = '#091825';
  ctx.font = 'italic 900 166px Arial';
  ctx.textAlign = 'center';
  ctx.fillText(String(number).padStart(2, '0'), 121, 160);
  ctx.fillStyle = '#f3ead7';
  ctx.font = 'italic bold 27px Arial';
  ctx.fillText('VECTIDE', 128, 239);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  return new T.Mesh(
    new T.PlaneGeometry(0.336, 0.29),
    new T.MeshStandardMaterial({
      map: texture,
      roughness: 0.72,
      emissiveMap: texture,
      emissive: 0x555555,
    }),
  );
}

function cuff(
  parent: T.Mesh | T.Group,
  y: number,
  radius: number,
  height: number,
  mat: T.Material,
) {
  const ring = new T.Mesh(new T.CylinderGeometry(radius * 0.95, radius, height, 12), mat);
  ring.position.y = y;
  parent.add(ring);
}

export function createRider(color: string, number: number): RiderRig {
  const root = new T.Group();
  root.name = 'rider';
  const suit = material('#223552'),
    trim = material(color, 0.45),
    ivory = material('#e5e6d9'),
    fabric = new T.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.53,
      metalness: 0.09,
      flatShading: true,
    }),
    rubber = material('#0c1525', 0.95);
  const body = new T.Group();
  body.name = 'rider-torso';
  root.add(body);
  // Keep the helmet and limb rotations in an unscaled coordinate frame.
  const vest = new T.Group();
  vest.scale.copy(vestScale);
  body.add(vest);
  const pelvis = new T.Mesh(
    loft(
      [
        { at: -0.06, width: 0.19, depth: 0.16 },
        { at: 0.06, width: 0.225, depth: 0.175 },
        { at: 0.15, width: 0.195, depth: 0.145 },
      ],
      10,
    ),
    suit,
  );
  vest.add(pelvis);
  const torso = new T.Mesh(
    loft(
      [
        { at: 0.09, width: 0.2, depth: 0.15 },
        { at: 0.21, width: 0.23, depth: 0.18 },
        { at: 0.47, width: 0.295, depth: 0.19 },
        { at: 0.57, width: 0.28, depth: 0.145 },
        { at: 0.63, width: 0.11, depth: 0.1 },
      ],
      10,
    ),
    ivory,
  );
  vest.add(torso);
  // The number sits on the back protector, framed by padded shoulder straps.
  panel(vest, [0.412, 0.363, 0.09], [0, 0.387, -0.163], rubber, 0.026);
  for (const side of [-1, 1]) {
    panel(vest, [0.12, 0.39, 0.3], [side * 0.216, 0.36, 0], suit);
    const strap = panel(vest, [0.067, 0.36, 0.065], [side * 0.214, 0.39, -0.159], trim);
    strap.rotation.z = -side * 0.16;
    const strapFront = panel(vest, [0.085, 0.408, 0.06], [side * 0.147, 0.374, 0.16], rubber);
    strapFront.rotation.z = -side * 0.26;
    panel(vest, [0.163, 0.161, 0.095], [side * 0.101, 0.392, 0.18], trim).rotation.z = side * 0.16;
    panel(vest, [0.159, 0.075, 0.088], [side * 0.099, 0.249, 0.177], suit);
    const shoulder = panel(vest, [0.19, 0.119, 0.345], [side * 0.207, 0.554, 0], trim, 0.047);
    shoulder.rotation.z = -side * 0.23;
    panel(vest, [0.111, 0.055, 0.049], [side * 0.208, 0.514, 0.163], ivory).rotation.z =
      -side * 0.23;
    panel(vest, [0.09, 0.065, 0.04], [side * 0.157, 0.124, -0.152], trim, 0.012);
  }
  panel(vest, [0.441, 0.086, 0.347], [0, 0.126, 0], rubber);
  const badge = raceBadge(color, number);
  badge.rotation.y = Math.PI;
  badge.position.set(0, 0.387, -0.21);
  vest.add(badge);
  const collar = new T.Mesh(new T.CylinderGeometry(0.151, 0.19, 0.115, 16), rubber);
  collar.position.y = 0.627;
  vest.add(collar);
  const head = createHelmet(color, trim, rubber);
  head.scale.setScalar(0.84);
  head.position.set(0, 0.63 * vest.scale.y + 0.18, 0.035);
  body.add(head);
  const legs: Limb[] = [],
    arms: Limb[] = [];
  for (const side of [-1, 1]) {
    const upper = segment(root, thighLength, 0.12, suit),
      lower = segment(root, shinLength, 0.095, suit);
    // Color blocks follow the bones, so they remain attached during deep compression.
    panel(upper, [0.05, 0.31, 0.16], [-side * 0.098, 0.25, 0], trim, 0.018);
    cuff(upper, 0.34, 0.101, 0.046, ivory);
    cuff(lower, 0.287, 0.083, 0.069, trim);
    cuff(lower, 0.351, 0.074, 0.026, ivory);
    panel(lower, [0.11, 0.19, 0.055], [0, 0.16, 0.072], ivory, 0.025);
    const joint = new T.Mesh(new T.IcosahedronGeometry(0.103, 1), rubber);
    root.add(joint);
    panel(joint, [0.145, 0.13, 0.07], [0, 0, 0.075], trim, 0.025);
    const boot = new T.Group();
    boot.name = side < 0 ? 'left-foot' : 'right-foot';
    root.add(boot);
    // Rounded toe, raised ankle cuff and a thin sole with a flat forefoot.
    panel(boot, [0.176, 0.044, 0.28], [0, -0.062, 0.042], rubber, 0.014);
    panel(boot, [0.17, 0.049, 0.091], [0, -0.048, 0.191], rubber, 0.017).rotation.x = -0.35;
    panel(boot, [0.159, 0.088, 0.302], [0, -0.007, 0.066], ivory, 0.03);
    panel(boot, [0.166, 0.14, 0.157], [0, 0.035, -0.002], suit, 0.035);
    cuff(boot, 0.082, 0.09, 0.056, trim);
    panel(boot, [0.167, 0.035, 0.083], [0, 0.041, 0.087], trim, 0.012).rotation.x = 0.32;
    panel(boot, [0.108, 0.027, 0.028], [0, 0.012, -0.084], ivory, 0.009);
    legs.push({ upper, lower, joint, contact: boot });
    const upperArm = segment(root, 0.405, 0.086, suit),
      forearm = segment(root, 0.405, 0.073, rubber);
    const cap = new T.Mesh(new T.SphereGeometry(0.094, 12, 8), trim);
    cap.position.y = 0.054;
    cap.scale.set(1, 1.34, 1);
    upperArm.add(cap);
    cuff(upperArm, 0.185, 0.087, 0.045, ivory);
    cuff(upperArm, 0.235, 0.081, 0.025, trim);
    cuff(forearm, 0.205, 0.069, 0.12, suit);
    cuff(forearm, 0.291, 0.062, 0.043, trim);
    cuff(forearm, 0.339, 0.058, 0.022, ivory);
    const elbow = new T.Mesh(new T.IcosahedronGeometry(0.071, 1), suit);
    root.add(elbow);
    const glove = new T.Group();
    glove.name = side < 0 ? 'left-hand' : 'right-hand';
    root.add(glove);
    panel(glove, [0.145, 0.12, 0.17], [0, 0, 0.015], rubber, 0.035);
    panel(glove, [0.12, 0.035, 0.12], [0, 0.06, 0.015], ivory, 0.012);
    arms.push({ upper: upperArm, lower: forearm, joint: elbow, contact: glove });
  }
  for (const part of [vest, head]) combinePanels(part, fabric);
  for (const limb of [...legs, ...arms]) {
    for (const part of [limb.upper, limb.lower, limb.joint, limb.contact])
      combinePanels(part, fabric);
  }
  const pose = createRiderPose();
  const rig: RiderRig = {
    root,
    body,
    head,
    legs,
    arms,
    pose,
    update(r, dt, grips, deckFeet, idle) {
      stepRiderPose(pose, r, dt);
      // Sit the hips over the saddle and reach forward from the waist.
      const forward = pose.forward + 0.19 - (idle?.rise ?? 0);
      const hipHeight = 1.2 - pose.compression;
      const hipDepth = -0.534 - Math.max(0, pose.forward - 0.12) * 0.12 - r.lean * 0.12;
      body.position.set(pose.lean + (idle?.side ?? 0), hipHeight, hipDepth);
      body.rotation.set(
        forward,
        r.steer * 0.12 + (idle?.twist ?? 0),
        -pose.lean * 0.9 - r.roll * 0.2 - (idle?.side ?? 0) * 0.5,
      );
      const recovery = r.recovery;
      const detached = recovery.phase !== 'riding';
      const mount =
        recovery.phase === 'remounting' ? T.MathUtils.smoothstep(recovery.elapsed / 1.35, 0, 1) : 0;
      if (detached) {
        const falling = recovery.phase === 'falling';
        const settle = falling ? T.MathUtils.smoothstep(recovery.elapsed, 0, 0.7) : 1;
        body.position.set(
          0,
          T.MathUtils.lerp(1.02, 0.16, settle) * (1 - mount) + hipHeight * mount,
          hipDepth * mount,
        );
        body.rotation.set(
          1.1 * settle * (1 - mount) + forward * mount,
          0,
          falling ? Math.sin(recovery.elapsed * 7) * 0.25 : 0,
        );
      }
      const feet = [-1, 1].map((side, i) => {
        const extension = detached ? 0 : Math.max(0, r.body.foot * side);
        const { ankle, rotation } = ridingFoot(side, pose.compression, extension);
        legs[i].contact.rotation.copy(rotation);
        if (!detached) return ankle;
        const swim = new T.Vector3(
          side * 0.28,
          -0.15 + Math.sin(recovery.elapsed * 8 + side) * 0.12,
          -0.85,
        );
        const target = deckFeet
          ? deckFeet[i].clone().sub(solePivot.clone().applyEuler(rotation))
          : ankle;
        return swim.lerp(target, mount);
      });
      const handTarget = (i: number) => {
        if (!detached) {
          const away = idle?.hands[i];
          return away?.amount
            ? grips[i].clone().lerp(new T.Vector3(away.x, away.y, away.z), away.amount)
            : grips[i];
        }
        const side = i === 0 ? -1 : 1;
        const swim = new T.Vector3(
          side * (0.48 + Math.sin(recovery.elapsed * 5 + side) * 0.08),
          0.14,
          0.65,
        );
        return swim.lerp(grips[i], recovery.phase === 'remounting' ? Math.min(1, mount * 2.5) : 0);
      };
      fitRootToContacts(
        body.position,
        [-1, 1].flatMap((side, i) => [
          {
            offset: hipAnchor(side).applyEuler(body.rotation),
            target: feet[i],
            reach: thighLength + shinLength - 0.003,
          },
          {
            offset: shoulderAnchor(side).applyEuler(body.rotation),
            target: handTarget(i),
            reach: 0.81 - 0.003,
          },
        ]),
      );
      body.updateMatrix();
      head.rotation.set(
        -forward * 0.52 + (idle?.headPitch ?? 0),
        idle?.headYaw ?? 0,
        -body.rotation.z * 0.35 + (idle?.headRoll ?? 0),
        'YXZ',
      );
      for (let i = 0; i < 2; i++) {
        const side = i === 0 ? -1 : 1,
          leg = legs[i],
          arm = arms[i];
        const hip = hipAnchor(side).applyMatrix4(body.matrix),
          foot = feet[i];
        const knee = solveJoint(
          hip,
          foot,
          thighLength,
          shinLength,
          new T.Vector3(side * 0.55, 0.55, 0.18),
        );
        placeBone(leg.upper, hip, knee);
        placeBone(leg.lower, knee, foot);
        leg.joint.position.copy(knee);
        leg.contact.position.copy(foot);
        const shoulder = shoulderAnchor(side).applyMatrix4(body.matrix),
          hand = handTarget(i);
        const elbow = solveJoint(
          shoulder,
          hand,
          0.405,
          0.405,
          new T.Vector3(side * 0.74, 0.94, -0.27),
        );
        placeBone(arm.upper, shoulder, elbow);
        placeBone(arm.lower, elbow, hand);
        arm.joint.position.copy(elbow);
        arm.contact.position.copy(hand);
        arm.contact.rotation.y = r.steer * 0.24;
      }
    },
  };
  return rig;
}
