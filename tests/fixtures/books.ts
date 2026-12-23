import * as THREE from 'three';

const SHELF_TOP = 0.95;
const SHELF_LEFT = -1.4;
const SHELF_END = 1.2;
const WALL_Z = -0.25;

const BOOK_COUNT = 21;
const SPACING = 0.11;
const LAST_SPACING = 0.15; // wider, so the second-to-last book stays on the shelf
const OVERHANG = 0.008;
const FIRST_TILT = 0.25; // rad, past the balance point so the chain starts by itself

const BOX_X = SHELF_END + 0.24;
const BOX_W = 0.66;
const BOX_D = 0.4;
const BOX_H = 0.3;
const WALL_T = 0.012;

const COVERS = [0x8e2f2a, 0x1f4e5f, 0xd19a3a, 0x3f5f3a, 0x5b3a66, 0xc4623a, 0x26334f, 0x7a8f86];

type Vec = [number, number, number];
type Key = { t: number; pos: Vec; look: Vec };

const CAMERA_KEYS: Key[] = [
  { t: 0.0, pos: [-0.95, 1.3, 1.55], look: [-0.75, 1.02, -0.05] },
  { t: 0.35, pos: [-0.9, 1.3, 1.55], look: [-0.7, 1.02, -0.05] },
  { t: 1.9, pos: [0.75, 1.36, 1.65], look: [0.95, 0.98, -0.05] },
  { t: 2.45, pos: [1.25, 1.45, 1.72], look: [1.25, 0.74, -0.03] },
  { t: 3.5, pos: [1.82, 1.5, 1.45], look: [1.38, 0.33, -0.02] },
  { t: 6.0, pos: [1.72, 1.42, 1.22], look: [1.41, 0.22, -0.02] },
];

const mat = (color: number, roughness = 0.75) =>
  new THREE.MeshStandardMaterial({ color, roughness });

function block(name: string, size: Vec, position: Vec, material: THREE.Material | THREE.Material[]) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
  mesh.name = name;
  mesh.position.set(...position);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

// Catmull-Rom through the keys, so the camera never stops dead between moves.
function sample(time: number, pick: (key: Key) => Vec, out: THREE.Vector3) {
  const last = CAMERA_KEYS.length - 1;
  const clamped = Math.min(Math.max(time, 0), CAMERA_KEYS[last].t);
  let i = 0;
  while (i < last - 1 && clamped > CAMERA_KEYS[i + 1].t) i += 1;
  const k1 = CAMERA_KEYS[i];
  const k2 = CAMERA_KEYS[i + 1];
  const k0 = CAMERA_KEYS[Math.max(i - 1, 0)];
  const k3 = CAMERA_KEYS[Math.min(i + 2, last)];
  const span = k2.t - k1.t;
  const u = (clamped - k1.t) / span;
  const u2 = u * u;
  const u3 = u2 * u;
  const values = [0, 1, 2].map((axis) => {
    const p1 = pick(k1)[axis];
    const p2 = pick(k2)[axis];
    const m1 = i === 0 ? 0 : ((p2 - pick(k0)[axis]) / (k2.t - k0.t)) * span;
    const m2 = i + 1 === last ? 0 : ((pick(k3)[axis] - p1) / (k3.t - k1.t)) * span;
    return (
      (2 * u3 - 3 * u2 + 1) * p1 +
      (u3 - 2 * u2 + u) * m1 +
      (-2 * u3 + 3 * u2) * p2 +
      (u3 - u2) * m2
    );
  });
  return out.set(values[0], values[1], values[2]);
}

