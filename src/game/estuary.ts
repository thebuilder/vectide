import * as T from 'three';
import { BRIDGE_PIER } from './course-layout';
import { box, dark, glowing, outlined } from './geometry';
import type { Landform } from './course-layout';
import { createReeds, marshTop, onLand, reachOf } from './marsh';
import { seededRandom } from './math';
import { loft } from './modeling';
import { shoreDistance } from './shore';
import { sunDirection } from './sky';
import type { Racer } from './physics';
import type { Point, Track } from './tracks';
import { waterHeight, type WaterProfile } from './water';

/** The road bridge crosses the estuary from side to side, just past the first gate. */
export const BRIDGE = {
  z: BRIDGE_PIER.z,
  deck: 17,
  from: -460,
  to: 640,
  pylon: 120,
  tall: 78,
} as const;
/** Where the deck rests. All but one stand on the marsh or outside the course. */
const PIERS = [
  ...[-452, -402, -352, -302, -252, -202, -152, -104, -62, BRIDGE_PIER.x, 45, 82],
  ...[158, 196, 274, 318, 366, 416, 466, 516, 566, 616],
];
const LIGHTHOUSE = { x: 104, z: -478, height: 34 };

const paint = (color: T.ColorRepresentation, roughness = 0.9) =>
  new T.MeshStandardMaterial({ color, roughness, flatShading: true });

function addBridge(parent: T.Group, accent: string) {
  const bridge = new T.Group();
  bridge.name = 'Estuary bridge';
  bridge.position.set(0, 0, BRIDGE.z);
  parent.add(bridge);
  const { deck, from, to, pylon, tall } = BRIDGE,
    pier = BRIDGE_PIER,
    long = to - from,
    middle = (to + from) / 2,
    rose = '#ff7a6b',
    up = new T.Vector3(0, 1, 0);
  const add = (geometry: T.BufferGeometry, color: string, material?: T.Material) => {
    const part = outlined(geometry, color, material);
    bridge.add(part);
    return part;
  };
  const bar = (a: T.Vector3, b: T.Vector3, low: number, high: number) => {
    const part = add(new T.CylinderGeometry(high, low, a.distanceTo(b), 4), accent);
    part.position.copy(a).add(b).multiplyScalar(0.5);
    part.quaternion.setFromUnitVectors(up, b.clone().sub(a).normalize());
  };
  box(bridge, long, 1.9, 11, middle, deck + 0.9, 0, accent);
  for (const side of [-1, 1])
    box(bridge, long, 0.3, 0.2, middle, deck + 1.2, side * 5.6, rose, glowing(rose, 0.9));
  for (const x of PIERS) {
    for (const side of [-1, 1])
      box(bridge, 1.6, deck + 2, 1.6, x, deck / 2 - 1, side * 2.8, accent);
    box(bridge, 2.4, 1.2, 9, x, deck - 0.6, 0, accent);
  }
  // The pier between the two openings stands on a footing, with a light all the way around.
  const footing = add(new T.CylinderGeometry(3.3, 3.8, 5, 10), accent);
  footing.position.x = pier.x;
  const ring = new T.Mesh(new T.CylinderGeometry(3.5, 3.5, 0.45, 10), glowing('#ffc65a', 1.3));
  ring.position.set(pier.x, 1.9, 0);
  bridge.add(ring);
  // One tall frame on the marsh carries the deck across both legs of the course.
  for (const side of [-1, 1]) {
    const foot = new T.Vector3(pylon, -2, side * 8.5),
      waist = new T.Vector3(pylon, deck + 8, side * 7.6),
      top = new T.Vector3(pylon, tall - 16, side * 1.7);
    bar(foot, waist, 2.6, 2.2);
    bar(waist, top, 2.2, 1.6);
  }
  box(bridge, 3, 19, 4.6, pylon, tall - 9, 0, accent);
  box(bridge, 2.2, 1.6, 17, pylon, deck - 1.2, 0, accent);
  box(bridge, 1.2, 1.2, 1.2, pylon, tall + 1.2, 0, rose, glowing('#ff5b52', 2.6));
  // The cables are strings of light. They swell with the music, like every other outline.
  const cables: T.Vector3[] = [];
  for (const side of [-1, 1])
    for (let i = 1; i <= 11; i++)
      cables.push(
        new T.Vector3(pylon + side * (12 + i * 11.4), deck + 1.8, 0),
        new T.Vector3(pylon + side * 1.5, tall - 17 + i * 1.4, 0),
      );
  bridge.add(
    new T.LineSegments(
      new T.BufferGeometry().setFromPoints(cables),
      new T.LineBasicMaterial({
        color: accent,
        transparent: true,
        opacity: 0.75,
        toneMapped: false,
      }),
    ),
  );
}

