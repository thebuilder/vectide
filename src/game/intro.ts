import * as T from 'three';
import { finish, type Steps } from './steps';
import type { World } from './visuals';

/**
 * Shared by every scan, because a compiled shader keeps the uniforms it was built with. Instanced
 * plants use them to grow as the scan passes.
 */
export const scan = {
  uIntroEnabled: { value: 0 },
  uIntroRadius: { value: 0 },
  uIntroOrigin: { value: new T.Vector3(-180, -40, 140) },
};
const variants = new WeakMap<
  T.Material,
  Record<'plain' | 'scanned', Pick<T.Material, 'onBeforeCompile' | 'customProgramCacheKey'>>
>();
/**
 * Switch a material between its own shader and one that the scan can hide. The renderer keeps both
 * programs once they are compiled, so switching back and forth costs nothing.
 */
export function setScanned(material: T.Material, scanned: boolean) {
  let pair = variants.get(material);
  if (!pair) {
    const compile = material.onBeforeCompile,
      key = material.customProgramCacheKey.call(material);
    pair = {
      plain: {
        onBeforeCompile(shader, renderer) {
          compile.call(material, shader, renderer);
          // The last variant compiled provides the uniforms for both.
          Object.assign(shader.uniforms, scan);
        },
        customProgramCacheKey: () => key,
      },
      scanned: {
        onBeforeCompile(shader, renderer) {
          compile.call(material, shader, renderer);
          Object.assign(shader.uniforms, scan);
          shader.vertexShader =
            'varying vec3 vIntroWorld;\n' +
            shader.vertexShader.replace(
              '#include <project_vertex>',
              '#include <project_vertex>\nvIntroWorld=(modelMatrix*vec4(transformed,1.)).xyz;',
            );
          shader.fragmentShader =
            'varying vec3 vIntroWorld;uniform float uIntroEnabled;uniform float uIntroRadius;uniform vec3 uIntroOrigin;\n' +
            shader.fragmentShader.replace(
              '#include <clipping_planes_fragment>',
              '#include <clipping_planes_fragment>\nfloat scanDistance=distance(vIntroWorld,uIntroOrigin)+0.;float coverage=1.-smoothstep(uIntroRadius-280.,uIntroRadius-80.,scanDistance);float dither=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));if(uIntroEnabled>.5&&coverage<dither)discard;',
            );
        },
        customProgramCacheKey: () => 'vectide-intro:' + key,
      },
    };
    variants.set(material, pair);
  }
  Object.assign(material, pair[scanned ? 'scanned' : 'plain']);
  material.needsUpdate = true;
}

/** Every edge of some scenery as one batch of lines, with the materials that fill in behind it. */
export interface Drawing {
  geometry: T.BufferGeometry;
  materials: Set<T.Material>;
  /** Radius at which the scan has passed everything. */
  reach: number;
  moving: { mesh: T.Mesh; local: T.BufferAttribute; offset: number }[];
}
/** Merged scenery in runs of triangles. Where a run ends, one model shows a line or two too many. */
function* pieces(geometry: T.BufferGeometry, size = 3000) {
  const position = geometry.getAttribute('position');
  if (geometry.index || !(position instanceof T.BufferAttribute) || position.count <= size) {
    yield geometry;
    return;
  }
  for (let from = 0; from < position.count; from += size)
    yield new T.BufferGeometry().setAttribute(
      'position',
      new T.BufferAttribute(position.array.subarray(from * 3, (from + size) * 3), 3),
    );
}
/** The meshes a scan reveals. Everything else shows from the start. */
export function scannedMeshes(root: T.Object3D, skip: T.Object3D[] = []): T.Mesh[] {
  const meshes: T.Mesh[] = [];
  const collect = (o: T.Object3D) => {
    if (!o.visible || skip.includes(o)) return;
    if (
      o instanceof T.Mesh &&
      !(o instanceof T.InstancedMesh) &&
      o.material instanceof T.MeshStandardMaterial
    )
      meshes.push(o);
    o.children.forEach(collect);
  };
  collect(root);
  return meshes;
}
export function* drawingSteps(
  root: T.Object3D,
  movingRoots: T.Object3D[] = [],
  skip: T.Object3D[] = [],
): Steps<Drawing> {
  root.updateMatrixWorld(true);
  const meshes = scannedMeshes(root, skip);
  const movingMeshes = new Set<T.Object3D>();
  movingRoots.forEach((object) => object.traverse((mesh) => movingMeshes.add(mesh)));
  const bounds = new T.Box3(),
    positions: number[] = [],
    moving: Drawing['moving'] = [],
    materials = new Set<T.Material>(),
    edgeCache = new Map<T.BufferGeometry, T.BufferAttribute[]>(),
    point = new T.Vector3();
  for (const mesh of meshes) {
    yield;
    mesh.geometry.computeBoundingBox();
    if (mesh.geometry.boundingBox)
      bounds.union(mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld));
    materials.add(mesh.material as T.Material);
    let edges = edgeCache.get(mesh.geometry);
    if (!edges) {
      edges = [];
      for (const piece of pieces(mesh.geometry)) {
        edges.push(new T.EdgesGeometry(piece, 25).getAttribute('position') as T.BufferAttribute);
        yield;
      }
      edgeCache.set(mesh.geometry, edges);
    }
    for (const points of edges) {
      if (movingMeshes.has(mesh))
        moving.push({ mesh, local: points.clone(), offset: positions.length / 3 });
      for (let i = 0; i < points.count; i++) {
        point.fromBufferAttribute(points, i).applyMatrix4(mesh.matrixWorld);
        positions.push(point.x, point.y, point.z);
      }
    }
  }
  const geometry = new T.BufferGeometry(),
    origin = scan.uIntroOrigin.value;
  geometry.setAttribute(
    'position',
    new T.Float32BufferAttribute(positions, 3).setUsage(
      moving.length ? T.DynamicDrawUsage : T.StaticDrawUsage,
    ),
  );
  const reach = bounds.isEmpty()
    ? 1400
    : Math.max(bounds.min.distanceTo(origin), bounds.max.distanceTo(origin)) +
      bounds.getSize(new T.Vector3()).length() * 0.3 +
      180;
  return { geometry, materials, reach, moving };
}

