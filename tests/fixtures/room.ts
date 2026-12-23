import * as THREE from 'three';

const DURATION = 8;

type Vec3 = [number, number, number];

const mat = (color: number, roughness = 0.8, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness, ...extra });

function place(
  parent: THREE.Object3D,
  name: string,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  position: Vec3,
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.position.set(...position);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

const box = (parent: THREE.Object3D, name: string, size: Vec3, material: THREE.Material, position: Vec3) =>
  place(parent, name, new THREE.BoxGeometry(...size), material, position);

const cylinder = (
  parent: THREE.Object3D,
  name: string,
  [top, bottom, height]: Vec3,
  material: THREE.Material,
  position: Vec3,
) => place(parent, name, new THREE.CylinderGeometry(top, bottom, height, 28), material, position);

function group(parent: THREE.Object3D, name: string, position: Vec3 = [0, 0, 0]): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  g.position.set(...position);
  parent.add(g);
  return g;
}

// Deterministic noise, so every render of the scene is identical.
const noise = (i: number) => {
  const v = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};

function buildRoom(scene: THREE.Scene) {
  const room = group(scene, 'room');
  const wall = mat(0xa8735a, 0.95);
  const panel = mat(0x5a3626, 0.7);
  const trim = mat(0x3d2418, 0.6);

  box(room, 'subfloor', [6.4, 0.1, 10], mat(0x2a180f), [0, -0.07, 2.2]);
  const planks = [0x7a4a2c, 0x855233, 0x6e4128, 0x8c5a37];
  for (let i = 0; i < 24; i++) {
    const x = -2.875 + i * 0.25;
    const seam = -1.8 + noise(i) * 5;
    const tone = mat(planks[i % planks.length], 0.55);
    box(room, `plank-${i}-a`, [0.244, 0.04, seam + 2.6], tone, [x, -0.02, (seam - 2.6) / 2]);
    box(room, `plank-${i}-b`, [0.244, 0.04, 7 - seam], tone, [x, -0.02, (seam + 7) / 2 + 0.004]);
  }

  box(room, 'wall-back', [6.2, 3.1, 0.1], wall, [0, 1.55, -2.65]);
  box(room, 'wall-left', [0.1, 3.1, 7.1], wall, [-3.05, 1.55, 0.85]);
  box(room, 'wall-right', [0.1, 3.1, 7.1], wall, [3.05, 1.55, 0.85]);
  box(room, 'ceiling', [6.2, 0.1, 7.1], mat(0xc9a88a, 1), [0, 3.07, 0.85]).castShadow = false;

  box(room, 'wainscot-back', [6, 0.9, 0.04], panel, [0, 0.45, -2.58]);
  box(room, 'rail-back', [6, 0.06, 0.07], trim, [0, 0.92, -2.565]);
  for (const side of [-1, 1]) {
    box(room, `wainscot-side-${side}`, [0.04, 0.9, 7], panel, [side * 2.98, 0.45, 0.9]);
    box(room, `rail-side-${side}`, [0.07, 0.06, 7], trim, [side * 2.965, 0.92, 0.9]);
  }
  for (let i = 0; i < 9; i++) {
    box(room, `panel-strip-${i}`, [0.05, 0.86, 0.02], trim, [-2.8 + i * 0.7, 0.45, -2.55]);
  }

  // Doorway the camera travels through.
  const hall = mat(0x2b1b17, 1);
  for (const side of [-1, 1]) {
    box(room, `wall-door-side-${side}`, [2.05, 3.1, 0.14], hall, [side * 2.025, 1.55, 4.4]);
    box(room, `door-jamb-${side}`, [0.1, 2.45, 0.2], trim, [side * 1.05, 1.225, 4.4]);
  }
  box(room, 'wall-door-lintel', [2.0, 0.65, 0.14], hall, [0, 2.775, 4.4]);
  box(room, 'door-head', [2.2, 0.1, 0.2], trim, [0, 2.45, 4.4]);

  box(room, 'rug-border', [3.5, 0.012, 2.6], mat(0x6d1f22, 1), [0, 0.006, -0.25]);
  box(room, 'rug-band', [3.2, 0.014, 2.3], mat(0xd2a466, 1), [0, 0.008, -0.25]);
  box(room, 'rug-field', [3.0, 0.016, 2.1], mat(0x8c3330, 1), [0, 0.01, -0.25]);
}

