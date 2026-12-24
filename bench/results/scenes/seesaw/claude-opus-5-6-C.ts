import * as THREE from 'three';

const DROP_HEIGHT = 0.8; // gap between the stone and the raised end of the plank

const LOG_RADIUS = 0.25;
const PLANK_LENGTH = 3.6;
const PLANK_THICKNESS = 0.1;
const PLANK_WIDTH = 0.7;
const CUBE_SIZE = 0.34;
const STONE_HALF = new THREE.Vector3(0.36, 0.28, 0.32);
const GAP = 0.002; // tiny clearance so nothing starts interpenetrating

/** A roughly hewn block: flat faces, with worn, irregular edges and corners. */
function createStoneGeometry(): THREE.BufferGeometry {
  const box = new THREE.BoxGeometry(2, 2, 2, 3, 3, 3);
  const positions = box.getAttribute('position');
  const p = new THREE.Vector3();

  for (let i = 0; i < positions.count; i++) {
    p.fromBufferAttribute(positions, i);
    const coords = [p.x, p.y, p.z];
    const extremes = coords.filter((c) => Math.abs(c) > 0.99).length;
    // Push the inner vertices outwards so that each face stays broad and flat.
    const [x, y, z] = coords.map((c) =>
      Math.abs(c) > 0.99 ? Math.sign(c) : Math.sign(c) * 0.72,
    );
    // Depends on position only, so duplicated vertices stay together.
    const noise = 0.5 + 0.5 * Math.sin(x * 12.3 + y * 27.1 + z * 41.7);
    let scale = 1;
    if (extremes === 2) scale = 0.93 - 0.05 * noise;
    if (extremes === 3) scale = 0.86 - 0.04 * noise;
    positions.setXYZ(
      i,
      x * scale * STONE_HALF.x,
      y * scale * STONE_HALF.y,
      z * scale * STONE_HALF.z,
    );
  }

  // A plain BufferGeometry, so the collider is the hull of the real shape.
  const geometry = box.toNonIndexed();
  geometry.computeVertexNormals();
  return geometry;
}

