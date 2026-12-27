import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { clamp, type Racer } from './physics';
import { landingStrength } from './rider-load';
export interface RiderPose {
  compression: number;
  lean: number;
  forward: number;
  impact: number;
  previousVy: number;
  previousSpeed: number;
  previousWet: number;
}
export function createRiderPose(): RiderPose {
  return {
    compression: 0.1,
    lean: 0,
    forward: 0.12,
    impact: 0,
    previousVy: 0,
    previousSpeed: 0,
    previousWet: 1,
  };
}
/** Hull acceleration drives suspension in the legs; landing impulses decay instead of snapping. */
export function stepRiderPose(p: RiderPose, r: Racer, dt: number): void {
  if (dt <= 0) return;
  const speed = Math.hypot(r.vx, r.vz),
    vertical = clamp((r.vy - p.previousVy) / dt, -18, 24),
    acceleration = clamp((speed - p.previousSpeed) / dt, -20, 26);
  const landing = landingStrength(r, p.previousWet, p.previousVy);
  p.impact = Math.max(landing, p.impact * Math.exp(-dt * 5));
  // Leave travel in the knees on approach. Sink quickly through the first
  // tenth of a second, then stand back up as the hull recovers.
  const compression =
    r.wet === 0
      ? r.vy < -2
        ? 0.14
        : 0.06
      : clamp(0.1 + vertical * 0.008 + speed * 0.0008 + p.impact * 0.38, 0.04, 0.45);
  const lean = r.body.side * 0.78;
  const forward = clamp(
    0.12 +
      acceleration * 0.002 +
      r.pitch * 0.85 -
      r.body.fore * 0.42 +
      (r.wet === 0 ? 0.04 : p.impact * 0.48),
    -0.4,
    0.65,
  );
  // Tuck in behind the bars under water, and stay low until the craft is back in the air.
  const tuck = Math.max(r.air.under, r.air.rising ? 0.7 : 0);
  const target = Math.max(compression, r.body.compression, tuck * 0.45);
  const rate = target > p.compression ? 16 + p.impact * 16 : 16 - p.impact * 9;
  p.compression += (target - p.compression) * (1 - Math.exp(-dt * rate));
  p.lean += (lean - p.lean) * (1 - Math.exp(-dt * 11));
  p.forward +=
    (forward + (0.65 - forward) * tuck - p.forward) * (1 - Math.exp(-dt * (9 + p.impact * 8)));
  p.previousVy = r.vy;
  p.previousSpeed = speed;
  p.previousWet = r.wet;
}
/** Analytic two-bone IK. The pole chooses a natural knee/elbow bend without moving the contact. */
export function solveJoint(
  root: Vector3,
  end: Vector3,
  upper: number,
  lower: number,
  pole: Vector3,
): Vector3 {
  const direction = end.clone().sub(root),
    distance = clamp(direction.length(), 0.001, upper + lower - 0.0001);
  direction.normalize();
  const along = (upper * upper - lower * lower + distance * distance) / (2 * distance);
  const bend = pole.clone().sub(root);
  bend.addScaledVector(direction, -bend.dot(direction));
  if (bend.lengthSq() < 0.00001) bend.set(0, 0, 1).addScaledVector(direction, -direction.z);
  bend.normalize();
  return root
    .clone()
    .addScaledVector(direction, along)
    .addScaledVector(bend, Math.sqrt(Math.max(0, upper * upper - along * along)));
}

export interface ContactConstraint {
  offset: Vector3;
  target: Vector3;
  reach: number;
}

/** Point the limb toward its joint while keeping protective panels facing forward. */
export function boneOrientation(a: Vector3, b: Vector3, front = new Vector3(0, 0, 1)): Quaternion {
  const y = b.clone().sub(a).normalize();
  const z = front.clone().addScaledVector(y, -front.dot(y));
  if (z.lengthSq() < 0.00001) z.set(0, 1, 0).addScaledVector(y, -y.y);
  z.normalize();
  const x = y.clone().cross(z).normalize();
  z.copy(x).cross(y).normalize();
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, z));
}
/** Keep the torso inside the reach of all four limbs before solving the individual joints. */
export function fitRootToContacts(root: Vector3, contacts: ContactConstraint[]): void {
  const delta = new Vector3();
  for (let iteration = 0; iteration < 32; iteration++) {
    let correction = 0;
    for (const contact of contacts) {
      delta.copy(root).add(contact.offset).sub(contact.target);
      const distance = delta.length();
      const excess = distance - contact.reach;
      if (excess > 0) {
        root.addScaledVector(delta, -excess / distance);
        correction = Math.max(correction, excess);
      }
    }
    if (correction < 0.000001) break;
  }
}

export const thighLength = 0.49,
  shinLength = 0.48;
export const vestScale = new Vector3(0.88, 1.18, 0.9);
export const hipAnchor = (side: number) => new Vector3(side * 0.17, 0, 0).multiply(vestScale);
export const shoulderAnchor = (side: number) =>
  new Vector3(side * 0.29, 0.535, 0).multiply(vestScale);

// The boot rolls about the ball of the foot on the grip pad. The ankle is
// the end of the shin, so it must move with the heel before solving the knee.
export const solePivot = new Vector3(0, -0.084, 0.165);
export function deckContact(side: number) {
  return new Vector3(side * 0.431, 0.271, -0.324);
}

export function ridingFoot(side: number, compression: number, extension: number) {
  const pitch = clamp((compression - 0.04) * 1.5, 0, 0.42) + extension * 0.26;
  const rotation = new Euler(pitch, side * (0.105 + extension * 0.36), 0, 'YXZ');
  const ankle = deckContact(side).sub(solePivot.clone().applyEuler(rotation));
  ankle.x += side * extension * 0.41;
  ankle.y -= extension * 0.67;
  ankle.z -= extension * 0.19;
  return { ankle, rotation };
}