function buildTable(scene: THREE.Scene): THREE.Group {
  const table = group(scene, 'table', [0, 0, -0.25]);
  const wood = mat(0x9a5b2e, 0.4);
  const dark = mat(0x6b3b1d, 0.55);
  box(table, 'table-top', [1.6, 0.06, 0.95], wood, [0, 0.76, 0]);
  box(table, 'table-apron', [1.42, 0.09, 0.78], dark, [0, 0.685, 0]);
  for (const x of [-0.7, 0.7]) {
    for (const z of [-0.38, 0.38]) {
      cylinder(table, `table-leg-${x}-${z}`, [0.04, 0.028, 0.73], dark, [x, 0.365, z]);
    }
  }

  box(table, 'table-runner', [0.42, 0.006, 0.96], mat(0xe8d6b8, 1), [0, 0.793, 0]);
  const china = mat(0xf0e6d6, 0.25);
  const teal = mat(0x2f6f6a, 0.25);
  const pot = place(table, 'teapot-body', new THREE.SphereGeometry(0.11, 32, 20), teal, [0.05, 0.885, -0.05]);
  pot.scale.y = 0.85;
  cylinder(table, 'teapot-lid', [0.045, 0.055, 0.025], teal, [0.05, 0.98, -0.05]);
  place(table, 'teapot-knob', new THREE.SphereGeometry(0.018, 16, 10), teal, [0.05, 1.005, -0.05]);
  cylinder(table, 'teapot-spout', [0.013, 0.024, 0.13], teal, [0.17, 0.91, -0.05]).rotation.z = -0.85;
  place(table, 'teapot-handle', new THREE.TorusGeometry(0.058, 0.012, 10, 24), teal, [-0.065, 0.89, -0.05]);

  const cups: [number, number][] = [[-0.42, 0.2], [0.45, 0.17], [-0.38, -0.24]];
  cups.forEach(([x, z], i) => {
    cylinder(table, `saucer-${i}`, [0.075, 0.06, 0.012], china, [x, 0.797, z]);
    cylinder(table, `cup-${i}`, [0.042, 0.032, 0.07], china, [x, 0.838, z]);
    cylinder(table, `tea-${i}`, [0.036, 0.036, 0.004], mat(0x6a2f10, 0.15), [x, 0.873, z]);
  });
  const open = group(table, 'open-book', [0.42, 0.8, -0.2]);
  open.rotation.y = -0.35;
  for (const side of [-1, 1]) {
    const page = box(open, `page-${side}`, [0.15, 0.018, 0.21], china, [side * 0.076, 0.006, 0]);
    page.rotation.z = side * 0.07;
  }
  return table;
}

function buildChair(scene: THREE.Scene, name: string, position: Vec3, yaw: number): THREE.Group {
  const chair = group(scene, name, position);
  chair.rotation.y = yaw;
  const wood = mat(0x7c4522, 0.5);
  box(chair, `${name}-seat`, [0.46, 0.05, 0.45], wood, [0, 0.46, 0]);
  box(chair, `${name}-cushion`, [0.4, 0.035, 0.38], mat(0xc4813c, 1), [0, 0.502, -0.01]);
  for (const x of [-0.195, 0.195]) {
    box(chair, `${name}-front-leg-${x}`, [0.045, 0.44, 0.045], wood, [x, 0.22, -0.19]);
    box(chair, `${name}-back-post-${x}`, [0.045, 0.98, 0.045], wood, [x, 0.49, 0.2]);
    box(chair, `${name}-stretcher-${x}`, [0.025, 0.025, 0.38], wood, [x, 0.17, 0]);
  }
  box(chair, `${name}-top-rail`, [0.44, 0.11, 0.035], wood, [0, 0.92, 0.2]);
  box(chair, `${name}-mid-rail`, [0.38, 0.055, 0.025], wood, [0, 0.7, 0.2]);
  return chair;
}

