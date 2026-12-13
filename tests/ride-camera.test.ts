import { expect, it } from 'vitest';
import { RideCamera } from '../src/game/ride-camera';
import { createRacer } from '../src/game/physics';
import { TRACKS } from '../src/game/tracks';

it('opens up the view on long jumps and ignores chop and reduced motion', () => {
  const camera = new RideCamera();
  const rider = createRacer(TRACKS[0], 0);
  rider.vz = 25;
  const cruise = camera.update(1 / 60, rider, false, false);
  rider.wet = 0;
  rider.body.airtime = 0.1;
  expect(camera.update(0.1, rider, false, false)).toEqual(cruise);
  rider.body.airtime = 1;
  const air = camera.update(0.9, rider, false, false);
  expect(air.height).toBeGreaterThan(cruise.height + 1);
  expect(air.distance).toBeGreaterThan(cruise.distance);
  expect(air.fov).toBe(cruise.fov);
  expect(camera.update(1 / 60, rider, false, true).height).toBe(2.9);
  camera.update(1, rider, false, false);
  camera.clear();
  expect(camera.update(0, rider, false, false)).toEqual(cruise);
});

it('compresses briefly on landing, settles, and clears on restart', () => {
  const camera = new RideCamera(),
    r = createRacer(TRACKS[0], 0);
  r.wet = 0;
  r.vy = -12;
  camera.update(1 / 60, r, false, false);
  r.wet = 1;
  const landing = camera.update(1 / 60, r, false, false);
  expect(landing.height).toBeGreaterThan(2.7);
  expect(landing.height).toBeLessThan(2.9);
  expect(camera.update(1, r, false, false).height).toBeCloseTo(2.9, 2);
  camera.clear();
  expect(camera.update(0, r, false, false).height).toBe(2.9);
});
it('eases into the finish and suppresses extra motion with reduced motion', () => {
  const camera = new RideCamera(),
    r = createRacer(TRACKS[0], 0);
  r.vx = 30;
  const start = camera.update(0.01, r, true, false);
  const end = camera.update(2, r, true, false);
  expect(start.yawOffset).toBeLessThan(0.001);
  expect(end.yawOffset).toBe(0.4);
  expect(end.distance).toBeGreaterThan(start.distance);
  const reduced = camera.update(1, r, true, true);
  expect(reduced).toEqual({ yawOffset: 0, distance: 7.2, height: 2.9, fov: 58 });
});

it('widens with actual speed while preserving the scale of the rider and capping boost zoom', () => {
  const camera = new RideCamera();
  const rider = createRacer(TRACKS[0], 0);
  const sample = (speed: number) => {
    rider.vx = speed;
    return camera.update(1 / 60, rider, false, false);
  };
  const still = sample(0),
    fast = sample(26),
    boost = sample(40);
  const span = (view: typeof still) => view.distance * Math.tan((view.fov * Math.PI) / 360);
  expect(fast.fov).toBeGreaterThan(still.fov + 9);
  expect(fast.height).toBeLessThan(still.height);
  expect(span(fast)).toBeCloseTo(span(still), 5);
  expect(span(boost)).toBeCloseTo(span(still), 5);
  expect(boost.fov).toBeGreaterThan(fast.fov);
  expect(sample(80)).toEqual(boost);
});
