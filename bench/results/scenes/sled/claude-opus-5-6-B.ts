import * as THREE from 'three';

const SLOPE = THREE.MathUtils.degToRad(14);
const CURVE_STEPS = 4; // short segments easing the slope into the flat
const CURVE_STEP_LENGTH = 1.2;
const CURVE_Z = 4.75; // horizontal length of the eased part
const START_DISTANCE = 8.5; // sled start, measured up the straight slope
const START_SPEED = 2.5;
const IMPACT = 2.93; // seconds, when the sled reaches the snowman
const SNOWMAN_X = 0.1;
const SNOWMAN_Z = -2.7;

// Smooth approximation of the ground height, for the camera and the trees.
function groundY(z: number): number {
  if (z <= 0) return 0;
  const k = Math.tan(SLOPE);
  return z < CURVE_Z ? (k * z * z) / (2 * CURVE_Z) : k * (z - CURVE_Z / 2);
}

// Predicted sled position over time; eases to a stop after the impact.
function sledZ(time: number): number {
  if (time < 1.95) return 13 - 0.97 * (START_SPEED * time + 0.9485 * time * time);
  const t = Math.min(time, IMPACT) - 1.95;
  const z = 4.75 - 6.02 * t - 0.36 * t * t;
  if (time <= IMPACT) return z;
  return z - 3.72 * (1 - Math.exp(-1.8 * (time - IMPACT)));
}

// Deterministic pseudo-random number in [0, 1).
function hash(n: number): number {
  const x = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return x - Math.floor(x);
}

// A snowball with a flattened top and bottom, so that it stacks stably.
function snowballGeometry(radius: number, halfHeight: number): THREE.LatheGeometry {
  const limit = Math.asin(halfHeight / radius);
  const points = [new THREE.Vector2(0, -halfHeight)];
  for (let i = 0; i <= 12; i++) {
    const a = -limit + (2 * limit * i) / 12;
    points.push(new THREE.Vector2(radius * Math.cos(a), radius * Math.sin(a)));
  }
  points.push(new THREE.Vector2(0, halfHeight));
  return new THREE.LatheGeometry(points, 28);
}