function buildShelf(scene: THREE.Scene): THREE.Group {
  const shelf = group(scene, 'bookshelf', [-1.65, 0, -2.45]);
  const wood = mat(0x4a2a17, 0.55);
  const spines = [0x9c2f2a, 0x27506b, 0x3f6b3a, 0xc2913b, 0x6a3566, 0xd8c7a3, 0x1f3a3d, 0xb4552d];
  const gilt = mat(0xd9b25a, 0.35, { metalness: 0.6 });
  [1.28, 1.74, 2.2].forEach((y, row) => {
    box(shelf, `shelf-board-${row}`, [1.6, 0.045, 0.3], wood, [0, y, 0]);
    for (const x of [-0.65, 0.65]) {
      box(shelf, `shelf-bracket-${row}-${x}`, [0.035, 0.1, 0.22], wood, [x, y - 0.07, -0.04]);
    }
    let x = -0.76;
    const end = row === 2 ? 0.2 : row === 1 ? 0.5 : 0.76;
    for (let i = 0; x < end; i++) {
      const seed = row * 100 + i;
      const w = 0.04 + noise(seed) * 0.04;
      const h = 0.24 + noise(seed + 7) * 0.13;
      const cover = mat(spines[Math.floor(noise(seed + 13) * spines.length)], 0.7);
      box(shelf, `book-${row}-${i}`, [w, h, 0.21], cover, [x + w / 2, y + 0.023 + h / 2, 0]);
      box(shelf, `book-band-${row}-${i}`, [w * 0.92, 0.015, 0.004], gilt, [x + w / 2, y + h - 0.04, 0.107]);
      x += w + 0.005;
    }
  });
  const leaning = box(shelf, 'book-leaning', [0.05, 0.3, 0.2], mat(0x9c2f2a), [0.68, 1.91, 0]);
  leaning.rotation.z = 0.32;
  cylinder(shelf, 'shelf-vase', [0.05, 0.08, 0.2], mat(0x2f6f6a, 0.2), [0.48, 2.325, 0]);
  return shelf;
}

