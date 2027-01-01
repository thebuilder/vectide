import { expect, it } from 'vitest';
import { createRacer } from '../src/game/physics';
import { AdaptiveResolution } from '../src/game/resolution';
import { CameraShake } from '../src/game/ride-camera';
import { TRACKS } from '../src/game/tracks';
import { createWaterMaterial, updateFlightShadows } from '../src/game/water-material';
import { waterHeight } from '../src/game/water';

it('drops antialiasing, then resolution, only after sustained slow frames', () => {
  const resolution = new AdaptiveResolution(1.5);
  expect([30, 30, 60, 30, 30].some((fps) => resolution.sample(fps))).toBe(false);
  expect(resolution.sample(30)).toBe(true);
  expect(resolution).toMatchObject({ samples: 0, value: 1.5 });
  expect([30, 30, 30].map((fps) => resolution.sample(fps))).toEqual([false, false, true]);
  expect(resolution.value).toBeCloseTo(1.2);
  for (let i = 0; i < 40; i++) resolution.sample(20);
  expect(resolution.value).toBe(0.75);
  expect(resolution.sample(20)).toBe(false);
});
it('settles camera shake within a second and disables it for reduced motion', () => {
  const shake = new CameraShake();
  shake.hit(5);
  const { x, y } = shake.update(1 / 60, false);
  expect(Math.hypot(x, y)).toBeGreaterThan(0.01);
  expect(Math.hypot(x, y)).toBeLessThan(0.6);
  for (let i = 0; i < 60; i++) shake.update(1 / 60, false);
  expect(Math.hypot(shake.offset.x, shake.offset.y)).toBeLessThan(0.001);
  shake.hit(1);
  shake.update(1 / 60, true);
  expect(Math.hypot(shake.offset.x, shake.offset.y)).toBe(0);
});
it('shadows airborne craft and marks touchdown only for the local rider with a stunt armed', () => {
  const track = TRACKS[0],
    material = createWaterMaterial(track),
    racers = [0, 1, 2].map((id) => createRacer(track, id));
  for (const r of racers.slice(0, 2)) {
    Object.assign(r, { wet: 0, y: waterHeight(r.x, r.z, 2, track) + 3 });
    r.body.airtime = 1;
  }
  const { uShadowCount, uLanding, uLandingColor } = material.uniforms;
  updateFlightShadows(material, racers, racers[0], track, 2);
  expect(uShadowCount.value).toBe(2);
  expect(uLanding.value.w).toBe(0);
  racers[0].air.armed = true;
  updateFlightShadows(material, racers, racers[0], track, 2);
  expect(uLanding.value.w).toBe(1);
  // It lights up green only when letting go now lands level.
  Object.assign(racers[0], { pitch: 0 });
  const ring = (pitch: number) => {
    Object.assign(racers[0].air, { auto: false, pitch });
    updateFlightShadows(material, racers, racers[0], track, 2);
    return uLandingColor.value;
  };
  const level = ring(2 * Math.PI);
  expect(level.y).toBeGreaterThan(level.x * 2);
  const lit = level.w,
    inverted = ring(Math.PI);
  expect(inverted.w).toBeLessThan(lit);
  expect(inverted.y).toBeLessThan(inverted.x * 2);
  material.dispose();
});
