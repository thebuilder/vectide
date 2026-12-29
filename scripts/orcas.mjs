/**
 * Turns the full orca models into the small ones the game loads. The originals come from the
 * "Norwegian orca" page: <name>.glb and <name>_color.jpg for each animal.
 *
 *   npm install --no-save @gltf-transform/core @gltf-transform/functions meshoptimizer sharp
 *   node scripts/orcas.mjs <folder with the originals> public/models
 */
import { readFile } from 'node:fs/promises';
import { NodeIO } from '@gltf-transform/core';
import { prune, quantize, resample, simplify, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const [from, to] = process.argv.slice(2);
const CLIPS = ['Swim', 'Surface', 'Breach'];
const io = new NodeIO().registerExtensions([
  ...(await import('@gltf-transform/extensions')).ALL_EXTENSIONS,
]);
await MeshoptSimplifier.ready;
for (const name of ['female', 'male', 'calf']) {
  const doc = await io.read(`${from}/${name}.glb`),
    root = doc.getRoot();
  // The mouth stays shut and the eyes are smaller than a pixel at the distance riders see them.
  for (const mesh of root.listMeshes())
    for (const part of mesh.listPrimitives())
      if (!/skin/i.test(part.getMaterial().getName())) part.dispose();
  for (const clip of root.listAnimations()) {
    if (CLIPS.includes(clip.getName())) continue;
    for (const sampler of clip.listSamplers()) {
      sampler.getInput()?.dispose();
      sampler.getOutput()?.dispose();
      sampler.dispose();
    }
    clip.dispose();
  }
  const color = await sharp(await readFile(`${from}/${name}_color.jpg`))
    .resize(512, 512)
    .webp({ quality: 82 })
    .toBuffer();
  const texture = doc.createTexture('color').setImage(color).setMimeType('image/webp');
  doc.createExtension((await import('@gltf-transform/extensions')).EXTTextureWebP);
  const skin = doc.createMaterial('skin').setBaseColorTexture(texture).setRoughnessFactor(0.42);
  for (const mesh of root.listMeshes())
    for (const part of mesh.listPrimitives()) part.setMaterial(skin);
  await doc.transform(
    weld(),
    simplify({ simplifier: MeshoptSimplifier, ratio: 0.14, error: 0.004 }),
    resample({ tolerance: 0.002 }),
    prune(),
    quantize({ quantizePosition: 14, quantizeNormal: 8, quantizeTexcoord: 12 }),
  );
  await io.write(`${to}/orca-${name}.glb`, doc);
  const tris = root
    .listMeshes()
    .flatMap((m) => m.listPrimitives())
    .reduce((sum, p) => sum + p.getIndices().getCount() / 3, 0);
  console.log(name, tris, 'triangles', color.length, 'bytes of color');
}