export default {
  id: 'book-dominoes',
  title: 'Book dominoes',
  prompt:
    'Books on a wall shelf tip over one after another like dominoes, and the last one falls off the shelf into an open cardboard box below. The camera pans along the shelf and then down to the box.',
  duration: 6,
  fps: 30,
  aspect: 16 / 9,
  build({ scene, camera, body, tag, onFrame }: any) {
    scene.background = new THREE.Color(0x2b2a2e);

    // Light
    scene.add(new THREE.HemisphereLight(0xfff2df, 0x4a3b30, 1.1));
    const sun = new THREE.DirectionalLight(0xffe4bd, 2.4);
    sun.position.set(-0.9, 3.2, 2.4);
    sun.target.position.set(0.3, 0.6, 0);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -2.4, right: 2.4, top: 2, bottom: -2, near: 0.5, far: 8 });
    sun.shadow.bias = -0.0002;
    sun.shadow.normalBias = 0.008;
    scene.add(sun, sun.target);
    const glow = new THREE.PointLight(0xffb870, 0.7, 3, 2);
    glow.position.set(-0.5, 1.75, 0.45);
    scene.add(glow);

    // Room
    const floor = block('floor', [7, 0.1, 3.4], [0, -0.05, 1.45], mat(0x8a623f, 0.8));
    scene.add(floor);
    body(floor, { type: 'fixed', friction: 0.8 });
    for (let i = 0; i < 15; i += 1) {
      const seam = block(`floor seam ${i}`, [7, 0.001, 0.006], [0, 0.0006, WALL_Z + 0.1 + i * 0.22], mat(0x5e402a));
      seam.castShadow = false;
      scene.add(seam);
    }
    const wall = block('wall', [7, 3, 0.1], [0, 1.5, WALL_Z - 0.05], mat(0x6f8a8c, 0.95));
    wall.castShadow = false;
    scene.add(wall);
    scene.add(block('baseboard', [7, 0.09, 0.016], [0, 0.045, WALL_Z + 0.008], mat(0xece3d3)));

    // Shelf and brackets
    const wood = mat(0xb98552, 0.55);
    const shelfWidth = SHELF_END - SHELF_LEFT;
    const shelf = block(
      'shelf',
      [shelfWidth, 0.04, 0.36],
      [SHELF_LEFT + shelfWidth / 2, SHELF_TOP - 0.02, WALL_Z + 0.18],
      wood,
    );
    scene.add(shelf);
    body(shelf, { type: 'fixed', friction: 0.7 });
    const iron = new THREE.MeshStandardMaterial({ color: 0x25252a, roughness: 0.45, metalness: 0.6 });
    [-1.15, -0.1, 0.85].forEach((x, i) => {
      scene.add(block(`bracket upright ${i}`, [0.03, 0.2, 0.014], [x, SHELF_TOP - 0.14, WALL_Z + 0.007], iron));
      scene.add(block(`bracket arm ${i}`, [0.03, 0.014, 0.27], [x, SHELF_TOP - 0.047, WALL_Z + 0.135], iron));
      const brace = block(`bracket brace ${i}`, [0.018, 0.012, 0.27], [x, SHELF_TOP - 0.134, WALL_Z + 0.105], iron);
      brace.rotation.x = -0.7;
      scene.add(brace);
    });

    // Books
    const paper = mat(0xf1e6c9, 0.9);
    const gold = new THREE.MeshStandardMaterial({ color: 0xe6c36a, roughness: 0.35, metalness: 0.5 });

    const makeBook = (name: string, t: number, h: number, d: number, color: number) => {
      const cover = mat(color, 0.6);
      // face order: +x, -x, +y, -y, +z (spine), -z
      const book = block(name, [t, h, d], [0, 0, 0], [cover, cover, paper, cover, cover, paper]);
      [0.32, 0.25, -0.34].forEach((level, i) => {
        const band = block(`${name} band ${i}`, [t * 0.96, i === 0 ? 0.012 : 0.005, 0.002], [0, h * level, d / 2 + 0.0004], gold);
        band.castShadow = false;
        book.add(band);
      });
      return book;
    };

    const lastThickness = 0.04;
    const lastX = SHELF_END + OVERHANG - lastThickness / 2;

    for (let i = 0; i < BOOK_COUNT; i += 1) {
      const isLast = i === BOOK_COUNT - 1;
      const t = isLast ? lastThickness : 0.034 + ((i * 7) % 5) * 0.003;
      const h = isLast ? 0.24 : 0.228 + ((i * 3) % 5) * 0.006;
      const d = 0.16 + ((i * 5) % 4) * 0.006;
      const x = isLast ? lastX : lastX - LAST_SPACING - (BOOK_COUNT - 2 - i) * SPACING;
      const book = makeBook(`book ${i + 1}`, t, h, d, isLast ? 0xe0352b : COVERS[(i * 3) % COVERS.length]);

      if (i === 0) {
        const c = Math.cos(FIRST_TILT);
        const s = Math.sin(FIRST_TILT);
        book.position.set(
          x + t / 2 - (t / 2) * c + (h / 2) * s,
          SHELF_TOP + (t / 2) * s + (h / 2) * c + 0.0005,
          0,
        );
        book.rotation.z = -FIRST_TILT;
      } else {
        book.position.set(x, SHELF_TOP + h / 2 + 0.0005, 0);
      }
      scene.add(book);
      body(book, { type: 'dynamic', mass: 0.4, friction: 0.5, restitution: 0.02, angularDamping: 0.05 });
      if (isLast) tag(book, { subject: true });
    }

    // Cardboard box
    const card = mat(0xb78a55, 0.95);
    const cardInner = mat(0x9c7141, 0.95);
    const fixed = (mesh: THREE.Mesh) => {
      scene.add(mesh);
      body(mesh, { type: 'fixed', friction: 0.9, restitution: 0.02 });
      return mesh;
    };
    const bottom = fixed(block('box bottom', [BOX_W, WALL_T, BOX_D], [BOX_X, WALL_T / 2, 0], cardInner));
    const wallY = WALL_T + BOX_H / 2;
    const sideX = BOX_W / 2 - WALL_T / 2;
    const sideZ = BOX_D / 2 - WALL_T / 2;
    const front = fixed(block('box front', [BOX_W, BOX_H, WALL_T], [BOX_X, wallY, sideZ], card));
    fixed(block('box back', [BOX_W, BOX_H, WALL_T], [BOX_X, wallY, -sideZ], card));
    fixed(block('box left', [WALL_T, BOX_H, BOX_D - 2 * WALL_T], [BOX_X - sideX, wallY, 0], card));
    fixed(block('box right', [WALL_T, BOX_H, BOX_D - 2 * WALL_T], [BOX_X + sideX, wallY, 0], card));
    tag(bottom, { subject: { from: 3.4, to: 6 } });
    tag(front, { subject: { from: 3.4, to: 6 } });

    const rim = WALL_T + BOX_H;
    const flap = 0.15;
    const flapAt = (angle: number) => ({ out: (Math.sin(angle) * flap) / 2, up: (Math.cos(angle) * flap) / 2 });
    [-1, 1].forEach((side) => {
      const angle = 2.1;
      const { out, up } = flapAt(angle);
      const mesh = block(
        `box flap ${side < 0 ? 'left' : 'right'}`,
        [WALL_T, flap, BOX_D - 0.02],
        [BOX_X + side * (BOX_W / 2 + out), rim + up, 0],
        card,
      );
      mesh.rotation.z = -side * angle;
      fixed(mesh);
    });
    [
      { name: 'front', side: 1, angle: 2.4 },
      { name: 'back', side: -1, angle: 0.15 },
    ].forEach(({ name, side, angle }) => {
      const { out, up } = flapAt(angle);
      const mesh = block(
        `box flap ${name}`,
        [BOX_W - 0.02, flap, WALL_T],
        [BOX_X, rim + up, side * (BOX_D / 2 - WALL_T / 2 + out)],
        card,
      );
      mesh.rotation.x = side * angle;
      fixed(mesh);
    });
    const tape = block('box tape', [0.07, BOX_H, 0.001], [BOX_X, wallY, BOX_D / 2 + 0.0006], mat(0xd9bd84, 0.4));
    tape.castShadow = false;
    scene.add(tape);

    // Set dressing
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.055, 0.12, 32), mat(0xc8673f, 0.85));
    pot.name = 'plant pot';
    pot.position.set(-1.27, SHELF_TOP + 0.06, -0.06);
    pot.castShadow = true;
    pot.receiveShadow = true;
    scene.add(pot);
    const leafMat = mat(0x4f8a4c, 0.7);
    for (let i = 0; i < 11; i += 1) {
      const angle = i * 2.4;
      const lean = 0.25 + (i % 4) * 0.14;
      const length = 0.07 + (i % 3) * 0.018;
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), leafMat);
      leaf.name = `leaf ${i}`;
      leaf.scale.set(0.022, length, 0.008);
      leaf.rotation.set(Math.sin(angle) * lean, 0, -Math.cos(angle) * lean, 'XZY');
      leaf.position
        .set(0, length * 0.9, 0)
        .applyEuler(leaf.rotation)
        .add(new THREE.Vector3(-1.27, SHELF_TOP + 0.11, -0.06));
      leaf.castShadow = true;
      scene.add(leaf);
    }

    const frame = (name: string, x: number, y: number, w: number, h: number, art: number, sun_: number) => {
      scene.add(block(`${name} frame`, [w, h, 0.025], [x, y, WALL_Z + 0.0125], mat(0x3a2a20, 0.5)));
      scene.add(block(`${name} mat`, [w - 0.05, h - 0.05, 0.004], [x, y, WALL_Z + 0.027], mat(0xf2eadb)));
      scene.add(block(`${name} art`, [w - 0.13, h - 0.13, 0.003], [x, y, WALL_Z + 0.0305], mat(art)));
      const dot = new THREE.Mesh(new THREE.CircleGeometry(Math.min(w, h) * 0.13, 32), mat(sun_));
      dot.name = `${name} dot`;
      dot.position.set(x + w * 0.08, y + h * 0.08, WALL_Z + 0.033);
      scene.add(dot);
    };
    frame('large print', -0.45, 1.52, 0.46, 0.36, 0x2f5d73, 0xf0b35a);
    frame('small print', 0.2, 1.47, 0.26, 0.32, 0xd9774f, 0xf6e3b4);
    frame('tall print', 0.95, 1.5, 0.28, 0.38, 0x49684f, 0xe9d9a8);

    const rug = block('rug', [1.3, 0.006, 0.85], [-0.25, 0.003, 0.35], mat(0x9b3f3a, 1));
    rug.castShadow = false;
    scene.add(rug);

    // Camera
    camera.fov = 40;
    camera.near = 0.05;
    camera.far = 30;
    camera.updateProjectionMatrix();
    const target = new THREE.Vector3();
    const aim = (time: number) => {
      sample(time, (key) => key.pos, camera.position);
      camera.lookAt(sample(time, (key) => key.look, target));
    };
    aim(0);
    onFrame(aim);
  },
};