const opacity = { value: 0 };
/** One wire material for every scan, so its shader compiles once. */
const wireMaterial = new T.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  blending: T.AdditiveBlending,
  uniforms: { uRadius: scan.uIntroRadius, uOpacity: opacity, uOrigin: scan.uIntroOrigin },
  vertexShader:
    'varying vec3 world;void main(){world=position;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}',
  fragmentShader:
    'varying vec3 world;uniform float uRadius;uniform float uOpacity;uniform vec3 uOrigin;void main(){float d=distance(world,uOrigin);float reveal=1.-smoothstep(uRadius-50.,uRadius+100.,d);float trail=smoothstep(uRadius-380.,uRadius-30.,d);float a=reveal*trail*uOpacity;if(a<.005)discard;gl_FragColor=vec4(.36,.9,.76,a);}',
});
export function createWire(drawing: Drawing) {
  const wire = new T.LineSegments(drawing.geometry, wireMaterial);
  wire.frustumCulled = false;
  return wire;
}

/** Draws the scenery as lines, then fills it in. Moving models keep their live transforms. */
export class ScanIntro {
  private elapsed = 0;
  private point = new T.Vector3();
  private drawing?: Drawing;
  private wire?: T.LineSegments;
  active = true;
  get progress() {
    return Math.min(1, this.elapsed / this.seconds);
  }
  get cageCount() {
    return this.wire ? 1 : 0;
  }
  constructor(
    scene: T.Scene,
    reduced: boolean,
    private world: World,
    movingRoots: T.Object3D[] = [],
    /** A drawing made earlier belongs to its maker and survives the scan. */
    private prepared?: Drawing,
    private seconds = 4.6,
  ) {
    if (reduced) {
      this.active = false;
      return;
    }
    world.waterMaterial.uniforms.uIntro.value = 0;
    this.drawing = prepared ?? finish(drawingSteps(scene, movingRoots));
    this.drawing.materials.forEach((material) => setScanned(material, true));
    scan.uIntroEnabled.value = 1;
    scan.uIntroRadius.value = 0;
    opacity.value = 0;
    this.wire = createWire(this.drawing);
    scene.add(this.wire);
  }
  update(dt: number) {
    if (!this.active || !this.drawing || document.hidden) return;
    // Physics and rider articulation have already run; include every parent transform.
    const { geometry, moving, reach } = this.drawing;
    if (moving.length) {
      const positions = geometry.getAttribute('position') as T.BufferAttribute;
      positions.clearUpdateRanges();
      for (const { mesh, local, offset } of moving) {
        mesh.updateWorldMatrix(true, false);
        for (let i = 0; i < local.count; i++) {
          this.point.fromBufferAttribute(local, i).applyMatrix4(mesh.matrixWorld);
          positions.setXYZ(offset + i, this.point.x, this.point.y, this.point.z);
        }
        positions.addUpdateRange(offset * 3, local.count * 3);
      }
      positions.needsUpdate = true;
    }
    this.elapsed += dt;
    const p = this.progress;
    this.world.waterMaterial.uniforms.uIntro.value = p;
    scan.uIntroRadius.value = T.MathUtils.smoothstep(p, 0.12, 0.88) * reach;
    opacity.value = Math.min(1, p / 0.06) * (1 - T.MathUtils.smoothstep(p, 0.72, 1));
    if (p === 1) this.finish();
  }
  finish() {
    this.active = false;
    this.world.waterMaterial.uniforms.uIntro.value = 1;
    if (!this.drawing) return;
    scan.uIntroEnabled.value = 0;
    this.wire?.removeFromParent();
    this.wire = undefined;
    this.drawing.materials.forEach((material) => setScanned(material, false));
    if (!this.prepared) this.drawing.geometry.dispose();
    this.drawing = undefined;
  }
}