function addLighthouse(parent: T.Group, ground: number, accent: string) {
  const { x, z, height } = LIGHTHOUSE,
    house = new T.Group();
  house.name = 'Lighthouse';
  house.position.set(x, ground - 0.4, z);
  parent.add(house);
  const pale = glowing('#ffe6c9', 0.22),
    red = glowing('#e8343f', 0.3);
  const wide = (y: number) => 4 - (1.7 * y) / height;
  const add = (geometry: T.BufferGeometry, y: number, material?: T.Material) => {
    const part = outlined(geometry, accent, material);
    part.position.y = y;
    house.add(part);
  };
  add(new T.CylinderGeometry(5.4, 6.2, 1.6, 8), 0.4);
  const bands = 5,
    band = height / bands;
  for (let i = 0; i < bands; i++)
    house.add(
      new T.Mesh(
        new T.CylinderGeometry(wide((i + 1) * band), wide(i * band), band, 8).translate(
          0,
          (i + 0.5) * band,
          0,
        ),
        i % 2 ? pale : red,
      ),
    );
  add(new T.CylinderGeometry(3.6, 2.6, 0.9, 8), height + 0.4);
  house.add(
    new T.Mesh(
      new T.CylinderGeometry(1.5, 1.5, 2.8, 8).translate(0, height + 2.2, 0),
      glowing('#ffe2a0', 2.2),
    ),
  );
  add(new T.ConeGeometry(2.4, 2.2, 8), height + 4.6);
  // The keeper's cottage beside it.
  const cottage = new T.Group();
  cottage.position.set(13, 0, 4);
  cottage.rotation.y = 0.5;
  box(cottage, 11, 4, 6.5, 0, 1.8, 0, accent);
  // A three sided prism on its side, with one edge up.
  const gable = new T.CylinderGeometry(4.5, 4.5, 11.8, 3, 1)
      .rotateY(Math.PI / 2)
      .rotateZ(Math.PI / 2),
    roof = outlined(gable.scale(1, 0.62, 1), accent, red);
  roof.position.y = 5.1;
  cottage.add(roof);
  for (const at of [-3, 0.4, 3.4])
    box(cottage, 1.2, 1.3, 0.1, at, 2.1, 3.3, '#ffc87e', glowing('#ffc87e', 1.1));
  house.add(cottage);
}

/** Wind-bent alders in small groups, on the higher ground away from the water. */
function addTrees(parent: T.Group, track: Track) {
  const random = seededRandom(83),
    bark = paint('#3b2c22'),
    leaves = ['#1f7a5c', '#c9772f', '#d6a03c'].map((color) => paint(color, 1));
  for (const land of track.land) {
    if (land.kind !== 'marsh' || land.height < 2 || /Sand|Lighthouse/.test(land.name)) continue;
    const reach = Math.min(70, reachOf(land)),
      groves = land.name === 'Long meadow' ? 7 : /marsh/.test(land.name) ? 3 : 2;
    for (let i = 0; i < groves; i++) {
      const turn = random() * 6.283,
        gx = land.x + Math.cos(turn) * reach * (0.25 + 0.45 * random()),
        gz = land.z + Math.sin(turn) * reach * (0.25 + 0.45 * random());
      for (let k = 0; k < 3 + random() * 3; k++) {
        const x = gx + (random() - 0.5) * 17,
          z = gz + (random() - 0.5) * 17;
        if (shoreDistance(x, z, track.shore) > -9 || Math.abs(z - BRIDGE.z) < 15) continue;
        const tree = new T.Group(),
          size = 0.75 + 0.6 * random();
        tree.name = 'Alder';
        tree.position.set(x, marshTop(land, x, z) - 0.4, z);
        tree.rotation.y = random() * 6.283;
        tree.scale.setScalar(size);
        const trunk = new T.Mesh(new T.CylinderGeometry(0.16, 0.34, 4.6, 5), bark);
        trunk.position.y = 2.2;
        tree.add(trunk);
        for (let n = 0; n < 4; n++) {
          const crown = new T.IcosahedronGeometry(1, 0).rotateX(n).rotateZ(n * 2);
          const ball = new T.Mesh(crown, leaves[Math.floor(random() * 3)]);
          ball.position.set((random() - 0.5) * 2.4, 4 + n * 0.95, (random() - 0.5) * 2.4);
          ball.scale.set(2.3 - n * 0.32, 1.35, 2 - n * 0.26);
          tree.add(ball);
        }
        parent.add(tree);
      }
    }
  }
}

