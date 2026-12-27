import * as T from 'three';
import { createWire, drawingSteps, scannedMeshes, setScanned, type Drawing } from './intro';
import { WAIT, type Steps } from './steps';
import { TRACKS, type Track } from './tracks';
import { createWorld, worldSteps, type World } from './visuals';

/**
 * Keeps every course that has been built, and gets the others ready a few milliseconds at a time.
 * A course that is ready appears without a hitch: its shaders are compiled, both plain and for the
 * scan, and its geometry is on the GPU.
 */
export class CourseLoader {
  private worlds = new Map<Track, World>();
  private drawings = new Map<Track, Drawing>();
  private job?: { track: Track; steps: Steps<void> };
  private stage = new T.Scene();
  private camera = new T.PerspectiveCamera();
  constructor(
    private renderer: T.WebGLRenderer,
    /** Shaders depend on the lights and on the kind of target they draw to. */
    lights: T.Object3D[],
    private target: T.WebGLRenderTarget,
    /** Effects outside the scenery that only some courses show. */
    private extras: T.Object3D[] = [],
  ) {
    this.stage.add(...lights.map((light) => light.clone()));
  }
  /** The course as it is, built on the spot if need be. */
  world(track: Track): World {
    const known = this.worlds.get(track);
    if (known) return known;
    if (this.job?.track === track) this.job = undefined;
    const world = createWorld(track);
    if (TRACKS.includes(track)) this.worlds.set(track, world);
    return world;
  }
  keeps(track: Track) {
    return this.worlds.has(track);
  }
  /** The lines to draw a course with, once all of it is ready to show. */
  drawing(track: Track) {
    return this.job?.track === track ? undefined : this.drawings.get(track);
  }
  /** Work for about this many milliseconds, first on the course someone is waiting for. */
  step(budget: number, shown: Track, wanted?: Track) {
    const end = performance.now() + budget;
    const next =
      wanted && !this.drawings.has(wanted) ? wanted : TRACKS.find((t) => !this.drawings.has(t));
    if (this.job && wanted && this.job.track !== wanted && !this.drawings.has(wanted))
      this.cancel();
    if (!this.job && next) this.job = { track: next, steps: this.prepare(next, next === shown) };
    while (this.job && performance.now() < end) {
      const { done, value } = this.job.steps.next();
      if (done) this.job = undefined;
      else if (value === WAIT) return;
    }
  }
  /** Stop halfway. A world that was already built stays, and the rest starts over later. */
  cancel() {
    this.job?.steps.return();
    this.job = undefined;
  }
  private *prepare(track: Track, shown: boolean): Steps<void> {
    let world = this.worlds.get(track);
    if (!world) {
      world = yield* worldSteps(track);
      this.worlds.set(track, world);
    }
    const { group, gates, ramps } = world;
    const skip = [...gates, ramps],
      materials = new Set(scannedMeshes(group, skip).map((mesh) => mesh.material as T.Material));
    const programs: { waiting: number } = { waiting: 0 };
    for (const scanned of [false, true])
      for (const part of [...group.children, ...this.extras]) {
        const known = this.renderer.info.programs?.length;
        this.compile(part, scanned, materials, programs);
        yield;
        // One new shader at a time, so the menu keeps its share of the graphics card.
        if (this.renderer.info.programs?.length !== known) while (programs.waiting) yield WAIT;
      }
    while (programs.waiting) yield WAIT;
    const drawing = yield* drawingSteps(group, [], skip);
    if (!shown) yield* this.upload(group, drawing);
    this.drawings.set(track, drawing);
  }
  private compile(
    part: T.Object3D,
    scanned: boolean,
    materials: Set<T.Material>,
    programs: { waiting: number },
  ) {
    const changed: T.Material[] = [];
    part.traverse((o) => {
      const material = (o as T.Mesh).material;
      if (material && !Array.isArray(material) && materials.has(material)) changed.push(material);
    });
    if (scanned && !changed.length) return;
    // The course on screen may be in the middle of a scan, so put its shaders back afterwards.
    const before = changed.map((material) =>
      material.customProgramCacheKey().startsWith('vectide-intro'),
    );
    changed.forEach((material) => setScanned(material, scanned));
    this.drawTo(() => {
      programs.waiting++;
      void this.renderer
        .compileAsync(part, this.camera, this.stage)
        .finally(() => programs.waiting--);
    });
    changed.forEach((material, i) => setScanned(material, before[i]));
  }
  /** Draw one part at a time into a single pixel, which sends its geometry and textures over. */
  private *upload(group: T.Group, drawing: Drawing): Steps<void> {
    const parts = [...group.children, createWire(drawing)];
    const wire = parts.at(-1)!;
    for (const part of parts) {
      // Showing the course mid-way would take it off this stage, so check it in and out each time.
      if (group.parent && group.parent !== this.stage) return;
      const hidden = new Map(group.children.map((o) => [o, o.visible]));
      group.children.forEach((o) => (o.visible = o === part));
      const culled: T.Object3D[] = [];
      part.traverse((o) => {
        if (!o.frustumCulled) return;
        o.frustumCulled = false;
        culled.push(o);
      });
      this.stage.add(part === wire ? wire : group);
      this.drawTo(() => this.renderer.render(this.stage, this.camera));
      this.stage.remove(group, wire);
      culled.forEach((o) => (o.frustumCulled = true));
      hidden.forEach((visible, o) => (o.visible = visible));
      yield;
    }
  }
  private drawTo(draw: () => void) {
    const previous = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(this.target);
    draw();
    this.renderer.setRenderTarget(previous);
  }
  dispose() {
    this.cancel();
    this.worlds.forEach((world) => world.dispose());
    this.drawings.forEach((drawing) => drawing.geometry.dispose());
    this.target.dispose();
  }
}
