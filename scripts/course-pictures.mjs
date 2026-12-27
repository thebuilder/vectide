/**
 * Takes the pictures on the course cards. Each course is photographed twice from the same camera:
 * as it looks, and as the outlines of its models. Needs `npm run dev` on port 5173.
 *
 *   node scripts/course-pictures.mjs [folder] [course ...]
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';

const [folder = 'public/courses', ...only] = process.argv.slice(2);
const WIDTH = 640,
  HEIGHT = 400;

/**
 * at: x, z and heading in degrees. seconds: how long to ride before the shutter opens. camera and
 * look: meters ahead of the rider, above the sea, and to the side.
 */
const SHOTS = {
  palms: {
    track: 0,
    at: [30, -134, 80],
    seconds: 1.2,
    camera: [-9, 1.8, -2.6],
    look: [30, 3.4, -5.5],
    fov: 45,
  },
  harbor: {
    track: 1,
    at: [0, 44, 180],
    seconds: 1.2,
    camera: [-9, 1.7, -3],
    look: [30, 11, -2],
    fov: 58,
  },
  storm: {
    track: 2,
    at: [-112, -55, 0],
    seconds: 2,
    camera: [-9, 1.8, -2.6],
    look: [30, 6, -8],
    fov: 48,
  },
  spillway: {
    track: 3,
    at: [0, -225, 180],
    seconds: 2.1,
    camera: [-14, 4, -3],
    look: [60, 15, -7],
    fov: 38,
  },
};

const browser = await chromium.launch({ channel: 'chromium' });
const page = await browser.newPage({ viewport: { width: WIDTH * 2, height: HEIGHT * 2 } });
page.on('pageerror', (error) => console.error(error.message));
await page.route('**/src/main.ts*', async (route) => {
  const response = await route.fetch();
  await route.fulfill({ response, body: (await response.text()) + '\nwindow.__engine = engine;' });
});
await page.goto(process.env.GAME_URL ?? 'http://127.0.0.1:5173/');
await page.locator('#title-gate').click();
mkdirSync(folder, { recursive: true });

for (const [name, shot] of Object.entries(SHOTS)) {
  if (only.length && !only.includes(name)) continue;
  const pictures = await page.evaluate(
    async ({ shot, width, height }) => {
      const T = await import('/node_modules/.vite/deps/three.js').catch(() => import('/@id/three'));
      const { drawingSteps } = await import('/src/game/intro.ts');
      const { finish } = await import('/src/game/steps.ts');
      const engine = window.__engine,
        { camera, composer, renderer, scene } = engine;
      engine.selectTrack(shot.track);
      engine.start('trial');
      cancelAnimationFrame(engine.frameId);
      Object.assign(engine, { state: 'racing', countdown: 0 });
      const rider = engine.player,
        yaw = (shot.at[2] * Math.PI) / 180,
        [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
      Object.assign(rider, { x: shot.at[0], z: shot.at[1], yaw, vx: sin * 25, vz: cos * 25 });
      const input = { throttle: 1, brake: 0, steer: 0, lean: 0, ...shot.input };
      engine.input = () => input;
      // Ride without drawing, so the wake and the showpieces are where they belong.
      const render = composer.render,
        request = window.requestAnimationFrame;
      composer.render = () => {};
      window.requestAnimationFrame = () => 0;
      let now = performance.now();
      const frames = Math.round(shot.seconds * 60);
      for (let i = 0; i < frames; i++) engine.frame((now += 1000 / 60));
      composer.render = render;
      const place = ([ahead, up, right]) => {
        const [s, c] = [Math.sin(rider.yaw), Math.cos(rider.yaw)];
        return [rider.x + s * ahead - c * right, up, rider.z + c * ahead + s * right];
      };
      camera.position.set(...place(shot.camera));
      camera.fov = shot.fov;
      camera.updateProjectionMatrix();
      camera.lookAt(...place(shot.look));
      camera.updateMatrixWorld();

      for (const gate of engine.world.gates) gate.getObjectByName('next').visible = false;

      const canvas = () => Object.assign(document.createElement('canvas'), { width, height });
      const picture = canvas();
      composer.render();
      picture.getContext('2d').drawImage(renderer.domElement, 0, 0, width, height);

      // The same view as outlines, with everything solid still hiding what is behind it.
      const { geometry } = finish(drawingSteps(scene, []));
      const wire = new T.LineSegments(
        geometry,
        new T.ShaderMaterial({
          transparent: true,
          vertexShader:
            'varying float vFar;void main(){vec4 p=viewMatrix*vec4(position,1.);vFar=-p.z;gl_Position=projectionMatrix*p;gl_Position.z-=.0015*gl_Position.w;}',
          fragmentShader:
            'varying float vFar;void main(){gl_FragColor=vec4(vec3(1.),1.-.8*smoothstep(20.,420.,vFar));}',
        }),
      );
      wire.frustumCulled = false;
      const water = engine.world.waterMaterial.uniforms.uIntro;
      water.value = 0.2;
      const hidden = [];
      scene.traverse((o) => {
        if (!o.visible || !(o.isMesh || o.isPoints || o.isLine || o.isSprite)) return;
        if (o.material === engine.world.waterMaterial) return;
        if (o.material.isMeshStandardMaterial) {
          hidden.push([o, o.material]);
          o.material = new T.MeshBasicMaterial({ color: 0x000000, side: o.material.side });
        } else {
          hidden.push([o]);
          o.visible = false;
        }
      });
      scene.add(wire);
      const background = scene.background;
      scene.background = new T.Color(0);
      const target = renderer.getRenderTarget();
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
      const lines = canvas(),
        pen = lines.getContext('2d');
      // Thicken the hairlines, so they survive at the size of a card.
      pen.globalCompositeOperation = 'lighten';
      for (const [x, y] of [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
      ])
        pen.drawImage(renderer.domElement, x, y, width, height);
      renderer.setRenderTarget(target);
      scene.background = background;
      wire.removeFromParent();
      for (const [o, material] of hidden) material ? (o.material = material) : (o.visible = true);
      water.value = 1;
      window.requestAnimationFrame = request;
      // Gray lines take the color of the course on a dark ground.
      pen.globalCompositeOperation = 'saturation';
      pen.fillStyle = '#888';
      pen.fillRect(0, 0, width, height);
      pen.globalCompositeOperation = 'multiply';
      pen.fillStyle = engine.track.accent;
      pen.fillRect(0, 0, width, height);
      pen.globalCompositeOperation = 'lighten';
      pen.fillStyle = '#061219';
      pen.fillRect(0, 0, width, height);
      return [picture, lines].map((c) => c.toDataURL('image/webp', 0.82).split(',')[1]);
    },
    { shot, width: WIDTH, height: HEIGHT },
  );
  for (const [i, suffix] of ['', '-lines'].entries()) {
    const data = Buffer.from(pictures[i], 'base64');
    writeFileSync(`${folder}/${name}${suffix}.webp`, data);
    console.log(`${name}${suffix}.webp`, `${Math.round(data.length / 1024)} KB`);
  }
}
await browser.close();
