import * as T from 'three';

/** Bends about points along the spine, in pairs of opposite curvature: whole body, tail stock, flukes. */
const BENDS = [
  { curvature: 0.5, root: 0 },
  { curvature: 0.65, root: -0.35 },
  { curvature: 1.5, root: -1.05 },
].flatMap(({ curvature, root }) => [
  { curvature: -curvature, root },
  { curvature, root },
]);
/** Resting angle of the flippers below the horizontal. */
export const FLIPPER_DROOP = 0.55;

/** Shared breach and tail-stroke poses keep the body and fins connected without per-frame geometry work. */
export function addDolphinBend(model: T.Group) {
  const point = new T.Vector3();
  for (const part of model.children) {
    if (!(part instanceof T.Mesh || part instanceof T.Line)) continue;
    part.updateMatrix();
    const inverse = part.matrix.clone().invert();
    const targets = BENDS.map(({ curvature, root }) => {
      const target = part.geometry.clone();
      const position = target.getAttribute('position');
      for (let i = 0; i < position.count; i++) {
        point.fromBufferAttribute(position, i).applyMatrix4(part.matrix);
        // Only the first pair moves the head. The stroke starts behind the dorsal fin.
        if (root < 0 && point.z > root) continue;
        point.z -= root;
        const angle = curvature * point.z;
        const y = point.y;
        point.y = (1 - Math.cos(angle)) / curvature + y * Math.cos(angle);
        point.z = Math.sin(angle) / curvature - y * Math.sin(angle);
        point.z += root;
        point.applyMatrix4(inverse);
        position.setXYZ(i, point.x, point.y, point.z);
      }
      if (part instanceof T.Mesh) target.computeVertexNormals();
      return target;
    });
    part.geometry.morphAttributes.position = targets.map((target) =>
      target.getAttribute('position'),
    );
    if (part instanceof T.Mesh)
      part.geometry.morphAttributes.normal = targets.map((target) => target.getAttribute('normal'));
    part.geometry.computeBoundingBox();
    part.geometry.computeBoundingSphere();
    part.updateMorphTargets();
  }
}

export function poseDolphin(model: T.Group, age: number, duration = 2.5, stroke = age * 7) {
  const phase = Math.min(Math.max(age / duration, 0), 1);
  const swimming = T.MathUtils.smoothstep(age, duration, duration + 0.3);
  const bend =
    (1 - swimming) * (0.85 * Math.cos(phase * Math.PI) - 0.7 * Math.sin(phase * Math.PI));
  // A kick drives the takeoff. While swimming, the flukes trail the stock like the end of a whip.
  const kick = (1 - swimming) * (1 - phase) * 0.6;
  const beat = phase * Math.PI * 2;
  const tail = swimming * Math.sin(stroke) * 0.7 + kick * Math.sin(beat);
  const flukes = swimming * Math.sin(stroke - 1.15) * 0.8 + kick * Math.sin(beat - 0.9);
  const weights = [bend, tail, flukes].flatMap((w) => [Math.max(0, -w), Math.max(0, w)]);
  const flare = (1 - swimming) * Math.sin(phase * Math.PI);
  for (const part of model.children) {
    if (!(part instanceof T.Mesh || part instanceof T.Line)) continue;
    // Line.copy does not copy morph weights, so cloned mouths initialize them once.
    if (!part.morphTargetInfluences) part.updateMorphTargets();
    weights.forEach((weight, i) => (part.morphTargetInfluences![i] = weight));
    const side = part.name === 'flipper-left' ? 1 : part.name === 'flipper-right' ? -1 : 0;
    // Flippers trim a little with each stroke and spread through the arc of a breach.
    if (side)
      part.rotation.z = -side * (FLIPPER_DROOP - flare * 0.34 + swimming * Math.cos(stroke) * 0.09);
  }
}
