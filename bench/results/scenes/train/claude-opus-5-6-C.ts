import * as THREE from 'three';

// Track: the wheels roll on RAIL_TOP, the flanges run just inside the rails.
const RAIL_TOP = 0.06;
const BED_TOP = 0.02;
const RAIL_Z = 0.12;
const TRACK_LENGTH = 24;
const TRACK_X = 2.5;

// Train
const WHEEL_RADIUS = 0.065;
const DECK_Y = 0.225;
const START_X = -3.2;
const SPEED = 1.7;
const NOSE = 0.37; // distance from the train's origin to its front

// Wall
const WALL_X = 1.4;
const BLOCK = 0.16;
const PITCH = 0.162;
const ROWS = 5;

// Expected train motion, used by the camera and the wheel rotation.
const HIT_TIME = (WALL_X - BLOCK / 2 - NOSE - START_X) / SPEED;
const SPEED_KEPT = 0.93;

function trainX(time: number): number {
  const before = Math.min(time, HIT_TIME);
  const after = Math.max(time - HIT_TIME, 0);
  return START_X + SPEED * (before + SPEED_KEPT * after);
}

export default {
  id: 'toy-train-crash',
  title: 'A toy train crashes through a wall of blocks',
  prompt:
    'A toy train drives along a straight track and crashes through a wall of blocks. The camera travels alongside the train.',
  duration: 6,
  fps: 30,
  aspect: 16 / 9,
  build({ scene, camera, body, tag, onFrame }) {
    const paint = (color: number, roughness = 0.55, metalness = 0) =>
      new THREE.MeshStandardMaterial({ color, roughness, metalness });

    const red = paint(0xd23b2f, 0.4);
    const blue = paint(0x2f6fb5, 0.4);
    const yellow = paint(0xf2b632, 0.45);
    const green = paint(0x4a9a5b, 0.45);
    const cream = paint(0xf6ead2, 0.6);
    const dark = paint(0x2b2d33, 0.5);
    const gold = paint(0xe0a93a, 0.3, 0.4);
    const steel = paint(0xa9adb5, 0.35, 0.6);
    const wood = paint(0xb98552, 0.8);

    const add = (
      parent: THREE.Object3D,
      name: string,
      geometry: THREE.BufferGeometry,
      material: THREE.Material,
      x: number,
      y: number,
      z: number,
    ) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = name;
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    };
    const box = (x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z);

    // --- Light and air ---
    const sky = new THREE.Color(0xf3dfc4);
    scene.background = sky;
    scene.fog = new THREE.Fog(sky, 7, 20);

    const sun = new THREE.DirectionalLight(0xfff1dc, 2.8);
    sun.name = 'sun';
    sun.position.set(5, 8, 6);
    sun.target.position.set(2, 0, 0);
    sun.castShadow = true;
    sun.shadow.mapSize.set(4096, 4096);
    sun.shadow.camera.left = -9;
    sun.shadow.camera.right = 9;
    sun.shadow.camera.top = 7;
    sun.shadow.camera.bottom = -7;
    sun.shadow.camera.near = 0.5;
    sun.shadow.camera.far = 25;
    sun.shadow.normalBias = 0.01;
    scene.add(sun, sun.target, new THREE.HemisphereLight(0xffffff, 0xd9b48c, 1.1));

    // --- Floor and track ---
    const floor = add(scene, 'floor', box(70, 0.2, 50), paint(0xdcb88a, 0.9), TRACK_X, -0.1, 0);
    floor.castShadow = false;
    body(floor, { type: 'fixed', friction: 0.6 });

    const bed = add(
      scene,
      'track-bed',
      box(TRACK_LENGTH, BED_TOP, 0.5),
      paint(0xc9a274, 0.9),
      TRACK_X,
      BED_TOP / 2,
      0,
    );
    body(bed, { type: 'fixed', friction: 0.6 });

    const tieGeometry = box(0.09, 0.022, 0.46);
    const tieMaterial = paint(0x8a5a36, 0.85);
    const tieCount = Math.floor(TRACK_LENGTH / 0.25);
    for (let i = 0; i < tieCount; i++) {
      const x = TRACK_X - TRACK_LENGTH / 2 + 0.125 + i * 0.25;
      add(scene, `tie-${i}`, tieGeometry, tieMaterial, x, 0.013, 0);
    }

    const railHeight = RAIL_TOP - BED_TOP;
    for (const side of [-1, 1]) {
      const rail = add(
        scene,
        side < 0 ? 'rail-far' : 'rail-near',
        box(TRACK_LENGTH, railHeight, 0.03),
        steel,
        TRACK_X,
        BED_TOP + railHeight / 2,
        side * RAIL_Z,
      );
      body(rail, { type: 'fixed', friction: 0 });
    }

    // --- Level crossing: a flat base for the wall, flush with the rails ---
    // Wide gaps on both sides of each rail let the wheels and flanges pass freely.
    const slabBottom = 0.024;
    const slabHeight = RAIL_TOP - slabBottom;
    const slabY = slabBottom + slabHeight / 2;
    const panel = add(
      scene,
      'crossing-middle',
      box(0.5, slabHeight, 0.1),
      wood,
      WALL_X,
      slabY,
      0,
    );
    body(panel, { type: 'fixed', friction: 0.6 });
    for (const side of [-1, 1]) {
      const name = side < 0 ? 'crossing-far' : 'crossing-near';
      const slab = add(scene, name, box(0.5, slabHeight, 0.57), wood, WALL_X, slabY, side * 0.465);
      add(slab, `${name}-base`, box(0.5, slabBottom, 0.49), wood, 0, slabBottom / 2 - slabY, side * 0.04);
      body(slab, { type: 'fixed', friction: 0.6 });
    }

    // --- Wall of blocks, laid like bricks with half blocks at the ends ---
    const blockMaterials = [red, yellow, blue, cream, green];
    const fullBlock = box(BLOCK, BLOCK, BLOCK);
    const halfBlock = box(BLOCK, BLOCK, PITCH / 2 - 0.002);
    const addBlock = (row: number, column: number, z: number, half: boolean) => {
      const block = add(
        scene,
        `block-${row}-${column}`,
        half ? halfBlock : fullBlock,
        blockMaterials[(row * 2 + column) % blockMaterials.length],
        WALL_X,
        RAIL_TOP + BLOCK * (row + 0.5),
        z,
      );
      body(block, {
        type: 'dynamic',
        mass: half ? 0.075 : 0.15,
        friction: 0.6,
        restitution: 0.1,
        angularDamping: 0.3,
      });
    };
    for (let row = 0; row < ROWS; row++) {
      if (row % 2 === 0) {
        for (let i = 0; i < 7; i++) addBlock(row, i, (i - 3) * PITCH, false);
      } else {
        addBlock(row, 0, -3.25 * PITCH, true);
        for (let i = 0; i < 6; i++) addBlock(row, i + 1, (i - 2.5) * PITCH, false);
        addBlock(row, 7, 3.25 * PITCH, true);
      }
    }

    // --- Train: locomotive and two wagons, one rigid body on a straight track ---
    const train = add(scene, 'train', box(0.64, 0.04, 0.32), dark, START_X, DECK_Y, 0);
    // Places a part using its height above the floor.
    const part = (
      name: string,
      geometry: THREE.BufferGeometry,
      material: THREE.Material,
      x: number,
      height: number,
      z = 0,
    ) => add(train, name, geometry, material, x, height - DECK_Y, z);

    const wheels: THREE.Group[] = [];
    const treadGeometry = new THREE.CylinderGeometry(WHEEL_RADIUS, WHEEL_RADIUS, 0.034, 32);
    const flangeGeometry = new THREE.CylinderGeometry(
      WHEEL_RADIUS + 0.012,
      WHEEL_RADIUS + 0.012,
      0.012,
      32,
    );
    const spokeGeometry = box(0.1, 0.014, 0.004);
    const addAxle = (name: string, x: number, material: THREE.Material) => {
      for (const side of [-1, 1]) {
        const wheel = new THREE.Group();
        wheel.name = `${name}-${side < 0 ? 'far' : 'near'}`;
        wheel.position.set(x, RAIL_TOP + WHEEL_RADIUS - DECK_Y, 0);
        train.add(wheel);
        const tread = add(wheel, `${wheel.name}-tread`, treadGeometry, material, 0, 0, side * 0.117);
        tread.rotation.x = Math.PI / 2;
        const flange = add(wheel, `${wheel.name}-flange`, flangeGeometry, dark, 0, 0, side * 0.094);
        flange.rotation.x = Math.PI / 2;
        for (let i = 0; i < 2; i++) {
          const spoke = add(
            wheel,
            `${wheel.name}-spoke-${i}`,
            spokeGeometry,
            cream,
            0,
            0,
            side * 0.135,
          );
          spoke.rotation.z = (i * Math.PI) / 2;
        }
        wheels.push(wheel);
      }
    };

    // Locomotive
    part('loco-frame', box(0.6, 0.1, 0.16), dark, 0, 0.155);
    const boiler = part('boiler', new THREE.CylinderGeometry(0.11, 0.11, 0.38, 40), red, 0.1, 0.355);
    boiler.rotation.z = Math.PI / 2;
    const boilerFront = part(
      'boiler-front',
      new THREE.CylinderGeometry(0.095, 0.095, 0.02, 40),
      dark,
      0.3,
      0.355,
    );
    boilerFront.rotation.z = Math.PI / 2;
    const lamp = part('lamp', new THREE.CylinderGeometry(0.03, 0.03, 0.02, 24), gold, 0.315, 0.38);
    lamp.rotation.z = Math.PI / 2;
    for (const x of [0, 0.17]) {
      const band = part(
        `boiler-band-${x}`,
        new THREE.CylinderGeometry(0.114, 0.114, 0.018, 40),
        gold,
        x,
        0.355,
      );
      band.rotation.z = Math.PI / 2;
    }
    part('chimney', new THREE.CylinderGeometry(0.05, 0.034, 0.14, 28), dark, 0.22, 0.52);
    part('steam-dome', new THREE.SphereGeometry(0.045, 28, 18), gold, 0.07, 0.465);
    part('cab', box(0.2, 0.28, 0.28), blue, -0.21, 0.385);
    part('cab-roof', box(0.26, 0.025, 0.34), yellow, -0.21, 0.5375);
    for (const side of [-1, 1]) {
      part(
        side < 0 ? 'cab-window-far' : 'cab-window-near',
        box(0.11, 0.1, 0.006),
        cream,
        -0.21,
        0.44,
        side * 0.142,
      );
    }
    // The low, wide plough keeps blocks from getting under the wheels.
    part('plough', box(0.05, 0.14, 0.32), yellow, 0.345, 0.15);
    addAxle('loco-wheel-front', 0.2, red);
    addAxle('loco-wheel-middle', 0, red);
    addAxle('loco-wheel-rear', -0.2, red);

    // Wagons
    const addWagon = (name: string, x: number, material: THREE.Material, wheelMaterial: THREE.Material) => {
      part(`${name}-coupler`, box(0.09, 0.03, 0.05), steel, x + 0.285, 0.225);
      part(`${name}-deck`, box(0.5, 0.04, 0.3), dark, x, DECK_Y);
      part(`${name}-frame`, box(0.44, 0.1, 0.16), dark, x, 0.155);
      part(`${name}-body`, box(0.46, 0.15, 0.27), material, x, 0.32);
      addAxle(`${name}-wheel-front`, x + 0.15, wheelMaterial);
      addAxle(`${name}-wheel-rear`, x - 0.15, wheelMaterial);
    };
    addWagon('cargo-wagon', -0.64, yellow, blue);
    const cargo = [red, green, blue];
    cargo.forEach((material, i) => {
      part(
        `cargo-ball-${i}`,
        new THREE.SphereGeometry(0.07, 28, 18),
        material,
        -0.64 + (i - 1) * 0.143,
        0.42,
      );
    });
    addWagon('passenger-wagon', -1.21, green, yellow);
    part('passenger-cabin', box(0.42, 0.1, 0.25), cream, -1.21, 0.445);
    part('passenger-roof', box(0.5, 0.025, 0.31), red, -1.21, 0.5075);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        part(
          `passenger-window-${side < 0 ? 'far' : 'near'}-${i}`,
          box(0.08, 0.06, 0.006),
          dark,
          -1.21 + (i - 1) * 0.13,
          0.445,
          side * 0.127,
        );
      }
    }

    // Much heavier than the wall, so it ploughs through and keeps most of its speed.
    body(train, {
      type: 'dynamic',
      mass: 80,
      friction: 0,
      restitution: 0,
      velocity: [SPEED, 0, 0],
    });
    tag(train, { subject: true });

    // --- Toy landscape behind the track, which makes the speed readable ---
    const addTree = (index: number, x: number, z: number, size: number) => {
      const tree = new THREE.Group();
      tree.name = `tree-${index}`;
      tree.position.set(x, 0, z);
      tree.scale.setScalar(size);
      scene.add(tree);
      add(tree, `tree-${index}-trunk`, new THREE.CylinderGeometry(0.05, 0.06, 0.25, 16), tieMaterial, 0, 0.125, 0);
      add(tree, `tree-${index}-lower`, new THREE.ConeGeometry(0.3, 0.5, 28), green, 0, 0.5, 0);
      add(tree, `tree-${index}-upper`, new THREE.ConeGeometry(0.22, 0.42, 28), green, 0, 0.78, 0);
    };
    for (let i = 0; i < 15; i++) {
      addTree(i, -7 + i * 1.35, -2.3 - (i % 3) * 0.65, 0.85 + ((i * 7) % 5) * 0.1);
    }

    const houseColors = [cream, blue, yellow, red];
    houseColors.forEach((material, i) => {
      const house = new THREE.Group();
      house.name = `house-${i}`;
      house.position.set(-4.5 + i * 4.1, 0, -4.9);
      scene.add(house);
      add(house, `house-${i}-walls`, box(1, 0.8, 0.8), material, 0, 0.4, 0);
      const roof = add(
        house,
        `house-${i}-roof`,
        new THREE.ConeGeometry(0.82, 0.55, 4),
        material === red ? dark : red,
        0,
        1.075,
        0,
      );
      roof.rotation.y = Math.PI / 4;
      add(house, `house-${i}-door`, box(0.2, 0.4, 0.02), wood, 0, 0.2, 0.41);
    });

    // --- Camera: alongside the train, first a little behind, then a little ahead ---
    camera.fov = 40;
    camera.near = 0.05;
    camera.far = 60;
    camera.updateProjectionMatrix();

    onFrame((time) => {
      const x = trainX(time);
      const middle = x - 0.55;
      const pass = THREE.MathUtils.smoothstep(time, HIT_TIME + 0.6, 6);

      camera.position.set(
        middle + THREE.MathUtils.lerp(-0.6, 0.55, pass),
        THREE.MathUtils.lerp(1.15, 1.0, pass),
        3.0,
      );
      camera.lookAt(middle + THREE.MathUtils.lerp(0.35, 0.05, pass), 0.32, 0);

      const angle = -(x - START_X) / WHEEL_RADIUS;
      for (const wheel of wheels) wheel.rotation.z = angle;
    });
  },
};
