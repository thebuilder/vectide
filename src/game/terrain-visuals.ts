import * as T from 'three';
import type { Landform } from './course-layout';
import type { Track } from './tracks';
import { box, dark, glowing } from './geometry';
import { createBeachPlants, createPalm } from './palm';
import { loft, panel } from './modeling';
import { finish, type Steps } from './steps';
import { courseStyle } from './course-style';
import { wallGeometry } from './dam';
import { iceGeometry, iceMaterial } from './ice';
import { marshEdge, marshGeometry } from './marsh';
import { islandGeometry } from './island-geometry';

function quayGeometry(land: Landform) {
  const [a, , b] = land.outline;
  const geo = new T.BoxGeometry(b.x - a.x, land.height + 4, b.z - a.z);
  geo.translate(land.x, land.height / 2 - 2, land.z);
  const colors: number[] = [];
  const wall = new T.Color('#283944'),
    top = new T.Color('#35474b');
  const normals = geo.getAttribute('normal');
  for (let i = 0; i < normals.count; i++) {
    const color = normals.getY(i) > 0 ? top : wall;
    colors.push(color.r, color.g, color.b);
  }
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  return geo;
}

export const addTerrain = (parent: T.Group, track: Track) => finish(terrainSteps(parent, track));
/** Course-owned outlines are also the visible bank edges. The lower ring forms the shore slope. */
export function* terrainSteps(parent: T.Group, track: Track): Steps<T.Group[]> {
  const turbines: T.Group[] = [];
  const { docks } = courseStyle(track.id),
    concrete = docks === 'concrete',
    ice = docks === 'ice',
    marsh = docks === 'marsh';
  for (const [index, land] of track.land.entries()) {
    yield;
    const radius = Math.min(
      ...land.outline.map((p, i) => {
        const q = land.outline[(i + 1) % land.outline.length];
        return (
          Math.abs((q.x - p.x) * (land.z - p.z) - (q.z - p.z) * (land.x - p.x)) /
          Math.hypot(q.x - p.x, q.z - p.z)
        );
      }),
    );
    const geo = ice
      ? iceGeometry(land, index)
      : concrete
        ? wallGeometry(land)
        : land.kind === 'dock'
          ? quayGeometry(land)
          : land.kind === 'marsh'
            ? marshGeometry(land, index)
            : islandGeometry(land, index);
    const shore = new T.Mesh(
      geo,
      ice
        ? iceMaterial()
        : new T.MeshStandardMaterial({
            vertexColors: true,
            flatShading: true,
            roughness: 0.93,
            polygonOffset: true,
            polygonOffsetFactor: 1,
            polygonOffsetUnits: 1,
            side: T.DoubleSide,
          }),
    );
    shore.name = `Terrain: ${land.name}`;
    parent.add(shore);
    if (land.kind === 'marsh')
      parent.add(
        new T.LineSegments(
          marshEdge(land, index, track),
          new T.LineBasicMaterial({
            name: 'terrain-wire',
            color: track.accent,
            transparent: true,
            opacity: 0.5,
            toneMapped: false,
          }),
        ),
      );
    if (land.kind !== 'island' && !ice && !marsh) {
      const wire = new T.LineSegments(
        new T.EdgesGeometry(geo, land.kind === 'rock' ? 54 : 1),
        new T.LineBasicMaterial({
          name: 'terrain-wire',
          color: track.accent,
          transparent: true,
          opacity: land.kind === 'rock' ? 0.045 : 0.12,
          toneMapped: false,
        }),
      );
      parent.add(wire);
    }
    if (land.name === 'Lookout point') {
      const resort = new T.Group();
      resort.name = 'Reef lookout resort';
      resort.position.set(land.x, land.height, land.z);
      resort.rotation.y = -0.25;
      // Fit the entire rotated footprint, including balconies, on its supporting island.
      resort.scale.setScalar(Math.min(1, (radius * 0.57) / Math.hypot(32, 19.5)));
      box(resort, 60, 15, 34, 0, 7.5, 0, 0xd8bba0);
      box(resort, 64, 1.5, 38, 0, 15.5, 0, 0x694a47);
      for (let floor = 0; floor < 3; floor++) {
        box(resort, 57, 2.2, 0.3, 0, 3 + floor * 4.4, 17.2, 0x245d64);
        box(
          resort,
          60,
          0.3,
          3,
          0,
          1.5 + floor * 4.4,
          18,
          track.accent,
          glowing(track.accent, 0.25),
        );
      }
      parent.add(resort);
    }
    if (land.kind !== 'dock' && !marsh) {
      const tropical = land.kind === 'island';
      const lookout = land.name === 'Lookout point';
      const ground = new T.Raycaster(new T.Vector3(), new T.Vector3(0, -1, 0));
      // Walk each shoreline at roughly seven metre intervals.
      let patch = 0;
      for (const [edge, start] of land.outline.entries()) {
        yield;
        const end = land.outline[(edge + 1) % land.outline.length];
        const span = Math.hypot(end.x - start.x, end.z - start.z);
        const count = Math.ceil(span / 7);
        const place = (object: T.Object3D, t: number, inset: number, offset = 0) => {
          const x = land.x + (start.x + (end.x - start.x) * t - land.x) * inset;
          const z = land.z + (start.z + (end.z - start.z) * t - land.z) * inset;
          ground.ray.origin.set(x, land.height + 20, z);
          const hit = ground.intersectObject(shore)[0];
          if (!hit) throw new Error('Missing ground on ' + land.name);
          object.position.set(x, hit.point.y + offset, z);
          object.userData.land = land.name;
          parent.add(object);
        };
        for (let n = 0; n < count; n++, patch++) {
          const phase = patch * 2.4 + index * 3.1;
          const t = (n + 0.5 + 0.27 * Math.cos(phase)) / count;
          const size = 1.45 + 0.7 * Math.sin(phase * 1.6);
          if (tropical) {
            if (patch % 3 === 0 || Math.cos(phase * 2.9) > 0.8) {
              const tree = createPalm(7.7 + size * 2.9, 1.1 + size, phase);
              place(tree, t, lookout ? 0.83 : 0.55 + 0.16 * Math.sin(phase));
            }
            if (Math.sin(phase * 2.9) > -0.65) {
              const plants = createBeachPlants(patch);
              plants.scale.set(1.7 * size, size, 1.7 * size);
              place(plants, t, lookout ? 0.83 : 0.74 + 0.067 * Math.cos(phase));
            }
          }
          if (tropical && Math.sin(phase * 0.35) < 0.1) continue;
          for (let k = 0; k < 3; k++) {
            const scale = Math.min((tropical ? 0.84 : 1.55) * size, radius * 0.14) * (1 - k * 0.26);
            const rock = new T.Mesh(
              new T.DodecahedronGeometry(1, 0),
              new T.MeshStandardMaterial({
                color: tropical ? (k === 0 ? 0x675455 : 0x917463) : k === 0 ? 0x394869 : 0x54637b,
                flatShading: true,
                roughness: 1,
              }),
            );
            rock.name = 'Shore rock: ' + land.name;
            rock.scale.set(scale * 1.25, scale * (tropical ? 0.72 : 1.22), scale);
            rock.rotation.set(0.16 * Math.sin(phase), phase + k, 0.18 * Math.cos(phase));
            place(
              rock,
              (n + 0.18 + 0.33 * k) / count,
              // Keep the entire rock inside the convex collision outline.
              Math.min((tropical ? 0.85 : 0.91) + 0.025 * k, 1 - rock.scale.x / radius),
              rock.scale.y * 0.19,
            );
          }
        }
      }
    }
    if (concrete || ice || marsh) continue;
    if (land.kind === 'dock' && land.name !== 'Inner basin cross-quay') {
      const long =
        land.outline.length === 4
          ? Math.hypot(land.outline[1].x - land.outline[0].x, land.outline[1].z - land.outline[0].z)
          : 20;
      const width = Math.min(15, long * 0.3);
      for (let n = -1; n <= 1; n++) {
        const color = n % 2 ? 0xb14764 : 0x426b97;
        const container = box(
          parent,
          width,
          5,
          9,
          land.x + n * Math.min(18, long * 0.3),
          land.height + 2.5,
          land.z,
          color,
          glowing(color, 0.12),
        );
        // Raised ribs and paired corner reflectors read at grazing angles.
        for (let rib = 1; rib < 10; rib++) {
          const panel = new T.Mesh(new T.BoxGeometry(0.16, 4.5, 9.18), dark);
          panel.position.x = width * (rib / 10 - 0.5);
          container.add(panel);
        }
        for (const side of [-1, 1]) {
          const reflector = new T.Mesh(new T.BoxGeometry(0.65, 0.22, 9.2), glowing(0xffbc57, 0.85));
          reflector.position.set(side * (width / 2 - 0.55), 2.1, 0);
          container.add(reflector);
        }
      }
      if (index % 3 === 2) {
        box(parent, 1.7, 38, 1.7, land.x, land.height + 19, land.z, track.accent);
        box(parent, 34, 1.3, 1.3, land.x + 8, land.height + 37, land.z, track.accent);
        box(
          parent,
          0.15,
          18,
          0.15,
          land.x + 21,
          land.height + 28,
          land.z,
          0xffbc57,
          glowing(0xffbc57, 0.25),
        );
      }
      // Quay edge lights follow its real outline rather than a separate decorative corridor.
      land.outline.forEach((p) =>
        box(
          parent,
          0.45,
          0.65,
          0.45,
          p.x,
          land.height + 0.35,
          p.z,
          track.accent,
          glowing(track.accent, 0.4),
        ),
      );
    } else if (land.kind === 'rock') {
      const steel = new T.MeshStandardMaterial({ color: 0x94b0cf, flatShading: true });
      const pole = new T.Mesh(new T.CylinderGeometry(0.7, 1.3, 42, 7), steel);
      pole.position.set(land.x, land.height + 21, land.z);
      parent.add(pole);
      panel(parent, [2.4, 2.6, 5], [land.x, land.height + 41, land.z], steel, 0.5);
      panel(parent, [0.85, 0.6, 0.85], [land.x, land.height + 42.5, land.z], glowing(0xff544a, 2));
      const rotor = new T.Group();
      rotor.position.set(land.x, land.height + 41, land.z + 2.8);
      parent.add(rotor);
      turbines.push(rotor);
      rotor.add(new T.Mesh(new T.IcosahedronGeometry(1.48, 1), steel));
      const blade = loft(
        [
          { at: 0.9, width: 0.55, depth: 0.5 },
          { at: 5, width: 1.32, depth: 0.44 },
          { at: 19, width: 0.48, depth: 0.21 },
          { at: 22, width: 0.28, depth: 0.14 },
        ],
        6,
      );
      const paint = glowing(track.accent, 0.6);
      for (let k = 0; k < 3; k++) {
        const arm = new T.Mesh(blade, steel);
        arm.rotation.z = (k * Math.PI * 2) / 3;
        const band = new T.Mesh(new T.CylinderGeometry(0.48, 0.6, 1.5, 6), paint);
        band.scale.z = 0.55;
        band.position.y = 19;
        arm.add(band);
        rotor.add(arm);
      }
    }
  }
  return turbines;
}