function buildDecor(scene: THREE.Scene) {
  const window_ = group(scene, 'window', [1.55, 1.75, -2.57]);
  const glow = (color: number) => new THREE.MeshBasicMaterial({ color });
  box(window_, 'window-sky', [1.1, 1.2, 0.02], glow(0x1c2b55), [0, 0, 0]).castShadow = false;
  place(window_, 'moon', new THREE.CircleGeometry(0.09, 32), glow(0xf6eecb), [0.25, 0.32, 0.013]);
  for (let i = 0; i < 14; i++) {
    place(window_, `star-${i}`, new THREE.CircleGeometry(0.006 + noise(i + 40) * 0.005, 8), glow(0xdfe6ff),
      [-0.5 + noise(i + 3) * 0.7, -0.05 + noise(i + 21) * 0.6, 0.013]);
  }
  for (let i = 0; i < 5; i++) {
    const h = 0.18 + noise(i + 60) * 0.22;
    const x = -0.44 + i * 0.22;
    box(window_, `house-${i}`, [0.21, h, 0.006], glow(0x0d1226), [x, -0.6 + h / 2, 0.014]);
    box(window_, `house-light-${i}`, [0.035, 0.045, 0.004], glow(0xffc35c), [x + 0.03, -0.56 + h * 0.4, 0.02]);
  }
  const frame = mat(0xe6d3b3, 0.6);
  for (const x of [-0.57, 0, 0.57]) box(window_, `mullion-v-${x}`, [x ? 0.08 : 0.035, 1.3, 0.06], frame, [x, 0, 0.03]);
  for (const y of [-0.62, 0.05, 0.62]) box(window_, `mullion-h-${y}`, [1.22, y === 0.05 ? 0.035 : 0.08, 0.06], frame, [0, y, 0.03]);
  box(window_, 'window-sill', [1.35, 0.05, 0.18], frame, [0, -0.69, 0.07]);

  const curtain = mat(0x8a2b2b, 1);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      cylinder(window_, `curtain-${side}-${i}`, [0.04, 0.055, 1.55], curtain,
        [side * (0.6 + i * 0.075), -0.08, 0.1 + (i % 2) * 0.025]);
    }
  }
  cylinder(window_, 'curtain-rod', [0.015, 0.015, 1.9], mat(0xb08a45, 0.3, { metalness: 0.7 }), [0, 0.72, 0.11])
    .rotation.z = Math.PI / 2;

  const plant = group(scene, 'plant', [2.5, 0, -2.0]);
  cylinder(plant, 'plant-pot', [0.22, 0.16, 0.36], mat(0xa9522f, 0.9), [0, 0.18, 0]);
  const leafGeometry = new THREE.SphereGeometry(0.13, 16, 10);
  const leaf = mat(0x3d6b38, 0.7);
  for (let i = 0; i < 26; i++) {
    const angle = i * 2.4;
    const radius = 0.08 + noise(i + 80) * 0.19;
    const m = place(plant, `leaf-${i}`, leafGeometry, leaf,
      [Math.cos(angle) * radius, 0.48 + (i / 26) * 0.65, Math.sin(angle) * radius]);
    m.scale.set(1, 0.22, 0.55);
    m.rotation.set(0, -angle, 0.35);
  }

  const picture = group(scene, 'picture', [-2.98, 1.8, -0.6]);
  box(picture, 'picture-frame', [0.04, 0.6, 0.85], mat(0xb08a45, 0.4, { metalness: 0.5 }), [0, 0, 0]);
  box(picture, 'picture-sky', [0.01, 0.5, 0.75], mat(0xe0a868), [0.022, 0, 0]);
  box(picture, 'picture-hill', [0.01, 0.2, 0.75], mat(0x4d6b4a), [0.026, -0.15, 0]);
}

function buildLamp(scene: THREE.Scene) {
  const pivot = group(scene, 'lamp-pivot', [0, 3.0, -0.25]);
  const brass = mat(0xb08a45, 0.3, { metalness: 0.8 });
  cylinder(scene, 'lamp-rosette', [0.08, 0.08, 0.03], brass, [0, 3.005, -0.25]);
  cylinder(pivot, 'lamp-cord', [0.008, 0.008, 1.08], mat(0x1a120c), [0, -0.54, 0]).castShadow = false;

  const head = group(pivot, 'lamp', [0, -1.08, 0]);
  const shade = place(head, 'lamp-shade', new THREE.CylinderGeometry(0.1, 0.34, 0.26, 48, 1, true),
    mat(0xd9772f, 0.7, { side: THREE.DoubleSide, emissive: 0xb4521a, emissiveIntensity: 0.55 }), [0, -0.14, 0]);
  shade.castShadow = false;
  cylinder(head, 'lamp-cap', [0.05, 0.102, 0.06], brass, [0, 0.015, 0]).castShadow = false;
  const rim = place(head, 'lamp-rim', new THREE.TorusGeometry(0.34, 0.01, 8, 56), brass, [0, -0.27, 0]);
  rim.rotation.x = Math.PI / 2;
  rim.castShadow = false;
  const bulb = place(head, 'lamp-bulb', new THREE.SphereGeometry(0.065, 24, 16),
    new THREE.MeshBasicMaterial({ color: 0xfff0c4 }), [0, -0.22, 0]);
  bulb.castShadow = false;

  const spot = new THREE.SpotLight(0xffbd73, 16, 8, 1.15, 0.6, 1.6);
  spot.position.set(0, -0.2, 0);
  spot.target.position.set(0, -2.5, 0);
  spot.castShadow = true;
  spot.shadow.mapSize.set(2048, 2048);
  spot.shadow.bias = -0.0004;
  spot.shadow.normalBias = 0.02;
  head.add(spot, spot.target);

  const fill = new THREE.PointLight(0xffa654, 4.5, 9, 1.6);
  fill.position.set(0, -0.3, 0);
  head.add(fill);

  return { pivot, head };
}