/** What is left of a wooden boat on the sandbank: a keel and its ribs. */
function addWreck(parent: T.Group, at: Point, ground: number) {
  const wreck = new T.Group(),
    wood = paint('#4c3346');
  wreck.name = 'Wreck';
  wreck.position.set(at.x, ground - 0.5, at.z);
  wreck.rotation.set(0.05, 0.5, 0.16);
  const keel = new T.Mesh(new T.BoxGeometry(0.7, 0.8, 23), wood);
  wreck.add(keel);
  for (let i = 0; i < 11; i++) {
    const along = -10 + i * 2,
      share = 1 - (Math.abs(along) / 13) ** 2,
      // Some ribs broke off.
      whole = [1, 0.95, 0.5, 1, 0.9, 1, 0.35, 0.8, 1, 0.6, 1][i];
    for (const side of [-1, 1]) {
      const rib = new T.Mesh(
        new T.TorusGeometry(1.2 + 2.3 * share, 0.16, 4, 7, (Math.PI / 2) * whole),
        wood,
      );
      rib.position.set(0, 1.2 + 2.3 * share, along);
      rib.rotation.set(0, side > 0 ? 0 : Math.PI, -Math.PI / 2);
      wreck.add(rib);
    }
  }
  const post = new T.Mesh(new T.BoxGeometry(0.5, 6, 0.6), wood);
  post.position.set(0, 2.4, 11.8);
  post.rotation.x = 0.35;
  wreck.add(post);
  parent.add(wreck);
}

/** Planks on piles, with cleats and a lamp at both ends. */
function addPontoon(parent: T.Group, track: Track) {
  const land = track.land.find((l) => l.name === 'Pontoon')!,
    xs = land.outline.map((p) => p.x),
    [from, to] = [Math.min(...xs), Math.max(...xs)],
    pile = paint('#4b4038');
  for (let x = from + 2; x <= to - 1; x += 10.6) {
    const post = new T.Mesh(new T.CylinderGeometry(0.22, 0.26, 5, 7), pile);
    post.position.set(x, 0.6, land.z + 1.75);
    parent.add(post);
  }
  for (const x of [from + 1, to - 1]) {
    const post = new T.Mesh(new T.CylinderGeometry(0.07, 0.09, 3.2, 6), pile);
    post.position.set(x, land.height + 1.6, land.z);
    const lamp = new T.Mesh(new T.SphereGeometry(0.26, 8, 6), glowing('#ffc06a', 2));
    lamp.position.set(x, land.height + 3.3, land.z);
    parent.add(post, lamp);
  }
}

/**
 * A fishing boat that the spring tide left on the reed spit, its lamps still burning. Riders fly over
 * the bow. The wheelhouse and the mast stand well clear of that line.
 */
const STRANDED = { x: 162, z: 16, turn: 0.1 };
function addStranded(parent: T.Group, ground: number, accent: string) {
  const ship = new T.Group(),
    cream = glowing('#f3e6d2', 0.14),
    red = glowing('#e8343f', 0.22),
    lit = glowing('#ffc87e', 1.5),
    lamp = glowing('#ffe2a0', 2.4);
  ship.name = 'Stranded boat';
  ship.position.set(STRANDED.x, ground + 0.5, STRANDED.z);
  // Settled on her side in the mud, bow to the channel.
  ship.rotation.set(0.05, STRANDED.turn, 0.13);
  parent.add(ship);
  const hull = (bottom: number, grow: number) =>
    loft(
      [
        { at: -8, width: 1.7 * grow, depth: bottom, shift: 0.25 },
        { at: -4.5, width: 2.5 * grow, depth: bottom * 1.1 },
        { at: 1, width: 2.6 * grow, depth: bottom * 1.1 },
        { at: 6, width: 1.7 * grow, depth: bottom, shift: 0.3 },
        { at: 9.4, width: 0.1, depth: bottom * 0.6, shift: 0.9 },
      ],
      12,
      'z',
    );
  ship.add(outlined(hull(1.5, 1), accent, red));
  // A pale band runs around her under the rail.
  const rail = outlined(hull(0.28, 1.05), accent, cream);
  rail.position.y = 1.1;
  ship.add(rail);
  box(ship, 3.2, 2.6, 3.6, 0, 2.5, -4.6, accent, cream);
  box(ship, 3.8, 0.3, 4.3, 0, 3.95, -4.6, accent, red);
  for (const side of [-1, 1]) box(ship, 0.1, 0.9, 2.5, side * 1.62, 2.9, -4.6, '#ffc87e', lit);
  box(ship, 2.4, 0.9, 0.1, 0, 2.9, -2.77, '#ffc87e', lit);
  box(ship, 0.22, 9, 0.22, 0, 7.4, -6.9, accent, dark);
  box(ship, 0.5, 0.5, 0.5, 0, 12.1, -6.9, '#ffe2a0', lamp);
  box(ship, 0.18, 0.18, 4.6, 0, 5.4, -8.6, accent, dark);
  // Fish boxes on the foredeck, below the rail of the bow.
  box(ship, 1.2, 0.7, 0.9, -0.6, 1.6, 0.6, accent, glowing('#1fa392', 0.2));
  box(ship, 1.2, 0.7, 0.9, 0.7, 1.6, 1.4, accent, glowing('#ffb14a', 0.2));
  // A string of bulbs from the masthead to the boardwalk and over the stern.
  ship.updateMatrixWorld(true);
  const top = ship.localToWorld(new T.Vector3(0, 11.6, -6.9)),
    bulb = new T.IcosahedronGeometry(0.17, 0);
  for (const [x, y, z] of [
    [STRANDED.x - 3.4, 3.6, -19],
    [STRANDED.x + 4.4, 3.6, -19],
  ])
    for (let i = 1; i < 10; i++) {
      const share = i / 10,
        light = new T.Mesh(bulb, lamp);
      light.position.lerpVectors(top, new T.Vector3(x, y, z), share);
      light.position.y -= 7 * share * (1 - share);
      parent.add(light);
    }
}

