import * as THREE from 'three';

const DURATION = 10;
const CAMERA_POSITION = new THREE.Vector3(0, 2.2, 13);
const PAN_START = 3.4;
const PAN_LOCKED = 6.2;

/** Repeatable pseudo-random number in 0..1. */
const hash = (n: number): number => {
  const s = Math.sin(n * 12.9898 + 4.137) * 43758.5453;
  return s - Math.floor(s);
};

/** Submarine position: eases into a steady cruise, then drifts gently towards the viewer. */
const submarineAt = (time: number): THREE.Vector3 => {
  const speed = 1.8;
  const ramp = 1.5;
  const t = Math.max(0, time - 0.3);
  const travelled = t < ramp ? (speed * t * t) / (2 * ramp) : speed * (t - ramp / 2);
  const x = -0.8 + travelled;
  const z = -4.5 + 3 * THREE.MathUtils.smoothstep(x, 5, 17);
  const y = 2 + 0.08 * Math.sin(time * 1.3);
  return new THREE.Vector3(x, y, z);
};

/** Rotation around Y that points the nose along the direction of travel. */
const submarineHeadingAt = (time: number): number => {
  const position = submarineAt(time);
  const ahead = submarineAt(time + 0.4);
  return -Math.atan2(ahead.z - position.z, ahead.x - position.x);
};

/** Rough boulder with its origin at the centre. */
const makeRockGeometry = (
  rx: number,
  ry: number,
  rz: number,
  detail: number,
  seed: number,
): THREE.BufferGeometry => {
  const geometry = new THREE.IcosahedronGeometry(1, detail);
  const position = geometry.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    v.fromBufferAttribute(position, i);
    const bump =
      0.045 * Math.sin(v.x * 4.1 + seed) * Math.cos(v.y * 3.7 - seed) +
      0.03 * Math.sin(v.z * 7.3 + v.y * 5.9 + seed * 2) +
      0.015 * Math.sin(v.x * 15.1 + v.y * 13.3 + v.z * 11.7);
    v.multiplyScalar(1 + bump);
    position.setXYZ(i, v.x * rx, v.y * ry, v.z * rz);
  }
  geometry.computeVertexNormals();
  return geometry;
};

const makeSubmarine = () => {
  const submarine = new THREE.Group();
  submarine.name = 'submarine';

  const yellow = new THREE.MeshStandardMaterial({ color: 0xffc914, roughness: 0.38, metalness: 0.1 });
  const orange = new THREE.MeshStandardMaterial({ color: 0xe8622c, roughness: 0.5 });
  const metal = new THREE.MeshStandardMaterial({ color: 0x8d979c, roughness: 0.35, metalness: 0.5 });
  const glow = new THREE.MeshStandardMaterial({
    color: 0xfff0c0,
    emissive: 0xffd98a,
    emissiveIntensity: 0.9,
    roughness: 0.2,
  });

  const add = (
    name: string,
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
    parent: THREE.Object3D = submarine,
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };

  // The nose points along +x.
  add('submarine hull', new THREE.CapsuleGeometry(0.8, 2.4, 16, 40), yellow, 0, 0, 0).rotation.z =
    Math.PI / 2;
  for (const x of [-1.2, 1.2]) {
    add(
      `submarine band ${x < 0 ? 'rear' : 'front'}`,
      new THREE.CylinderGeometry(0.815, 0.815, 0.12, 40),
      orange,
      x,
      0,
      0,
    ).rotation.z = Math.PI / 2;
  }

  const tower = add(
    'submarine tower',
    new THREE.CylinderGeometry(0.36, 0.44, 0.75, 32),
    yellow,
    0.2,
    1.0,
    0,
  );
  tower.scale.x = 1.5;
  const towerCap = add(
    'submarine tower cap',
    new THREE.CylinderGeometry(0.39, 0.39, 0.08, 32),
    orange,
    0.2,
    1.4,
    0,
  );
  towerCap.scale.x = 1.5;
  add('periscope mast', new THREE.CylinderGeometry(0.05, 0.05, 0.5, 16), metal, 0.3, 1.65, 0);
  add('periscope head', new THREE.CylinderGeometry(0.065, 0.065, 0.26, 16), metal, 0.38, 1.88, 0).rotation.z =
    Math.PI / 2;

  for (const side of [1, -1]) {
    for (const x of [-0.75, 0, 0.75]) {
      const label = `${side > 0 ? 'right' : 'left'} ${x}`;
      add(`porthole rim ${label}`, new THREE.TorusGeometry(0.22, 0.05, 12, 32), metal, x, 0.1, side * 0.79);
      const glass = add(
        `porthole glass ${label}`,
        new THREE.SphereGeometry(0.21, 24, 16),
        glow,
        x,
        0.1,
        side * 0.78,
      );
      glass.scale.z = 0.25;
    }
  }

  add('tail fin vertical', new THREE.BoxGeometry(0.5, 1.8, 0.08), orange, -1.6, 0, 0);
  add('tail fin horizontal', new THREE.BoxGeometry(0.5, 0.08, 1.8), orange, -1.6, 0, 0);
  add('headlamp', new THREE.SphereGeometry(0.14, 20, 14), glow, 1.92, -0.22, 0);

  const propeller = new THREE.Group();
  propeller.name = 'propeller';
  propeller.position.x = -2.12;
  submarine.add(propeller);
  add('propeller hub', new THREE.CylinderGeometry(0.1, 0.1, 0.36, 16), metal, 0, 0, 0, propeller).rotation.z =
    Math.PI / 2;
  for (let i = 0; i < 3; i++) {
    const arm = new THREE.Group();
    arm.name = `propeller arm ${i + 1}`;
    arm.rotation.x = (i * Math.PI * 2) / 3;
    propeller.add(arm);
    add(
      `propeller blade ${i + 1}`,
      new THREE.BoxGeometry(0.05, 0.48, 0.18),
      metal,
      -0.08,
      0.3,
      0,
      arm,
    ).rotation.y = 0.5;
  }

  return { submarine, propeller };
};

