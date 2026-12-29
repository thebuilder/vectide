import * as T from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { ORCA_SCALE, OrcaPod, type Orca, type OrcaKind } from './orca-pod';
import type { Racer } from './physics';
import { VoxelSpray } from './spray';
import type { Track } from './tracks';
import { waterHeight, type WaterProfile } from './water';
import type { Whitewater } from './whitewater';

/** When the blowhole is out of the water, and the back after it, in seconds of the clip. */
const BLOWS = 1.55,
  BACK = [1.35, 2.75],
  BREATH = 4.033,
  /** When a leaping orca comes out, and when it falls back in. */
  OUT = 1.45,
  IN = 2.95;

interface Body {
  model: T.Object3D;
  mixer: T.AnimationMixer;
  surface: T.AnimationAction;
  breach: T.AnimationAction;
  head: T.Object3D;
}
/** Black animals on black water, so the aurora catches the edge of the body. */
function createSkin(map: T.Texture) {
  const material = new T.MeshStandardMaterial({ map, roughness: 0.34 });
  material.addEventListener('dispose', () => map.dispose());
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      float edge=pow(1.-abs(dot(normal,normalize(vViewPosition))),2.2);
      totalEmissiveRadiance+=vec3(.07,.34,.32)*edge*smoothstep(-.35,.5,(vec4(normal,0.)*viewMatrix).y);`,
    );
  };
  return material;
}
async function loadBodies(kinds: OrcaKind[]): Promise<Body[]> {
  const [{ GLTFLoader }, { clone }] = await Promise.all([
    import('three/addons/loaders/GLTFLoader.js'),
    import('three/addons/utils/SkeletonUtils.js'),
  ]);
  const loader = new GLTFLoader(),
    files = new Map<OrcaKind, Promise<GLTF>>();
  for (const kind of kinds)
    if (!files.has(kind)) files.set(kind, loader.loadAsync(`/models/orca-${kind}.glb`));
  return Promise.all(
    kinds.map(async (kind) => {
      const { scene, animations } = await files.get(kind)!,
        model = clone(scene),
        mixer = new T.AnimationMixer(model),
        action = (name: string) => mixer.clipAction(T.AnimationClip.findByName(animations, name)!);
      model.traverse((o) => {
        if (!(o instanceof T.Mesh)) return;
        // The same settings as the stand-in, so it draws with a shader that is ready.
        o.material = createSkin((o.material as T.MeshStandardMaterial).map!);
        // The bones carry the body far from where the mesh thinks it is.
        o.frustumCulled = false;
      });
      model.scale.setScalar(ORCA_SCALE);
      model.visible = false;
      const breach = action('Breach').setLoop(T.LoopOnce, 1);
      breach.clampWhenFinished = true;
      return {
        model,
        mixer,
        surface: action('Surface'),
        breach,
        head: model.getObjectByName('head')!,
      };
    }),
  );
}
/** One bone and one hidden triangle with an orca's skin. The course gets its shader ready with it. */
function createStandIn(skin: T.MeshStandardMaterial) {
  const geometry = new T.BufferGeometry();
  for (const [name, size] of [
    ['position', 3],
    ['normal', 3],
    ['uv', 2],
    ['skinIndex', 4],
    ['skinWeight', 4],
  ] as const)
    geometry.setAttribute(name, new T.BufferAttribute(new Float32Array(size * 3), size));
  const mesh = new T.SkinnedMesh(geometry, skin),
    bone = new T.Bone();
  mesh.add(bone);
  mesh.bind(new T.Skeleton([bone]));
  mesh.position.y = -50;
  return mesh;
}

/**
 * The orca pod of Ice Floes. The animals are a detailed model made elsewhere, see
 * `scripts/orcas.mjs`, and load once the course is on screen.
 */
export function createOrcas(track: Track, whitewater?: Whitewater, load = loadBodies) {
  const group = new T.Group(),
    pod = new OrcaPod(track),
    spray = new VoxelSpray(900),
    white = new T.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  white.colorSpace = T.SRGBColorSpace;
  white.needsUpdate = true;
  group.name = 'orcas';
  spray.object.name = 'orca-water';
  group.add(createStandIn(createSkin(white)));
  let bodies: Body[] | undefined,
    loading = false,
    previous = 0;
  const seen = pod.animals.map(() => 0);
  const at = new T.Vector3();
  return {
    group,
    waterEffects: spray.object,
    pod,
    onSound: undefined as ((sound: 'blow' | 'crash', x: number, z: number) => void) | undefined,
    update(
      time: number,
      player: Racer,
      racers: readonly Racer[] = [player],
      water: WaterProfile = track,
      calm = false,
    ) {
      if (!loading) {
        loading = true;
        void load(pod.animals.map((a) => a.kind)).then(
          (loaded) => {
            bodies = loaded;
            group.add(...loaded.map((b) => b.model));
          },
          // The course is complete without them.
          () => {},
        );
      }
      const dt = Math.min(Math.max(time - previous, 0), 0.1);
      if (time < previous) spray.clear();
      previous = time;
      pod.update(time, player, racers, calm);
      pod.animals.forEach((a, i) => {
        whitewater?.swimmers[i].setW(0);
        const body = bodies?.[i];
        if (!body) return;
        body.model.visible = a.visible;
        if (!a.visible) {
          seen[i] = 0;
          return;
        }
        const sea = waterHeight(a.x, a.z, time, water);
        body.model.position.set(a.x, sea - a.sink, a.z);
        // The body lies along the swell.
        const [fx, fz] = [Math.sin(a.yaw) * 3, Math.cos(a.yaw) * 3],
          slope =
            waterHeight(a.x + fx, a.z + fz, time, water) -
            waterHeight(a.x - fx, a.z - fz, time, water);
        body.model.rotation.set(-Math.atan2(slope, 6), a.yaw, 0, 'YXZ');
        if (a.leap === undefined) this.breathe(a, i, body, sea);
        else this.leap(a, i, body, sea);
      });
      spray.update(dt, [], track, time, water);
    },
    breathe(a: Orca, i: number, body: Body, sea: number) {
      const at0 = (pod.age + a.breath) % BREATH;
      body.breach.stop();
      body.surface.play();
      body.surface.time = at0;
      body.mixer.update(0);
      const up = a.sink < 0.5,
        size = a.kind === 'calf' ? 0.7 : 1.3,
        rise = T.MathUtils.smoothstep(at0, BACK[0], BACK[0] + 0.3),
        fall = 1 - T.MathUtils.smoothstep(at0, BACK[1] - 0.5, BACK[1]);
      if (up) whitewater?.swimmers[i].set(a.x, a.z, a.yaw, size * rise * fall);
      if (up && at0 >= BLOWS && seen[i] < BLOWS && seen[i] > 0) {
        body.model.updateMatrixWorld(true);
        body.head.getWorldPosition(at);
        spray.blow(at.x, sea + 0.4, at.z, Math.sin(a.yaw) * 5, Math.cos(a.yaw) * 5, size * 2.4);
        this.onSound?.('blow', a.x, a.z);
      }
      seen[i] = at0;
    },
    leap(a: Orca, i: number, body: Body, sea: number) {
      const age = a.leap!,
        [fx, fz] = [Math.sin(a.yaw), Math.cos(a.yaw)];
      body.surface.stop();
      body.breach.play();
      body.breach.time = Math.min(age, 5);
      body.mixer.update(0);
      const passes = (moment: number) => age >= moment && seen[i] < moment;
      if (passes(OUT)) {
        spray.splash(a.x - fx * 2, sea, a.z - fz * 2, fx * 4, fz * 4, 3);
        whitewater?.add(a.x - fx * 2, a.z - fz * 2, 3);
      }
      if (passes(IN)) {
        spray.splash(a.x + fx * 3, sea, a.z + fz * 3, fx * 4, fz * 4, 5, true);
        whitewater?.add(a.x + fx * 3, a.z + fz * 3, 5);
        this.onSound?.('crash', a.x, a.z);
      }
      seen[i] = age;
    },
  };
}