/** Planks on short piles from the meadow out to the boat, with a lamp at every other pile. */
function addBoardwalk(parent: T.Group, accent: string) {
  const wood = paint('#6d5140'),
    pile = paint('#4b4038'),
    lamp = glowing('#ffc06a', 2.2),
    at = { x: 157.6, y: 2.5 };
  for (let z = -33; z <= 5; z += 1.1)
    box(parent, 2.1, 0.14, 0.9, at.x + 0.05 * Math.sin(z * 7), at.y, z, accent, wood).rotation.y =
      0.05 * Math.sin(z * 3);
  for (let i = 0; i < 10; i++) {
    const z = -32.5 + i * 4.1;
    for (const side of [-1, 1]) {
      const tall = side > 0 && i % 2 === 0 ? 3.1 : 0.5,
        post = new T.Mesh(new T.CylinderGeometry(0.09, 0.13, tall + 2.6, 6), pile);
      post.position.set(at.x + side * 1.1, at.y - 1.3 + tall / 2, z);
      parent.add(post);
      if (tall < 1) continue;
      const light = new T.Mesh(new T.SphereGeometry(0.27, 8, 6), lamp);
      light.position.set(at.x + side * 1.1, at.y + tall + 0.2, z);
      parent.add(light);
    }
  }
}

/** Everything that stands still. It is merged with the rest of the scenery. */
export function addEstuaryScenery(parent: T.Group, track: Track) {
  const top = (name: string, x: number, z: number) =>
    marshTop(
      track.land.find((land) => land.name === name)!,
      x,
      z,
    );
  addBridge(parent, track.accent);
  addLighthouse(parent, top('Lighthouse point', LIGHTHOUSE.x, LIGHTHOUSE.z), track.accent);
  addTrees(parent, track);
  const wreck = { x: 291, z: -352 };
  addWreck(parent, wreck, top('Sand spit', wreck.x, wreck.z));
  addPontoon(parent, track);
  addStranded(parent, top('Reed spit', STRANDED.x, STRANDED.z), track.accent);
  addBoardwalk(parent, track.accent);
}