export default {
  id: 'seesaw-launch',
  title: 'A stone launches a cube from a seesaw',
  prompt:
    'A heavy stone drops onto one end of a seesaw and launches a small cube into the air. The camera stays still.',
  duration: 4,
  fps: 30,
  aspect: 16 / 9,
  build({ scene, camera, body, tag }) {
    // --- Backdrop and light ---
    const backdrop = new THREE.Color(0xdfe8ea);
    scene.background = backdrop;
    scene.fog = new THREE.Fog(backdrop, 16, 34);

    const sun = new THREE.DirectionalLight(0xfff1dc, 2.8);
    sun.name = 'sun';
    sun.position.set(4, 8, 6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -7;
    sun.shadow.camera.right = 7;
    sun.shadow.camera.top = 7;
    sun.shadow.camera.bottom = -7;
    sun.shadow.camera.near = 0.5;
    sun.shadow.camera.far = 25;
    sun.shadow.normalBias = 0.02;
    scene.add(sun, new THREE.HemisphereLight(0xf4faff, 0x8c8064, 1.1));

    // --- Ground ---
    const ground = new THREE.Mesh(
      new THREE.BoxGeometry(60, 0.5, 60),
      new THREE.MeshStandardMaterial({ color: 0xa9b58a, roughness: 1 }),
    );
    ground.name = 'ground';
    ground.position.y = -0.25;
    ground.receiveShadow = true;
    scene.add(ground);
    body(ground, { type: 'fixed', friction: 0.9, restitution: 0 });

    // --- Pivot: a log lying across the plank, held by two chocks ---
    const log = new THREE.Mesh(
      new THREE.CylinderGeometry(LOG_RADIUS, LOG_RADIUS, 1, 48),
      new THREE.MeshStandardMaterial({ color: 0x6b4a32, roughness: 0.9 }),
    );
    log.name = 'pivot-log';
    log.rotation.x = Math.PI / 2;
    log.position.y = LOG_RADIUS;
    log.castShadow = true;
    log.receiveShadow = true;
    scene.add(log);
    body(log, { type: 'fixed', friction: 1.2, restitution: 0 });

    const chockMaterial = new THREE.MeshStandardMaterial({
      color: 0x4d3626,
      roughness: 0.9,
    });
    for (const side of [-1, 1]) {
      const chock = new THREE.Mesh(
        new THREE.BoxGeometry(0.12, 0.1, 0.9),
        chockMaterial,
      );
      chock.name = side < 0 ? 'chock-left' : 'chock-right';
      chock.position.set(side * 0.262, 0.05, 0);
      chock.castShadow = true;
      chock.receiveShadow = true;
      scene.add(chock);
      body(chock, { type: 'fixed' });
    }

    // --- Starting pose: the right end of the plank rests on the ground ---
    // The plank is tangent to the log at its middle and touches the ground at
    // its lower right edge, which gives tan(tilt / 2) = radius / half length.
    const tilt = 2 * Math.atan(LOG_RADIUS / (PLANK_LENGTH / 2));
    const along = new THREE.Vector3(Math.cos(tilt), -Math.sin(tilt), 0);
    const normal = new THREE.Vector3(Math.sin(tilt), Math.cos(tilt), 0);
    const plankCenter = new THREE.Vector3(0, LOG_RADIUS, 0).addScaledVector(
      normal,
      LOG_RADIUS + PLANK_THICKNESS / 2 + GAP,
    );
    const abovePlank = (distance: number, height: number) =>
      plankCenter
        .clone()
        .addScaledVector(along, distance)
        .addScaledVector(normal, PLANK_THICKNESS / 2 + height + GAP);

    // --- Plank, with two cleats underneath that keep it on the log ---
    const plankMaterial = new THREE.MeshStandardMaterial({
      color: 0xd2a064,
      roughness: 0.75,
    });
    const plank = new THREE.Mesh(
      new THREE.BoxGeometry(PLANK_LENGTH, PLANK_THICKNESS, PLANK_WIDTH),
      plankMaterial,
    );
    plank.name = 'seesaw-plank';
    plank.position.copy(plankCenter);
    plank.rotation.z = -tilt;
    plank.castShadow = true;
    plank.receiveShadow = true;
    for (const side of [-1, 1]) {
      const cleat = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, 0.06, PLANK_WIDTH),
        plankMaterial,
      );
      cleat.name = side < 0 ? 'cleat-left' : 'cleat-right';
      cleat.position.set(side * 0.45, -PLANK_THICKNESS / 2 - 0.03, 0);
      cleat.castShadow = true;
      cleat.receiveShadow = true;
      plank.add(cleat);
    }
    scene.add(plank);
    body(plank, { type: 'dynamic', mass: 8, friction: 1, restitution: 0 });

    // --- Small cube waiting on the low end ---
    const cube = new THREE.Mesh(
      new THREE.BoxGeometry(CUBE_SIZE, CUBE_SIZE, CUBE_SIZE),
      new THREE.MeshStandardMaterial({ color: 0xe2442f, roughness: 0.45 }),
    );
    cube.name = 'small-cube';
    cube.position.copy(abovePlank(1.4, CUBE_SIZE / 2));
    cube.rotation.z = -tilt;
    cube.castShadow = true;
    cube.receiveShadow = true;
    scene.add(cube);
    body(cube, {
      type: 'dynamic',
      mass: 1,
      friction: 1,
      restitution: 0,
      angularDamping: 0.8,
    });
    tag(cube, { subject: true });

    // --- Heavy stone above the raised end ---
    const stone = new THREE.Mesh(
      createStoneGeometry(),
      new THREE.MeshStandardMaterial({
        color: 0x73777c,
        roughness: 0.95,
        flatShading: true,
      }),
    );
    stone.name = 'heavy-stone';
    // Far enough in from the end that its whole base lands on the plank.
    stone.position.copy(abovePlank(-1.3, STONE_HALF.y));
    stone.position.y += DROP_HEIGHT;
    stone.rotation.z = -tilt; // lands flat on the plank, so it stays put
    stone.castShadow = true;
    stone.receiveShadow = true;
    scene.add(stone);
    body(stone, {
      type: 'dynamic',
      mass: 60,
      friction: 1,
      restitution: 0,
      angularDamping: 2,
    });
    // The scene starts at the moment the stone is released.
    tag(stone, { subject: true, allow: ['floating'] });

    // --- Still camera, wide enough for the drop, the flight and the landing ---
    camera.fov = 40;
    camera.position.set(0.4, 2.4, 10.8);
    camera.lookAt(-0.8, 2.7, 0);
    camera.updateProjectionMatrix();
  },
};
