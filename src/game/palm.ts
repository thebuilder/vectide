import * as T from 'three';
export function createPalm(height: number, bend: number, rotation: number) {
  const palm = new T.Group();
  palm.name = 'Palm';
  palm.rotation.y = rotation;
  const trunkGeometry = new T.CylinderGeometry(0.12, 0.27, height, 6, 7);
  const trunkPoints = trunkGeometry.attributes.position;
  for (let i = 0; i < trunkPoints.count; i++) {
    const t = (trunkPoints.getY(i) + height / 2) / height;
    trunkPoints.setXYZ(i, trunkPoints.getX(i) + bend * t * t, height * t, trunkPoints.getZ(i));
  }
  trunkGeometry.computeVertexNormals();
  const trunk = new T.Mesh(
    trunkGeometry,
    new T.MeshStandardMaterial({ color: 0x997355, flatShading: true, roughness: 1 }),
  );
  trunk.name = 'Palm trunk';
  palm.add(trunk);
  const vertices: number[] = [],
    colors: number[] = [];
  const leafColors = [0x267d56, 0x4ea553, 0x7db953].map((c) => new T.Color(c));
  const triangle = (a: T.Vector3, b: T.Vector3, c: T.Vector3, color: T.Color) => {
    vertices.push(...a.toArray(), ...b.toArray(), ...c.toArray());
    for (let i = 0; i < 3; i++) colors.push(color.r, color.g, color.b);
  };
  for (let k = 0; k < 12; k++) {
    const angle = (k * Math.PI * 2) / 12 + Math.sin(k * 3.7 + rotation) * 0.12;
    const length = height * (0.36 + 0.15 * Math.sin(k * 2.4 + rotation) ** 2);
    const point = (t: number, side: number) => {
      const width = Math.sin(Math.PI * t) * height * 0.076 * (1 - (Math.round(t * 8) % 2) * 0.22);
      const y =
        height + Math.sin(t * Math.PI) * height * 0.11 - t * t * height * ((k % 3) * 0.14 - 0.04);
      return new T.Vector3(
        bend + Math.cos(angle) * length * t - Math.sin(angle) * width * side,
        y - Math.abs(side) * 0.12,
        Math.sin(angle) * length * t + Math.cos(angle) * width * side,
      );
    };
    for (let i = 0; i < 8; i++) {
      const t = i / 8,
        next = (i + 1) / 8;
      for (const side of [-1, 1]) {
        const a = point(t, 0),
          b = point(t, side),
          c = point(next, side),
          d = point(next, 0);
        triangle(a, b, c, leafColors[k % 3]);
        triangle(a, c, d, leafColors[k % 3]);
      }
    }
  }
  const fronds = new T.BufferGeometry();
  fronds.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  fronds.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  fronds.computeVertexNormals();
  const crown = new T.Mesh(
    fronds,
    new T.MeshStandardMaterial({
      vertexColors: true,
      side: T.DoubleSide,
      flatShading: true,
      roughness: 0.9,
    }),
  );
  crown.name = 'Palm fronds';
  palm.add(crown);
  return palm;
}

/** Broad folded leaves fill the gap between the grass and the palm canopy. */
export function createBeachPlants(seed: number) {
  const vertices: number[] = [],
    colors: number[] = [];
  const base = new T.Vector3(0, -0.18, 0);
  const dark = new T.Color('#134940');
  const tip = new T.Color(seed % 3 === 0 ? '#abcc53' : '#41b87a');
  for (let i = 0; i < 13; i++) {
    const a = seed + i * 2.4,
      x = Math.cos(a),
      z = Math.sin(a);
    const reach = 0.68 + 0.36 * Math.sin(1.7 * i + seed);
    const height = 1.55 - reach + 0.15 * Math.cos(i * 3);
    const ridge = new T.Vector3(x * reach * 0.54, height * 0.8, z * reach * 0.54);
    const end = new T.Vector3(x * reach, height, z * reach);
    for (const sign of [-1, 1]) {
      const edge = new T.Vector3(
        ridge.x - z * 0.18 * sign,
        ridge.y - 0.14,
        ridge.z + x * 0.18 * sign,
      );
      vertices.push(
        ...base.toArray(),
        ...ridge.toArray(),
        ...edge.toArray(),
        ...ridge.toArray(),
        ...edge.toArray(),
        ...end.toArray(),
      );
      const mid = dark.clone().lerp(tip, 0.28 + sign * 0.16);
      for (const color of [dark, mid, mid, mid, mid, tip]) colors.push(color.r, color.g, color.b);
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return new T.Mesh(
    geo,
    new T.MeshStandardMaterial({
      vertexColors: true,
      side: T.DoubleSide,
      flatShading: true,
      roughness: 0.9,
    }),
  );
}