/** Boats moored behind the pontoon, bows to the shore. */
function createBoats(track: Track) {
  const land = track.land.find((l) => l.name === 'Pontoon')!,
    group = new T.Group();
  group.name = 'moored boats';
  const random = seededRandom(19),
    accent = track.accent,
    colors = ['#e8343f', '#1fa392', '#ffb14a', '#f3e6d2'].map((color) => glowing(color, 0.16)),
    lamp = glowing('#ffe2a0', 2.4);
  const hull = loft(
      [
        { at: -4.2, width: 1.05, depth: 0.75 },
        { at: -2, width: 1.42, depth: 0.95 },
        { at: 0.8, width: 1.36, depth: 0.95 },
        { at: 3, width: 0.82, depth: 0.8 },
        { at: 4.7, width: 0.06, depth: 0.5, shift: 0.28 },
      ],
      10,
      'z',
    ),
    cabin = new T.BoxGeometry(1.5, 0.6, 2.9),
    mast = new T.BoxGeometry(0.12, 10.4, 0.12),
    boom = new T.BoxGeometry(0.42, 0.42, 3.6),
    light = new T.BoxGeometry(0.3, 0.3, 0.3),
    // Forestay, backstay and shrouds, all to the masthead.
    rig = new T.BufferGeometry().setFromPoints(
      [
        [0, 4.6],
        [0, -4.1],
        [1.35, 0.7],
        [-1.35, 0.7],
      ].flatMap(([x, z]) => [new T.Vector3(x, 1, z), new T.Vector3(0, 11.3, 0.9)]),
    ),
    wire = new T.LineBasicMaterial({ color: accent, transparent: true, opacity: 0.6 });
  const boats = Array.from({ length: 6 }, (_, i) => {
    const boat = new T.Group(),
      size = 0.85 + 0.35 * random();
    boat.position.set(land.x - 24 + i * 9 + random() * 1.5, 0, land.z + 7.4);
    boat.scale.setScalar(size);
    const part = (geometry: T.BufferGeometry, material: T.Material, y: number, z: number) => {
      const mesh = outlined(geometry, accent, material);
      mesh.position.set(0, y, z);
      boat.add(mesh);
    };
    part(hull, colors[i % 4], 0.3, 0);
    part(cabin, dark, 1.35, 0.2);
    part(mast, dark, 6.2, 0.9);
    part(boom, colors[(i + 1) % 4], 2.35, -1);
    part(light, lamp, 11.5, 0.9);
    boat.add(new T.LineSegments(rig, wire));
    group.add(boat);
    return { boat, phase: i * 1.9, slow: 0.8 + 0.3 * random() };
  });
  return {
    group,
    update(time: number, surface: WaterProfile) {
      for (const { boat, phase, slow } of boats) {
        boat.position.y = waterHeight(boat.position.x, boat.position.z, time, surface) * 0.6;
        boat.rotation.z = 0.035 * Math.sin(time * 1.1 * slow + phase);
        boat.rotation.x = 0.018 * Math.sin(time * 0.8 * slow + phase * 2);
      }
    },
  };
}

/** Two beams of light that sweep around the lighthouse. */
function createBeams(ground: number) {
  const { x, z, height } = LIGHTHOUSE,
    long = 190,
    cone = new T.CylinderGeometry(9, 0.7, long, 14, 1, true)
      .translate(0, long / 2, 0)
      .rotateZ(-Math.PI / 2),
    beams = new T.Group(),
    material = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      blending: T.AdditiveBlending,
      vertexShader: `
        varying float vOut, vEdge;
        void main() {
          vOut=length(position)/${long.toFixed(1)};
          vec4 view=modelViewMatrix*vec4(position,1.);
          vEdge=abs(dot(normalize(normalMatrix*normal),normalize(view.xyz)));
          gl_Position=projectionMatrix*view;
        }`,
      fragmentShader: `
        varying float vOut, vEdge;
        void main() {
          float light=(1.-vOut)*(1.-vOut)*smoothstep(0.,.75,vEdge);
          gl_FragColor=vec4(vec3(1.,.78,.45)*light*.34,1.);
        }`,
    });
  beams.name = 'lighthouse beams';
  beams.position.set(x, ground + height + 1.8, z);
  for (const turn of [0, Math.PI]) {
    const beam = new T.Mesh(cone, material);
    beam.rotation.y = turn;
    beams.add(beam);
  }
  return beams;
}

