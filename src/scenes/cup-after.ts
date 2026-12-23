import * as THREE from 'three';

const TABLE_Y = 0.75;
const DURATION = 7;
const BALL_R = 0.06;
const CUP_H = 0.118;
const LANE_Z = 0.16;

type Vec3 = [number, number, number];

const mat = (color: number, roughness = 0.7, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness, ...extra });

function mesh(
  name: string,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  position: Vec3,
  parent: THREE.Object3D,
): THREE.Mesh {
  const m = new THREE.Mesh(geometry, material);
  m.name = name;
  m.position.set(...position);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);

const lathe = (profile: [number, number][], segments = 48) =>
  new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), segments);

/** Apple with dimples at both ends and a red-to-yellow blush painted per vertex. */
function appleGeometry(phase: number): THREE.BufferGeometry {
  const geometry = lathe([
    [0, 0.012], [0.018, 0.002], [0.036, 0.01], [0.05, 0.032], [0.053, 0.054],
    [0.047, 0.076], [0.032, 0.09], [0.016, 0.091], [0, 0.08],
  ]);
  geometry.translate(0, -0.046, 0);
  const red = new THREE.Color(0xb5161c);
  const yellow = new THREE.Color(0xe3a52b);
  const p = geometry.attributes.position!;
  const colors: number[] = [];
  for (let i = 0; i < p.count; i++) {
    const angle = Math.atan2(p.getZ(i), p.getX(i));
    const blush = 0.5 + 0.5 * Math.sin(angle + phase);
    const streak = 0.08 * Math.sin(angle * 17 + p.getY(i) * 90);
    const c = red.clone().lerp(yellow, THREE.MathUtils.clamp(blush ** 3 + streak, 0, 1));
    colors.push(c.r, c.g, c.b);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geometry;
}

function addApple(scene: THREE.Scene, index: number, position: Vec3, tilt: Vec3) {
  const skin = mat(0xffffff, 0.32, { vertexColors: true, side: THREE.DoubleSide });
  const apple = mesh(`apple-${index}`, appleGeometry(index * 1.9), skin, position, scene);
  apple.rotation.set(...tilt);
  const stem = mesh('stem', new THREE.CylinderGeometry(0.0025, 0.0035, 0.032, 8), mat(0x4a2f17), [0.003, 0.048, 0], apple);
  stem.rotation.z = -0.25;
  const leaf = mesh('leaf', new THREE.SphereGeometry(0.017, 16, 8), mat(0x3f7a2a, 0.55), [0.022, 0.056, 0], apple);
  leaf.scale.set(1.3, 0.16, 0.65);
  leaf.rotation.z = 0.35;
}

function buildRoom(scene: THREE.Scene) {
  const tileA = mat(0xd9cbb2, 0.55);
  const tileB = mat(0x9a6f55, 0.55);
  const size = 0.4;
  for (let ix = -7; ix < 9; ix++) {
    for (let iz = -5; iz < 9; iz++) {
      const tile = mesh(`tile-${ix}-${iz}`, box(size - 0.006, 0.01, size - 0.006),
        (ix + iz) % 2 === 0 ? tileA : tileB, [(ix + 0.5) * size, -0.0052, (iz + 0.5) * size], scene);
      tile.castShadow = false;
    }
  }

  mesh('back-wall', box(7, 2.8, 0.1), mat(0x8fa89c, 0.95), [0.4, 1.4, -1.85], scene);
  mesh('side-wall', box(0.1, 2.8, 5.5), mat(0xc9bda6, 0.95), [-2.35, 1.4, 0.9], scene);

  const cabinet = mat(0xefe7d6, 0.6);
  const brass = mat(0xb08d4f, 0.3, { metalness: 0.8 });
  mesh('counter-top', box(2.6, 0.06, 0.55), mat(0x5b4636, 0.4), [-0.5, 0.88, -1.52], scene);
  for (let i = 0; i < 4; i++) {
    const x = -1.46 + i * 0.64;
    mesh(`cabinet-${i}`, box(0.625, 0.85, 0.5), cabinet, [x, 0.425, -1.54], scene);
    mesh(`handle-${i}`, box(0.18, 0.018, 0.02), brass, [x, 0.72, -1.28], scene);
  }

  const frame = mat(0xf5f1e8, 0.5);
  mesh('window-sky', box(1.0, 0.8, 0.02), mat(0xbfe0ff, 1, { emissive: 0x7fb4e8, emissiveIntensity: 0.6 }), [0.25, 1.65, -1.79], scene);
  for (const [i, y] of [1.24, 1.65, 2.06].entries()) mesh(`window-rail-${i}`, box(1.08, 0.045, 0.05), frame, [0.25, y, -1.77], scene);
  for (const [i, x] of [-0.27, 0.25, 0.77].entries()) mesh(`window-post-${i}`, box(0.045, 0.86, 0.05), frame, [x, 1.65, -1.77], scene);
}

export default {
  id: 'cup-after',
  title: 'A ball knocks a cup off the table',
  prompt: 'A kitchen table with a cup, a plate and apples. A ball rolls across the table and knocks the cup off, and it falls to the floor. The camera slowly circles the table.',
  duration: DURATION,
  fps: 30,
  aspect: 16 / 9,

  build({ scene, camera, body, tag, onFrame }: any) {
    scene.background = new THREE.Color(0x2b2622);

    scene.add(new THREE.HemisphereLight(0xfff1de, 0x6a5445, 1.2));
    const sun = new THREE.DirectionalLight(0xffe2b8, 2.4);
    sun.position.set(1.6, 3.0, 1.4);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -2.5, right: 2.5, top: 2.5, bottom: -2.5, near: 0.5, far: 8 });
    sun.shadow.bias = -0.0002;
    sun.shadow.normalBias = 0.008;
    scene.add(sun);
    const lamp = new THREE.PointLight(0xffc98a, 1.2, 5);
    lamp.position.set(-0.5, 1.8, 0.2);
    scene.add(lamp);

    buildRoom(scene);

    const floor = mesh('floor', box(8, 0.2, 8), mat(0x6e5a4a), [0, -0.11, 0], scene);
    floor.position.y = -0.1;
    floor.visible = false;
    body(floor, { type: 'fixed', friction: 0.7, restitution: 0.25 });

    // Table
    const wood = mat(0xa9703f, 0.5);
    const darkWood = mat(0x70451f, 0.6);
    const top = mesh('table-top', box(1.6, 0.05, 0.9), wood, [0, TABLE_Y - 0.025, 0], scene);
    body(top, { type: 'fixed', friction: 0.3, restitution: 0.1 });
    for (let i = 1; i < 6; i++) {
      const seam = mesh(`seam-${i}`, box(1.6, 0.001, 0.003), darkWood, [0, TABLE_Y - 0.0002, -0.45 + i * 0.15], scene);
      seam.castShadow = false;
    }
    const legs: [number, number][] = [[-0.71, -0.36], [0.71, -0.36], [-0.71, 0.36], [0.71, 0.36]];
    for (const [i, [x, z]] of legs.entries()) {
      const leg = mesh(`table-leg-${i}`, box(0.07, 0.7, 0.07), darkWood, [x, 0.35, z], scene);
      body(leg, { type: 'fixed' });
    }
    mesh('apron-front', box(1.35, 0.08, 0.025), darkWood, [0, 0.66, 0.36], scene);
    mesh('apron-back', box(1.35, 0.08, 0.025), darkWood, [0, 0.66, -0.36], scene);
    mesh('apron-left', box(0.025, 0.08, 0.65), darkWood, [-0.71, 0.66, 0], scene);
    mesh('apron-right', box(0.025, 0.08, 0.65), darkWood, [0.71, 0.66, 0], scene);
    tag(top, { subject: true });

    // Plate with apples, set back from the ball's lane
    const porcelain = mat(0xf4f1ea, 0.2, { side: THREE.DoubleSide });
    const plate = mesh('plate', lathe([
      [0, 0], [0.11, 0], [0.125, 0.006], [0.175, 0.024], [0.178, 0.029], [0.17, 0.03], [0.122, 0.013], [0, 0.011],
    ]), porcelain, [-0.12, TABLE_Y + 0.001, -0.2], scene);
    const rim = mesh('plate-rim', new THREE.TorusGeometry(0.162, 0.0035, 8, 64), mat(0x2f5d8a, 0.25), [0, 0.028, 0], plate);
    rim.rotation.x = Math.PI / 2;

    addApple(scene, 0, [-0.19, TABLE_Y + 0.056, -0.22], [0.1, 0.4, 0.12]);
    addApple(scene, 1, [-0.07, TABLE_Y + 0.056, -0.25], [-0.08, 2.1, -0.15]);
    addApple(scene, 2, [-0.09, TABLE_Y + 0.056, -0.14], [0.18, 4.0, 0.05]);
    addApple(scene, 3, [0.24, TABLE_Y + 0.046, -0.24], [0, 1.2, 0]);

    // Cup: the lathe is centred on its own middle so the physics body pivots correctly
    const cupGeometry = lathe([
      [0, 0], [0.04, 0], [0.048, 0.009], [0.055, 0.114], [0.052, CUP_H], [0.048, 0.114], [0.042, 0.016], [0, 0.013],
    ]);
    cupGeometry.translate(0, -CUP_H / 2, 0);
    const glaze = mat(0x1f6f8b, 0.22, { side: THREE.DoubleSide });
    const cup = mesh('cup', cupGeometry, glaze, [0.69, TABLE_Y + CUP_H / 2 + 0.001, LANE_Z + 0.008], scene);
    const handle = mesh('cup-handle', new THREE.TorusGeometry(0.031, 0.008, 12, 32, Math.PI * 1.2), glaze, [0, 0.002, 0.052], cup);
    handle.rotation.set(0, -Math.PI / 2, -Math.PI * 0.6);
    const band = mesh('cup-band', new THREE.TorusGeometry(0.0535, 0.0025, 8, 48), porcelain, [0, 0.03, 0], cup);
    band.rotation.x = Math.PI / 2;
    const coffee = mesh('coffee', new THREE.CircleGeometry(0.047, 40), mat(0x3a1f0f, 0.15), [0, 0.038, 0], cup);
    coffee.rotation.x = -Math.PI / 2;
    body(cup, { type: 'dynamic', mass: 0.15, friction: 0.22, restitution: 0.2 });
    tag(cup, { subject: true });

    // Ball, with seams so that its rolling is visible
    const ball = mesh('ball', new THREE.SphereGeometry(BALL_R, 40, 28), mat(0xd9342b, 0.4),
      [-0.66, TABLE_Y + BALL_R + 0.001, LANE_Z], scene);
    const stripe = mat(0xfff4e0, 0.45);
    for (const [i, rotation] of ([[0, 0, 0], [Math.PI / 2, 0, 0], [0, Math.PI / 2, 0]] as Vec3[]).entries()) {
      const ring = mesh(`ball-stripe-${i}`, new THREE.TorusGeometry(BALL_R - 0.0015, 0.0028, 8, 64), stripe, [0, 0, 0], ball);
      ring.rotation.set(...rotation);
    }
    body(ball, { type: 'dynamic', mass: 0.45, friction: 0.5, restitution: 0.4, angularDamping: 1.2, velocity: [1.55, 0, 0] });
    tag(ball, { subject: true });

    // Coffee spill: appears where the cup first reaches the floor
    const spillMaterial = mat(0x3a1f0f, 0.08, { transparent: true, opacity: 0.92 });
    const spill = new THREE.Group();
    spill.name = 'coffee-spill';
    spill.visible = false;
    scene.add(spill);
    const blobs: [number, number, number][] = [
      [0, 0, 0.11], [0.09, 0.03, 0.065], [-0.05, 0.08, 0.055], [0.04, -0.09, 0.048],
      [0.19, 0.07, 0.022], [0.15, -0.11, 0.015], [-0.14, 0.12, 0.012], [0.24, -0.02, 0.01],
    ];
    blobs.forEach(([x, z, r], i) => {
      const blob = mesh(`spill-${i}`, new THREE.CircleGeometry(r, 32), spillMaterial, [x, i * 0.00012, z], spill);
      blob.rotation.x = -Math.PI / 2;
      blob.castShadow = false;
    });

    let spillStart: number | null = null;
    const up = new THREE.Vector3();
    const target = new THREE.Vector3();

    camera.fov = 40;
    camera.updateProjectionMatrix();

    onFrame((time: number) => {
      if (spillStart !== null && time < spillStart) spillStart = null;
      if (spillStart === null && cup.position.y < 0.09) {
        spillStart = time;
        spill.position.set(cup.position.x, 0.002, cup.position.z);
      }
      spill.visible = spillStart !== null;
      if (spillStart !== null) {
        const grow = THREE.MathUtils.smoothstep(time - spillStart, 0, 0.9);
        spill.scale.setScalar(0.25 + 0.75 * grow);
      }
      up.set(0, 1, 0).applyQuaternion(cup.quaternion);
      coffee.visible = up.y > 0.6;

      // Slow orbit toward the end of the table where the cup drops
      const t = THREE.MathUtils.smootherstep(time / DURATION, 0, 1) * 0.6 + (time / DURATION) * 0.4;
      const angle = THREE.MathUtils.lerp(-0.3, 0.85, t);
      const radius = THREE.MathUtils.lerp(2.45, 2.8, t);
      target.set(THREE.MathUtils.lerp(0.05, 1.05, t), THREE.MathUtils.lerp(0.58, 0.35, t), 0);
      camera.position.set(
        target.x + Math.sin(angle) * radius,
        THREE.MathUtils.lerp(1.65, 1.7, t),
        target.z + Math.cos(angle) * radius,
      );
      camera.lookAt(target);
    });
  },
};