export default {
  id: 'yellow-submarine',
  title: 'A yellow submarine glides out from behind a rock',
  prompt:
    'A yellow submarine glides out from behind a large rock. The camera holds on the rock, then pans to follow the submarine.',
  duration: DURATION,
  fps: 30,
  aspect: 16 / 9,
  build({ scene, camera, body, tag, onFrame }) {
    const water = new THREE.Color(0x2380a0);
    scene.background = water;
    scene.fog = new THREE.Fog(water, 13, 52);

    // Light: sun filtered from above, on the viewer's side.
    const sun = new THREE.DirectionalLight(0xe6fbff, 2.8);
    sun.name = 'sun';
    sun.position.set(1, 18, 11);
    sun.target.position.set(6, 0, -2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -18;
    sun.shadow.camera.right = 18;
    sun.shadow.camera.top = 16;
    sun.shadow.camera.bottom = -16;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 45;
    sun.shadow.normalBias = 0.04;
    scene.add(sun, sun.target, new THREE.HemisphereLight(0xb5ecff, 0x6b6448, 1.5));

    // Seabed with low dunes.
    const seabedGeometry = new THREE.BoxGeometry(110, 1, 70, 90, 1, 60);
    const seabedPosition = seabedGeometry.attributes.position;
    for (let i = 0; i < seabedPosition.count; i++) {
      if (seabedPosition.getY(i) > 0) {
        const x = seabedPosition.getX(i);
        const z = seabedPosition.getZ(i);
        const dune = 0.1 * Math.sin(x * 0.45 + z * 0.3) + 0.06 * Math.sin(z * 0.9 - x * 0.2);
        seabedPosition.setY(i, 0.5 + dune);
      }
    }
    seabedGeometry.computeVertexNormals();
    const seabed = new THREE.Mesh(
      seabedGeometry,
      new THREE.MeshStandardMaterial({ color: 0xcbb98a, roughness: 1 }),
    );
    seabed.name = 'seabed';
    seabed.position.set(10, -0.5, -10);
    seabed.receiveShadow = true;
    scene.add(seabed);
    body(seabed, { type: 'fixed' });

    // The large rock that hides the submarine.
    const rock = new THREE.Mesh(
      makeRockGeometry(3.6, 3.4, 2.4, 7, 1.7),
      new THREE.MeshStandardMaterial({ color: 0x6d6a70, roughness: 0.95, flatShading: true }),
    );
    rock.name = 'large rock';
    rock.position.set(0, 1.2, 0);
    rock.castShadow = true;
    rock.receiveShadow = true;
    scene.add(rock);
    body(rock, { type: 'fixed' });
    tag(rock, { subject: { from: 0, to: 4.5 } });

    // Smaller boulders, half buried: [x, z, radius].
    const boulderMaterial = new THREE.MeshStandardMaterial({
      color: 0x77736f,
      roughness: 0.95,
      flatShading: true,
    });
    const boulders: [number, number, number][] = [
      [-4.9, 1.4, 0.9],
      [3.9, 2.4, 0.6],
      [-9, -7, 1.7],
      [8.5, -9.5, 1.3],
      [15, -11, 2],
      [23, -9, 1.6],
      [11, 2.5, 0.5],
    ];
    boulders.forEach(([x, z, radius], i) => {
      const boulder = new THREE.Mesh(
        makeRockGeometry(radius * 1.2, radius * 0.9, radius, 3, i * 2.3 + 0.5),
        boulderMaterial,
      );
      boulder.name = `boulder ${i + 1}`;
      boulder.position.set(x, radius * 0.15, z);
      boulder.rotation.y = i * 1.1;
      boulder.castShadow = true;
      boulder.receiveShadow = true;
      scene.add(boulder);
      body(boulder, { type: 'fixed' });
    });

    // Kelp stands well behind the submarine's path.
    const kelpMaterials = [0x2f7d4f, 0x3f8f46, 0x276b55].map(
      (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.9 }),
    );
    const kelp: { plant: THREE.Mesh; phase: number }[] = [];
    for (let i = 0; i < 42; i++) {
      const height = 1.8 + 2.8 * hash(i + 100);
      const geometry = new THREE.ConeGeometry(0.17, height, 8, 10);
      const position = geometry.attributes.position;
      for (let j = 0; j < position.count; j++) {
        const h = position.getY(j) + height / 2;
        position.setX(j, position.getX(j) + 0.16 * Math.sin(h * 2.1 + i) * Math.min(1, h));
      }
      geometry.translate(0, height / 2, 0);
      geometry.computeVertexNormals();

      const plant = new THREE.Mesh(geometry, kelpMaterials[i % kelpMaterials.length]);
      plant.name = `kelp ${i + 1}`;
      const clump = Math.floor(i / 6);
      plant.position.set(
        -13 + clump * 7 + (hash(i) - 0.5) * 3.5,
        -0.2,
        -12.5 - (clump % 3) * 1.8 - hash(i + 50) * 2.5,
      );
      plant.scale.z = 0.45;
      plant.castShadow = true;
      scene.add(plant);
      kelp.push({ plant, phase: hash(i + 200) * Math.PI * 2 });
    }

    // The submarine is animated: it is neutrally buoyant, so it does not fall.
    const { submarine, propeller } = makeSubmarine();
    submarine.position.copy(submarineAt(0));
    scene.add(submarine);
    tag(submarine, {
      subject: { from: 4.2, to: DURATION },
      allow: ['floating', { rule: 'occluded', from: 0, to: 5.8 }],
    });

    // Bubble trail: each bubble has a fixed birth time and place, just behind the propeller.
    const bubbles = new THREE.Group();
    bubbles.name = 'bubble trail';
    scene.add(bubbles);
    tag(bubbles, { allow: ['floating'] });
    const bubbleGeometry = new THREE.SphereGeometry(1, 14, 10);
    const bubbleMaterial = new THREE.MeshStandardMaterial({
      color: 0xdaf7ff,
      roughness: 0.1,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    const bubbleLife = 2.4;
    const trail: { mesh: THREE.Mesh; born: number; origin: THREE.Vector3; size: number; phase: number }[] = [];
    for (let i = 0; i < 80; i++) {
      const born = 1.2 + i * 0.11;
      const mesh = new THREE.Mesh(bubbleGeometry, bubbleMaterial);
      mesh.name = `bubble ${i + 1}`;
      mesh.visible = false;
      bubbles.add(mesh);
      const origin = submarineAt(born);
      const heading = submarineHeadingAt(born);
      origin.x -= 2.35 * Math.cos(heading);
      origin.y += (hash(i + 300) - 0.5) * 0.5;
      origin.z += 2.35 * Math.sin(heading) + (hash(i + 400) - 0.5) * 0.5;
      trail.push({
        mesh,
        born,
        origin,
        size: 0.035 + 0.06 * hash(i + 500),
        phase: hash(i + 600) * Math.PI * 2,
      });
    }

    camera.fov = 40;
    camera.near = 0.1;
    camera.far = 120;
    camera.updateProjectionMatrix();

    onFrame((time) => {
      // Submarine: follow the path with the nose along the direction of travel.
      const position = submarineAt(time);
      submarine.position.copy(position);
      submarine.rotation.y = submarineHeadingAt(time);
      submarine.rotation.x = 0.025 * Math.sin(time * 1.1);
      propeller.rotation.x = time * 7;

      for (const { mesh, born, origin, size, phase } of trail) {
        const age = time - born;
        mesh.visible = age >= 0 && age < bubbleLife;
        if (!mesh.visible) continue;
        mesh.position.set(
          origin.x + 0.08 * Math.sin(age * 5 + phase),
          origin.y + 0.65 * age,
          origin.z + 0.08 * Math.cos(age * 4 + phase),
        );
        const grow = Math.min(1, age / 0.25);
        const shrink = Math.min(1, (bubbleLife - age) / 0.4);
        mesh.scale.setScalar(Math.max(0.001, size * grow * shrink));
      }

      for (const { plant, phase } of kelp) {
        plant.rotation.z = 0.07 * Math.sin(time * 0.9 + phase);
      }

      // Camera: fixed position. Hold on the rock, then pan until locked on the submarine.
      const follow = THREE.MathUtils.smootherstep(time, PAN_START, PAN_LOCKED);
      const submarineYaw = Math.atan2(
        position.x + 0.5 - CAMERA_POSITION.x,
        CAMERA_POSITION.z - position.z,
      );
      const yaw = submarineYaw * follow;
      camera.position.copy(CAMERA_POSITION);
      camera.lookAt(
        CAMERA_POSITION.x + Math.sin(yaw) * 10,
        CAMERA_POSITION.y,
        CAMERA_POSITION.z - Math.cos(yaw) * 10,
      );
    });
  },
};
