import * as T from 'three';
import type { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { drawingSteps } from '../src/game/intro';
import type { Racer } from '../src/game/physics';
import { finish } from '../src/game/steps';
import { TRACKS, type Track } from '../src/game/tracks';
import type { World } from '../src/game/visuals';
import { COURSE_SHOTS } from './course-shots';

/** Runs in the page of the game. `course-pictures.mjs` calls it. */

/** The same shape as a card, so nothing is cut off. */
const WIDTH = 648,
  HEIGHT = 432,
  /** Behind the outlines, the same as the card itself. */
  GROUND = '#061219';

/** The parts of the game engine the camera needs, private ones included. */
interface Studio {
  camera: T.PerspectiveCamera;
  composer: EffectComposer;
  renderer: T.WebGLRenderer;
  scene: T.Scene;
  world: World;
  track: Track;
  player: Racer;
  frameId: number;
  previous: number;
  state: string;
  countdown: number;
  input: () => { throttle: number; brake: number; steer: number; lean: number };
  selectTrack(index: number): void;
  start(mode: 'trial'): void;
  frame(now: number): void;
}

/** Ids of all courses. Fails on a course without a shot, so none is forgotten. */
export function courseIds() {
  const missing = TRACKS.filter(({ id }) => !COURSE_SHOTS[id]).map(({ id }) => id);
  if (missing.length) throw new Error(`Add ${missing.join(', ')} to scripts/course-shots.ts`);
  return TRACKS.map(({ id }) => id);
}

/** The course as it looks and as outlines, from the same camera. Both are WebP data URLs. */
export function photograph(engine: Studio, id: string): { photo: string; lines: string } {
  ride(engine, id);
  aim(engine, id);
  for (const gate of engine.world.gates) gate.getObjectByName('next')!.visible = false;
  // The aurora paints a strip of itself in each frame, and needs two rounds to fade in.
  for (let i = 0; i < 17; i++) engine.composer.render();
  const photo = sheet();
  photo.drawImage(engine.renderer.domElement, 0, 0, WIDTH, HEIGHT);
  const lines = outlines(engine);
  return { photo: develop(photo), lines: develop(lines) };
}
const sheet = () =>
  Object.assign(document.createElement('canvas'), { width: WIDTH, height: HEIGHT }).getContext(
    '2d',
  )!;
const develop = (pen: CanvasRenderingContext2D) => pen.canvas.toDataURL('image/webp', 0.82);

/** Rides for a while without drawing, so the wake and the showpieces are where they belong. */
function ride(engine: Studio, id: string) {
  const { at, seconds, gate = 0 } = COURSE_SHOTS[id],
    yaw = T.MathUtils.degToRad(at[2]);
  engine.selectTrack(TRACKS.findIndex((track) => track.id === id));
  engine.start('trial');
  cancelAnimationFrame(engine.frameId);
  Object.assign(engine, { state: 'racing', countdown: 0, previous: 0 });
  Object.assign(engine.player, {
    x: at[0],
    z: at[1],
    yaw,
    nextGate: gate,
    vx: Math.sin(yaw) * 25,
    vz: Math.cos(yaw) * 25,
  });
  engine.input = () => ({ throttle: 1, brake: 0, steer: 0, lean: 0 });
  const { render } = engine.composer;
  engine.composer.render = () => {};
  // The page stays on this frame. It is closed after one course.
  window.requestAnimationFrame = () => 0;
  for (let i = 1; i <= Math.round(seconds * 60); i++) engine.frame(1000 + (i * 1000) / 60);
  engine.composer.render = render;
}

function aim({ camera, player }: Studio, id: string) {
  const { camera: from, look, fov } = COURSE_SHOTS[id],
    [sin, cos] = [Math.sin(player.yaw), Math.cos(player.yaw)];
  const place = ([ahead, up, side]: [number, number, number]) =>
    new T.Vector3(player.x + sin * ahead - cos * side, up, player.z + cos * ahead + sin * side);
  camera.position.copy(place(from));
  camera.fov = fov;
  camera.updateProjectionMatrix();
  camera.lookAt(place(look));
  camera.updateMatrixWorld();
}

/** The same view as lines in the color of the course. Solid things still hide what is behind. */
function outlines({ scene, camera, renderer, world, track }: Studio) {
  const wire = new T.LineSegments(
    finish(drawingSteps(scene)).geometry,
    new T.ShaderMaterial({
      transparent: true,
      vertexShader: `
        varying float vFar;
        void main() {
          vec4 p = viewMatrix*vec4(position,1.);
          vFar = -p.z;
          gl_Position = projectionMatrix*p;
          // In front of the faces they belong to.
          gl_Position.z -= .0015*gl_Position.w;
        }`,
      fragmentShader: `
        varying float vFar;
        void main() { gl_FragColor = vec4(vec3(1.),1.-.8*smoothstep(20.,420.,vFar)); }`,
    }),
  );
  wire.frustumCulled = false;
  const solid = new T.MeshBasicMaterial({ color: 0, side: T.DoubleSide });
  scene.traverse((o) => {
    if (!(o instanceof T.Mesh || o instanceof T.Points || o instanceof T.Line)) return;
    if (o.material === world.waterMaterial) return;
    if (o.material instanceof T.MeshStandardMaterial) o.material = solid;
    else o.visible = false;
  });
  scene.add(wire);
  scene.background = new T.Color(0);
  // The water has its own grid, which the course intro uses as well.
  world.waterMaterial.uniforms.uIntro.value = 0.2;
  renderer.setRenderTarget(null);
  renderer.render(scene, camera);

  const pen = sheet();
  const fill = (blend: GlobalCompositeOperation, color: string) => {
    pen.globalCompositeOperation = blend;
    pen.fillStyle = color;
    pen.fillRect(0, 0, WIDTH, HEIGHT);
  };
  // Four copies side by side thicken the hairlines, so they survive at the size of a card.
  pen.globalCompositeOperation = 'lighten';
  for (const x of [0, 1])
    for (const y of [0, 1]) pen.drawImage(renderer.domElement, x, y, WIDTH, HEIGHT);
  fill('saturation', '#888');
  fill('multiply', track.accent);
  fill('lighten', GROUND);
  return pen;
}