export default {
  id: 'cozy-evening-room',
  title: 'Уютная комната вечером',
  prompt: 'Уютная комната вечером: стол, четыре стула, полка с книгами на стене, над столом висит и чуть качается лампа. Камера медленно въезжает в комнату.',
  duration: DURATION,
  fps: 30,
  aspect: 16 / 9,
  build({ scene, camera, tag, onFrame }: {
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    tag: (object: THREE.Object3D, tags: { subject: boolean }) => void;
    onFrame: (callback: (time: number) => void) => void;
  }) {
    scene.background = new THREE.Color(0x120b0a);

    buildRoom(scene);
    const table = buildTable(scene);
    const chairs = [
      buildChair(scene, 'chair-front', [-0.34, 0.018, 0.43], 0.14),
      buildChair(scene, 'chair-back', [0.3, 0.018, -0.93], Math.PI - 0.06),
      buildChair(scene, 'chair-left', [-1.02, 0.018, -0.22], -Math.PI / 2 + 0.12),
      buildChair(scene, 'chair-right', [1.04, 0.018, -0.3], Math.PI / 2 - 0.1),
    ];
    const shelf = buildShelf(scene);
    buildDecor(scene);
    const lamp = buildLamp(scene);
    [table, ...chairs, shelf, lamp.head].forEach((o) => tag(o, { subject: true }));

    scene.add(new THREE.HemisphereLight(0x8a86b0, 0x3a2216, 0.75));
    const moonlight = new THREE.PointLight(0x6f8dff, 2.2, 4.5, 1.6);
    moonlight.position.set(1.55, 1.9, -2.1);
    scene.add(moonlight);
    // Soft warm bounce on the bookshelf, as if from a lamp elsewhere in the room.
    const bounce = new THREE.PointLight(0xffc089, 2.4, 4, 1.6);
    bounce.position.set(-1.9, 2.4, -1.2);
    scene.add(bounce);
    const hallway = new THREE.PointLight(0xff9d5c, 1.2, 4, 1.6);
    hallway.position.set(0, 2.3, 5.4);
    scene.add(hallway);

    camera.fov = 46;
    camera.near = 0.05;
    camera.updateProjectionMatrix();

    const from = new THREE.Vector3(0.45, 1.75, 6.8);
    const to = new THREE.Vector3(-0.1, 1.82, 3.7);
    const lookFrom = new THREE.Vector3(0, 1.2, -0.6);
    const lookTo = new THREE.Vector3(-0.08, 1.05, -0.5);
    const target = new THREE.Vector3();

    onFrame((time) => {
      // Smootherstep blended with linear time: gentle start and stop, never stalls.
      const p = THREE.MathUtils.clamp(time / DURATION, 0, 1);
      const eased = 0.2 * p + 0.8 * THREE.MathUtils.smootherstep(p, 0, 1);
      camera.position.lerpVectors(from, to, eased);
      camera.lookAt(target.lerpVectors(lookFrom, lookTo, eased));

      const phase = (time * Math.PI * 2) / 3.2;
      lamp.pivot.rotation.z = 0.065 * Math.sin(phase);
      lamp.pivot.rotation.x = 0.022 * Math.sin(phase * 0.8 + 1.3);
    });
  },
};