/** Early traffic. Each lamp pair is a point on the bridge that wraps around at the far end. */
function createTraffic() {
  const CARS = 26,
    random = seededRandom(71),
    body = new T.BoxGeometry(4.2, 1.3, 1.8).translate(0, 0.75, 0),
    geometry = new T.InstancedBufferGeometry();
  geometry.index = body.index;
  geometry.setAttribute('position', body.getAttribute('position'));
  geometry.setAttribute('normal', body.getAttribute('normal'));
  geometry.setAttribute(
    'aCar',
    new T.InstancedBufferAttribute(
      Float32Array.from({ length: CARS * 4 }, (_, i) =>
        i % 4 === 0 ? (Math.floor(i / 4) + 0.7 * random()) / CARS : random(),
      ),
      4,
    ),
  );
  geometry.instanceCount = CARS;
  const uTime = { value: 0 },
    { from, to, deck, z } = BRIDGE;
  const cars = new T.Mesh(
    geometry,
    new T.ShaderMaterial({
      uniforms: { uTime },
      vertexShader: `
        attribute vec4 aCar;
        uniform float uTime;
        varying vec3 vAt, vNormal, vPaint;
        void main() {
          float way=fract(aCar.y*7.)>.5 ? 1. : -1.;
          float span=${(to - from).toFixed(1)};
          // A few of them are vans.
          vec3 p=position*vec3(1.,aCar.z>.75 ? 1.6 : 1.,1.);
          float x=mod(aCar.x*span+way*uTime*(17.+3.*aCar.y),span);
          vec4 world=vec4(${from.toFixed(1)}+x+p.x*way,${(deck + 1.85).toFixed(2)}+p.y,${z.toFixed(1)}+way*2.5+p.z,1.);
          vAt=position; vNormal=normal;
          vPaint=mix(vec3(.06,.08,.1),mix(vec3(.12,.1,.16),vec3(.3,.05,.09),step(.8,aCar.w)),step(.4,aCar.w));
          gl_Position=projectionMatrix*viewMatrix*world;
        }`,
      fragmentShader: `
        varying vec3 vAt, vNormal, vPaint;
        void main() {
          vec3 color=vPaint*(.55+.45*vNormal.y);
          float glass=step(.85,vAt.y)*(1.-step(1.33,vAt.y))*(1.-abs(vNormal.y));
          color=mix(color,vec3(.1,.13,.16),glass);
          float lamp=step(.35,vAt.y)*step(vAt.y,.8)*step(.45,abs(vAt.z));
          color+=lamp*(vNormal.x>.5 ? vec3(2.6,2.2,1.5) : vNormal.x<-.5 ? vec3(1.9,.08,.05) : vec3(0.));
          gl_FragColor=vec4(color,1.);
        }`,
    }),
  );
  cars.name = 'traffic';
  cars.frustumCulled = false;
  return { object: cars, update: (time: number) => void (uTime.value = time) };
}

/**
 * Starlings on their way out to feed: one flock that stretches, folds and splits over the marsh.
 * Every bird finds its own place in the shader, from its number and the time.
 */
const FLOCK = 2200;
function createStarlings() {
  const random = seededRandom(101),
    seeds = new Float32Array(FLOCK * 4);
  for (let i = 0; i < FLOCK; i++) {
    // Spread evenly through a ball.
    const u = random() * 2 - 1,
      turn = random() * 6.283,
      r = Math.cbrt(random()),
      flat = Math.sqrt(1 - u * u);
    seeds.set([Math.cos(turn) * flat * r, u * r, Math.sin(turn) * flat * r, random()], i * 4);
  }
  const geometry = new T.InstancedBufferGeometry();
  // Body and two wings. The first number tells how far out on the wing a corner lies.
  geometry.setAttribute(
    'position',
    new T.Float32BufferAttribute(
      [
        ...[0, 0, 0.42, 0.95, 0, -0.18, 0, 0, -0.2],
        ...[0, 0, 0.42, 0, 0, -0.2, -0.95, 0, -0.18],
        ...[0.1, 0, 0.2, -0.1, 0, 0.2, 0, 0, -0.62],
        ...[0, 0.07, 0.1, 0, -0.1, 0.05, 0, 0, 0.62],
      ],
      3,
    ),
  );
  geometry.setAttribute('aSeed', new T.InstancedBufferAttribute(seeds, 4));
  geometry.instanceCount = FLOCK;
  const uTime = { value: 0 };
  const flock = new T.Mesh(
    geometry,
    new T.ShaderMaterial({
      side: T.DoubleSide,
      uniforms: { uTime },
      vertexShader: `
        attribute vec4 aSeed;
        uniform float uTime;
        varying float vLight;
        // The middle of the flock wanders over the marsh between both legs of the course.
        vec3 middle(float t) {
          return vec3(66.+22.*sin(t*.071-.6)+12.*sin(t*.163+3.4),46.+9.*sin(t*.117+.6)+4.*sin(t*.31),
            -128.+80.*sin(t*.052+4.4)+18.*sin(t*.139));
        }
        vec3 place(vec4 seed,float t) {
          vec3 p=seed.xyz;
          // Folds travel through the flock, so it thins to a ribbon in one part and bunches in another.
          float wave=p.x*2.1+t*.42;
          vec3 q=p*vec3(33.,9.,16.);
          q.y+=9.*sin(wave)+4.*sin(p.z*3.-t*.63);
          q.z+=13.*sin(wave*.7+1.3)+6.*sin(p.y*2.6+t*.51);
          q.x+=10.*sin(p.z*1.8+t*.37);
          float pinch=.45+.55*smoothstep(-.9,.7,sin(p.x*1.7-t*.29));
          q.yz*=pinch;
          float turn=t*.09+.7*sin(t*.061);
          q.xz=mat2(cos(turn),sin(turn),-sin(turn),cos(turn))*q.xz;
          // Nobody flies in a perfectly straight line.
          q+=vec3(sin(t*1.3+seed.w*40.),sin(t*1.7+seed.w*70.),cos(t*1.1+seed.w*90.))*(.6+seed.w);
          return middle(t)+q;
        }
        void main() {
          vec3 at=place(aSeed,uTime), next=place(aSeed,uTime+.12);
          vec3 ahead=normalize(next-at+vec3(1e-4,0.,0.));
          vec3 side=normalize(cross(vec3(0.,1.,0.),ahead)), over=cross(ahead,side);
          // Bursts of wingbeats, then a short glide.
          float rest=smoothstep(-.2,.5,sin(uTime*2.3+aSeed.w*50.));
          float beat=sin(uTime*(24.+6.*aSeed.w)+aSeed.w*200.)*rest;
          vec3 p=position;
          p.y+=abs(p.x)*(.12+.75*beat);
          p*=.8;
          vec3 world=at+side*p.x+over*p.y+ahead*p.z;
          vec4 view=viewMatrix*vec4(world,1.);
          // The first sun runs through the flock in bands as the birds bank toward it.
          float band=.5+.5*sin(aSeed.x*4.2+aSeed.y*2.-uTime*1.7);
          vLight=band*band*band*(.55+.45*over.x);
          gl_Position=projectionMatrix*view;
        }`,
      fragmentShader: `
        varying float vLight;
        void main() {
          vec3 color=mix(vec3(.02,.012,.05),vec3(1.9,1.15,.55),clamp(vLight,0.,1.));
          gl_FragColor=vec4(color,1.);
        }`,
    }),
  );
  flock.name = 'starlings';
  flock.frustumCulled = false;
  let clock = 0,
    last = 0;
  return {
    object: flock,
    update(time: number, reducedMotion: boolean) {
      // With reduced motion the flock drifts, at a fifth of its speed.
      clock += T.MathUtils.clamp(time - last, 0, 0.1) * (reducedMotion ? 0.2 : 1);
      last = time;
      uTime.value = clock;
    },
  };
}