export default {
  id: 'sled-snowman',
  title: 'A sled ploughs into a snowman',
  prompt:
    'A sled slides down a snowy slope and ploughs into a snowman, knocking it apart. The camera follows behind the sled.',
  duration: 6,
  fps: 30,
  aspect: 16 / 9,
  build({ scene, camera, body, tag, onFrame }) {
    scene.background = new THREE.Color(0xbfd8ec);
    scene.fog = new THREE.Fog(0xbfd8ec, 25, 85);

    const sun = new THREE.DirectionalLight(0xfff0d8, 2.3);
    sun.name = 'sun';
    sun.position.set(-14, 20, 14);
    sun.target.position.set(0, 0, 3);
    sun.castShadow = true;
    sun.shadow.mapSize.set(4096, 4096);
    sun.shadow.camera.left = -18;
    sun.shadow.camera.right = 18;
    sun.shadow.camera.top = 18;
    sun.shadow.camera.bottom = -18;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 70;
    sun.shadow.normalBias = 0.03;
    scene.add(sun, sun.target, new THREE.HemisphereLight(0xdcecff, 0xb8c8dc, 1.0));

    const material = (color: number, roughness = 0.8) =>
      new THREE.MeshStandardMaterial({ color, roughness });
    const groundSnow = material(0xd3e0ee, 0.95);
    const ballSnow = material(0xffffff, 0.9);
    const wood = material(0xa8683a);
    const darkWood = material(0x5a3a24);
    const red = material(0xc4272e, 0.6);
    const coal = material(0x1c1c22, 0.7);
    const carrot = material(0xef7d22);

    const add = (
      parent: THREE.Object3D,
      name: string,
      geometry: THREE.BufferGeometry,
      mat: THREE.Material,
      position: [number, number, number],
      rotation: [number, number, number] = [0, 0, 0],
    ) => {
      const mesh = new THREE.Mesh(geometry, mat);
      mesh.name = name;
      mesh.position.set(...position);
      mesh.rotation.set(...rotation);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    };

    // --- Ground: a flat field, an eased curve and the straight slope ---
    const field = add(
      scene, 'snow-field', new THREE.BoxGeometry(60, 1, 90), groundSnow, [0, -0.5, -45],
    );
    field.castShadow = false;
    body(field, { type: 'fixed', friction: 0.4, restitution: 0 });

    const foot = new THREE.Vector3(0, 0, 0);
    const addSlope = (name: string, angle: number, length: number) => {
      const up = new THREE.Vector3(0, Math.sin(angle), Math.cos(angle));
      const normal = new THREE.Vector3(0, Math.cos(angle), -Math.sin(angle));
      const overlap = 0.1; // tucked under the previous segment to hide the seam
      const center = foot
        .clone()
        .addScaledVector(up, (length - overlap) / 2)
        .addScaledVector(normal, -0.5);
      const slope = add(
        scene, name, new THREE.BoxGeometry(60, 1, length + overlap), groundSnow,
        [center.x, center.y, center.z], [-angle, 0, 0],
      );
      slope.castShadow = false;
      body(slope, { type: 'fixed', friction: 0.05, restitution: 0 });
      foot.addScaledVector(up, length);
    };
    for (let i = 1; i <= CURVE_STEPS; i++) {
      addSlope(`slope-curve-${i}`, (SLOPE * i) / (CURVE_STEPS + 1), CURVE_STEP_LENGTH);
    }
    const slopeFoot = foot.clone();
    addSlope('slope', SLOPE, 32);

    // --- Sled: its front points to -z ---
    const uphill = new THREE.Vector3(0, Math.sin(SLOPE), Math.cos(SLOPE));
    const slopeNormal = new THREE.Vector3(0, Math.cos(SLOPE), -Math.sin(SLOPE));
    const start = slopeFoot
      .clone()
      .addScaledVector(uphill, START_DISTANCE)
      .addScaledVector(slopeNormal, 0.202);
    const sled = add(
      scene, 'sled', new THREE.BoxGeometry(0.62, 0.04, 1.1), wood,
      [start.x, start.y, start.z], [-SLOPE, 0, 0],
    );
    for (const side of [-1, 1]) {
      const label = side < 0 ? 'left' : 'right';
      const x = side * 0.25;
      add(sled, `runner-${label}`, new THREE.BoxGeometry(0.05, 0.06, 1.2), darkWood, [x, -0.17, 0]);
      for (const z of [-0.4, 0.4]) {
        add(
          sled, `strut-${label}-${z < 0 ? 'front' : 'back'}`,
          new THREE.BoxGeometry(0.05, 0.13, 0.05), darkWood, [x, -0.08, z],
        );
      }
      add(
        sled, `runner-tip-${label}`, new THREE.BoxGeometry(0.05, 0.06, 0.32), darkWood,
        [x, -0.084, -0.723], [THREE.MathUtils.degToRad(35), 0, 0],
      );
      add(
        sled, `deck-stripe-${label}`, new THREE.BoxGeometry(0.09, 0.02, 1.1), red,
        [side * 0.17, 0.03, 0],
      );
    }
    add(
      sled, 'sled-prow', new THREE.BoxGeometry(0.58, 0.05, 0.32), red,
      [0, 0.147, -0.885], [THREE.MathUtils.degToRad(75), 0, 0],
    );
    add(
      sled, 'sled-crossbar', new THREE.CylinderGeometry(0.035, 0.035, 0.68, 16), darkWood,
      [0, 0.3, -0.925], [0, 0, Math.PI / 2],
    );
    body(sled, {
      type: 'dynamic',
      mass: 42,
      friction: 0.05,
      restitution: 0.05,
      velocity: [0, -START_SPEED * uphill.y, -START_SPEED * uphill.z],
      angularDamping: 0.4,
    });
    tag(sled, { subject: true });

    // --- Snowman: loose parts stacked on the flat, facing the sled ---
    const base = add(
      scene, 'snowman-base', snowballGeometry(0.5, 0.4), ballSnow, [SNOWMAN_X, 0.4, SNOWMAN_Z],
    );
    body(base, { type: 'dynamic', mass: 20, friction: 0.8, restitution: 0.05, angularDamping: 0.8 });

    const torso = add(
      scene, 'snowman-torso', snowballGeometry(0.37, 0.3), ballSnow, [SNOWMAN_X, 1.1, SNOWMAN_Z],
    );
    for (const y of [-0.12, 0.02]) {
      add(
        torso, `button-${y < 0 ? 'lower' : 'upper'}`, new THREE.SphereGeometry(0.032, 12, 8), coal,
        [0, y, Math.sqrt(0.37 * 0.37 - y * y)],
      );
    }
    for (const side of [-1, 1]) {
      add(
        torso, `arm-${side < 0 ? 'left' : 'right'}`,
        new THREE.CylinderGeometry(0.014, 0.022, 0.55, 8), darkWood,
        [side * 0.55, 0.12, 0], [0, 0, -side * 1.13],
      );
    }
    add(torso, 'scarf', new THREE.CylinderGeometry(0.23, 0.23, 0.07, 28), red, [0, 0.335, 0]);
    add(
      torso, 'scarf-tail', new THREE.BoxGeometry(0.1, 0.3, 0.035), red,
      [0.13, 0.19, 0.29], [-0.5, 0, 0],
    );
    body(torso, { type: 'dynamic', mass: 9, friction: 0.8, restitution: 0.05, angularDamping: 0.8 });
    tag(torso, { subject: { from: 0, to: 2.8 } });

    const head = add(
      scene, 'snowman-head', snowballGeometry(0.26, 0.21), ballSnow, [SNOWMAN_X, 1.68, SNOWMAN_Z],
    );
    for (const side of [-1, 1]) {
      add(
        head, `eye-${side < 0 ? 'left' : 'right'}`, new THREE.SphereGeometry(0.03, 12, 8), coal,
        [side * 0.09, 0.08, 0.23],
      );
    }
    add(
      head, 'carrot-nose', new THREE.ConeGeometry(0.04, 0.26, 14), carrot,
      [0, 0, 0.36], [Math.PI / 2, 0, 0],
    );
    body(head, { type: 'dynamic', mass: 4, friction: 0.8, restitution: 0.1, angularDamping: 0.8 });

    const hat = add(
      scene, 'snowman-hat', new THREE.CylinderGeometry(0.27, 0.27, 0.03, 28), coal,
      [SNOWMAN_X, 1.905, SNOWMAN_Z],
    );
    add(hat, 'hat-crown', new THREE.CylinderGeometry(0.17, 0.165, 0.26, 28), coal, [0, 0.145, 0]);
    add(hat, 'hat-band', new THREE.CylinderGeometry(0.175, 0.175, 0.05, 28), red, [0, 0.045, 0]);
    body(hat, { type: 'dynamic', mass: 0.5, friction: 0.7, restitution: 0.1, angularDamping: 1 });

    // --- Pine trees on both sides, clear of the sled run ---
    const needles = material(0x2f5d4a, 0.9);
    for (let i = 0; i < 22; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const x = side * (6 + hash(i) * 10);
      const z = 12 - i * 2.2 + hash(i + 50) * 1.5;
      const tree = new THREE.Group();
      tree.name = `pine-${i + 1}`;
      tree.position.set(x, groundY(z) - 0.1, z);
      tree.scale.setScalar(0.8 + hash(i + 100) * 0.6);
      scene.add(tree);
      add(tree, `pine-${i + 1}-trunk`, new THREE.CylinderGeometry(0.13, 0.17, 1.2, 10), darkWood, [0, 0.6, 0]);
      for (let j = 0; j < 3; j++) {
        add(
          tree, `pine-${i + 1}-tier-${j + 1}`,
          new THREE.ConeGeometry(1.2 - j * 0.3, 1.5, 14),
          j === 2 ? ballSnow : needles,
          [0, 1.5 + j * 0.8, 0],
        );
      }
    }

    // --- Burst of loose snow at the impact ---
    const FLAKES = 260;
    const flakePositions = new Float32Array(FLAKES * 3);
    const flakeGeometry = new THREE.BufferGeometry();
    const flakeAttribute = new THREE.BufferAttribute(flakePositions, 3);
    flakeGeometry.setAttribute('position', flakeAttribute);
    const flakes = new THREE.Points(
      flakeGeometry,
      new THREE.PointsMaterial({ color: 0xffffff, size: 0.055 }),
    );
    flakes.name = 'snow-burst';
    flakes.frustumCulled = false;
    flakes.visible = false;
    scene.add(flakes);

    camera.fov = 50;
    camera.near = 0.1;
    camera.far = 200;
    camera.updateProjectionMatrix();

    onFrame((time) => {
      const age = time - IMPACT - 0.03;
      flakes.visible = age > 0;
      const t = Math.max(age, 0);
      const drag = (1 - Math.exp(-1.5 * t)) / 1.5;
      for (let i = 0; i < FLAKES; i++) {
        const angle = hash(i + 200) * Math.PI * 2;
        const speed = 0.4 + hash(i + 500) * 2.4;
        const height = 0.2 + hash(i + 800) * 0.9;
        const lift = 0.8 + hash(i + 1100) * 3.2;
        flakeAttribute.setXYZ(
          i,
          SNOWMAN_X + Math.cos(angle) * (0.3 + speed * drag),
          Math.max(0.02, height + lift * t - 4.905 * t * t),
          SNOWMAN_Z + Math.sin(angle) * (0.3 + speed * drag) - 2.2 * drag,
        );
      }
      flakeAttribute.needsUpdate = true;

      // Chase camera: behind and above the sled, slightly to one side.
      const z = sledZ(time);
      const settle = THREE.MathUtils.smoothstep(time, IMPACT, IMPACT + 1.8);
      const cameraZ = z + 5;
      const lookZ = z - 5 + 2.5 * settle;
      camera.position.set(0.9 + 0.4 * settle, groundY(cameraZ) + 2 + 0.2 * settle, cameraZ);
      camera.lookAt(0, groundY(lookZ) + 0.8 - 0.2 * settle, lookZ);
    });
  },
};
