import { expect, it } from 'vitest';
import * as T from 'three';
import { drawingSteps, setScanned } from '../src/game/intro';
import { finish } from '../src/game/steps';
import { TRACKS } from '../src/game/tracks';
import { createWorld, worldSteps } from '../src/game/visuals';

const shape = (group: T.Group) => {
  const parts: string[] = [];
  group.traverse((o) => {
    const { geometry } = o as T.Mesh;
    parts.push(`${o.type} ${o.name} ${geometry?.getAttribute('position')?.count ?? ''}`);
  });
  return parts;
};

it.each(TRACKS.map((track) => [track.name, track] as const))(
  'builds %s in slices the same as in one go, with many places to pause',
  (_, track) => {
    const steps = worldSteps(track);
    let slices = 0,
      step = steps.next();
    for (; !step.done; step = steps.next()) slices++;
    const whole = createWorld(track);
    expect(slices).toBeGreaterThan(20);
    expect(shape(step.value.group)).toEqual(shape(whole.group));
    whole.dispose();
    step.value.dispose();
  },
);

it('traces the scenery and leaves out the gates and ramps the menu hides', () => {
  const world = createWorld(TRACKS[0]);
  const count = (skip: T.Object3D[]) => {
    const { geometry, materials, reach } = finish(drawingSteps(world.group, [], skip));
    expect(materials.size).toBeGreaterThan(3);
    expect(reach).toBeGreaterThan(500);
    return geometry.getAttribute('position').count;
  };
  const scenery = count([...world.gates, world.ramps]);
  expect(scenery).toBeGreaterThan(1000);
  expect(scenery).toBeLessThan(count([]));
  world.dispose();
});

it('gives both versions of a shader the same uniforms and restores the plain one', () => {
  const material = new T.MeshStandardMaterial();
  const compile = () => {
    const shader = {
      uniforms: {} as Record<string, T.IUniform>,
      vertexShader: '#include <project_vertex>',
      fragmentShader: '#include <clipping_planes_fragment>',
    };
    material.onBeforeCompile(
      shader as unknown as Parameters<T.Material['onBeforeCompile']>[0],
      undefined as unknown as T.WebGLRenderer,
    );
    return shader;
  };
  setScanned(material, false);
  const key = material.customProgramCacheKey(),
    plain = compile();
  setScanned(material, true);
  const scanned = compile();
  expect(material.customProgramCacheKey()).not.toBe(key);
  expect(scanned.uniforms).toEqual(plain.uniforms);
  expect(scanned.fragmentShader).toContain('discard');
  expect(plain.fragmentShader).not.toContain('discard');
  setScanned(material, false);
  expect(material.customProgramCacheKey()).toBe(key);
});