/**
 * Egrets resting around the stranded boat. They go up when the first rider comes close, make a round
 * over the marsh and come back to the same spot.
 */
const EGRETS = 34,
  ROUND = 11;
function createEgrets(land: Landform) {
  const random = seededRandom(57),
    homes = new Float32Array(EGRETS * 4),
    ways = new Float32Array(EGRETS * 2);
  for (let i = 0; i < EGRETS; i++) {
    let x = 0,
      z = 0;
    do {
      x = 151 + 21 * random();
      z = -28 + 62 * random();
    } while (!onLand(land, x, z, 1.5) || Math.hypot(x - STRANDED.x, (z - STRANDED.z) / 3) < 3.6);
    homes.set([x, marshTop(land, x, z) + 0.75, z, random()], i * 4);
    // Most of them leave over the meadow, away from the riders.
    ways.set([Math.PI + 0.9 * (random() - 0.2), 15 + 16 * random()], i * 2);
  }
  const geometry = new T.InstancedBufferGeometry();
  // Body, neck and bill along z, legs down, and two wings in two pieces each.
  geometry.setAttribute(
    'position',
    new T.Float32BufferAttribute(
      [
        ...[0.2, 0, 0.1, -0.2, 0, 0.1, 0, 0.05, -0.85],
        ...[0, 0.16, 0.25, 0, -0.2, 0.05, 0, 0.02, -0.7],
        ...[0, -0.06, 0.3, 0, 0.12, 0.15, 0, 0.75, 0.62],
        ...[0, 0.66, 0.56, 0, 0.8, 0.56, 0, 0.66, 1.02],
        ...[0.05, -0.1, 0, -0.05, -0.1, 0, 0, -0.85, 0.02],
        ...[0.1, 0.06, 0.35, 0.85, 0.06, 0.3, 0.1, 0.06, -0.35],
        ...[0.85, 0.06, 0.3, 0.9, 0.06, -0.3, 0.1, 0.06, -0.35],
        ...[0.85, 0.06, 0.3, 1.65, 0.06, -0.15, 0.9, 0.06, -0.3],
        ...[-0.1, 0.06, 0.35, -0.1, 0.06, -0.35, -0.85, 0.06, 0.3],
        ...[-0.85, 0.06, 0.3, -0.1, 0.06, -0.35, -0.9, 0.06, -0.3],
        ...[-0.85, 0.06, 0.3, -0.9, 0.06, -0.3, -1.65, 0.06, -0.15],
      ],
      3,
    ),
  );
  geometry.setAttribute('aHome', new T.InstancedBufferAttribute(homes, 4));
  geometry.setAttribute('aWay', new T.InstancedBufferAttribute(ways, 2));
  geometry.instanceCount = EGRETS;
  const uTime = { value: 0 },
    uSince = { value: 99 };
  const birds = new T.Mesh(
    geometry,
    new T.ShaderMaterial({
      side: T.DoubleSide,
      uniforms: { uTime, uSince },
      vertexShader: `
        attribute vec4 aHome;
        attribute vec2 aWay;
        uniform float uTime, uSince;
        varying float vShade;
        vec3 place(float share) {
          // Once around a circle that starts and ends at the bird's own spot.
          float turn=share*share*(3.-2.*share)*6.2832, out_=aWay.x;
          vec2 middle=vec2(cos(out_),sin(out_))*aWay.y;
          float c=cos(turn), s=sin(turn);
          vec2 at=middle-mat2(c,s,-s,c)*middle;
          float up=sin(share*3.1416);
          return aHome.xyz+vec3(at.x,sqrt(max(up,0.))*(7.+9.*aHome.w),at.y);
        }
        void main() {
          // The alarm spreads through the group.
          float share=clamp((uSince-.9*aHome.w)/(${ROUND}.-1.6*aHome.w),0.,1.);
          float fly=smoothstep(0.,.02,share)*(1.-smoothstep(.97,1.,share));
          vec3 at=place(share), next=place(min(share+.01,1.));
          float look=aHome.w*50.;
          vec3 ahead=mix(vec3(sin(look),0.,cos(look)),normalize(next-at+vec3(1e-4)),fly);
          ahead=normalize(ahead+vec3(1e-4,0.,0.));
          vec3 side=normalize(cross(vec3(0.,1.,0.),ahead)), over=cross(ahead,side);
          vec3 p=position;
          float wing=step(.3,abs(p.x));
          // Folded along the back on the ground, slow deep beats in the air.
          p.x*=mix(1.,mix(.13,1.,fly),wing);
          p.z-=wing*(1.-fly)*.3;
          p.y+=fly*abs(p.x)*(.1+.55*sin(uTime*(9.+2.*aHome.w)+aHome.w*90.));
          // Neck drawn in and legs trailing in flight.
          if (p.y>.5) p.yz-=fly*vec2(.45,.1);
          if (p.y<-.5) p=mix(p,vec3(p.x,-.1,-1.5),fly);
          p*=1.25;
          vec3 world=at+side*p.x+over*p.y+ahead*p.z;
          vShade=.72+.28*over.x+.18*position.y;
          gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
        }`,
      fragmentShader: `
        varying float vShade;
        void main() { gl_FragColor=vec4(vec3(1.18,1.02,.92)*vShade,1.); }`,
    }),
  );
  birds.name = 'egrets';
  birds.frustumCulled = false;
  let up = -99;
  return {
    object: birds,
    update(time: number, racers: readonly Racer[], reducedMotion: boolean) {
      // A new race starts the clock again.
      if (time < up) up = -99;
      if (
        !reducedMotion &&
        time > up + ROUND + 3 &&
        racers.some((r) => Math.hypot(r.x - STRANDED.x, r.z - STRANDED.z) < 46)
      )
        up = time;
      uTime.value = time;
      uSince.value = time - up;
    },
  };
}

/** Everything that moves. */
export function createEstuary(track: Track) {
  const group = new T.Group();
  group.name = 'estuary';
  const reeds = createReeds(track, sunDirection),
    boats = createBoats(track),
    beams = createBeams(
      marshTop(
        track.land.find((land) => land.name === 'Lighthouse point')!,
        LIGHTHOUSE.x,
        LIGHTHOUSE.z,
      ),
    ),
    traffic = createTraffic(),
    starlings = createStarlings(),
    egrets = createEgrets(track.land.find((land) => land.name === 'Reed spit')!);
  group.add(reeds.group, boats.group, beams, traffic.object, starlings.object, egrets.object);
  return {
    group,
    update(time: number, surface: WaterProfile, racers: readonly Racer[], reducedMotion: boolean) {
      reeds.update(time, reducedMotion);
      boats.update(time, surface);
      beams.rotation.y = reducedMotion ? 0.6 : time * 0.5;
      traffic.update(time);
      starlings.update(time, reducedMotion);
      egrets.update(time, racers, reducedMotion);
    },
  };
}
