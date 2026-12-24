import * as THREE from 'three';

const APPLE_RADIUS = 0.07;

// Small seeded generator, so the scene is identical on every build.
function createRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

// A sphere with dimples pressed inwards at the poles, so it never exceeds APPLE_RADIUS.
function createAppleGeometry() {
  const geometry = new THREE.SphereGeometry(APPLE_RADIUS, 64, 48);
  const position = geometry.attributes.position;
  const colors = new Float32Array(position.count * 3);
  const red = new THREE.Color(0xc4161c);
  const darkRed = new THREE.Color(0x8f0d18);
  const yellow = new THREE.Color(0xd9b23c);
  const point = new THREE.Vector3();
  const color = new THREE.Color();

  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i);
    const polar = Math.acos(THREE.MathUtils.clamp(point.y / APPLE_RADIUS, -1, 1));
    const around = Math.atan2(point.z, point.x);
    const fromBottom = Math.PI - polar;

    const topDimple = 0.36 * Math.exp(-((polar / 0.32) ** 2));
    const bottomDimple = 0.12 * Math.exp(-((fromBottom / 0.28) ** 2));

    const streak = 0.5 + 0.3 * Math.sin(around * 9) + 0.2 * Math.sin(around * 23 + 1.3);
    const blush = Math.exp(-((polar / 0.6) ** 2)) * (0.6 + 0.4 * streak);
    color.copy(red).lerp(darkRed, streak * 0.55).lerp(yellow, blush);
    color.toArray(colors, i * 3);

    point.multiplyScalar(1 - topDimple - bottomDimple);
    position.setXYZ(i, point.x, point.y, point.z);
  }

  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

// A tube along the curve that gets thinner towards its end.
function createBranchGeometry(curve: THREE.Curve<THREE.Vector3>, startRadius: number, endRadius: number) {
  const segments = 48;
  const sides = 10;
  const geometry = new THREE.TubeGeometry(curve, segments, startRadius, sides, false);
  const position = geometry.attributes.position;
  const point = new THREE.Vector3();
  const center = new THREE.Vector3();

  for (let i = 0; i < position.count; i++) {
    const along = Math.floor(i / (sides + 1)) / segments;
    curve.getPointAt(along, center);
    const scale = THREE.MathUtils.lerp(1, endRadius / startRadius, along);
    point.fromBufferAttribute(position, i).sub(center).multiplyScalar(scale).add(center);
    position.setXYZ(i, point.x, point.y, point.z);
  }

  geometry.computeVertexNormals();
  return geometry;
}

function createLeafGeometry() {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.quadraticCurveTo(0.04, 0.05, 0, 0.13);
  shape.quadraticCurveTo(-0.04, 0.05, 0, 0);
  return new THREE.ShapeGeometry(shape, 8);
}

export default {
  id: 'apple-fall',
  title: 'An apple falls from a branch',
  prompt:
    'An apple falls from a tree branch, bounces on the grass and rolls to a stop. A fixed camera watches.',
  duration: 5.5,
  fps: 30,
  aspect: 16 / 9,
  build({ scene, camera, body, tag }) {
    const random = createRandom(1308);
    const between = (min: number, max: number) => min + (max - min) * random();

    // Sky and light
    const skyColor = 0xbfdcec;
    scene.background = new THREE.Color(skyColor);
    scene.fog = new THREE.Fog(skyColor, 8, 26);

    const sun = new THREE.DirectionalLight(0xfff0d6, 2.8);
    sun.name = 'sun';
    sun.position.set(2.5, 4.5, 3.5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -3;
    sun.shadow.camera.right = 3;
    sun.shadow.camera.top = 3;
    sun.shadow.camera.bottom = -3;
    sun.shadow.camera.near = 0.5;
    sun.shadow.camera.far = 14;
    sun.shadow.normalBias = 0.01;
    scene.add(sun, new THREE.HemisphereLight(0xd8ecff, 0x58713a, 1.3));

    // Ground
    const ground = new THREE.Mesh(
      new THREE.BoxGeometry(50, 0.2, 50),
      new THREE.MeshStandardMaterial({ color: 0x5d8a38, roughness: 1 }),
    );
    ground.name = 'ground';
    ground.position.y = -0.1;
    ground.receiveShadow = true;
    scene.add(ground);
    body(ground, { type: 'fixed', friction: 0.9, restitution: 0.42 });

    // Short grass blades, visual only
    const bladeGeometry = new THREE.BufferGeometry();
    bladeGeometry.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([-0.004, 0, 0, 0.004, 0, 0, 0, 1, 0], 3),
    );
    bladeGeometry.setAttribute(
      'normal',
      new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3),
    );
    const bladeCount = 14000;
    const grass = new THREE.InstancedMesh(
      bladeGeometry,
      new THREE.MeshStandardMaterial({ roughness: 1, side: THREE.DoubleSide }),
      bladeCount,
    );
    grass.name = 'grass-blades';
    grass.receiveShadow = true;
    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();
    for (let i = 0; i < bladeCount; i++) {
      dummy.position.set(between(-3.2, 3.2), 0, between(-3.5, 2));
      dummy.rotation.set(between(-0.35, 0.35), between(-0.9, 0.9), between(-0.35, 0.35));
      dummy.scale.set(1, between(0.018, 0.042), 1);
      dummy.updateMatrix();
      grass.setMatrixAt(i, dummy.matrix);
      tint.setHSL(between(0.23, 0.29), between(0.4, 0.55), between(0.27, 0.42));
      grass.setColorAt(i, tint);
    }
    scene.add(grass);

    // Distant hills, sunk into the ground
    const hillMaterial = new THREE.MeshStandardMaterial({ color: 0x6f9a55, roughness: 1 });
    const hills = [
      { x: -8, z: -17, width: 9, height: 2.2 },
      { x: 3, z: -19, width: 11, height: 2.8 },
      { x: 12, z: -16, width: 8, height: 1.8 },
    ];
    hills.forEach(({ x, z, width, height }, index) => {
      const hill = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 24), hillMaterial);
      hill.name = `hill-${index + 1}`;
      hill.position.set(x, -0.1, z);
      hill.scale.set(width, height, 4);
      scene.add(hill);
    });

    // Tree
    const barkMaterial = new THREE.MeshStandardMaterial({ color: 0x6a4a32, roughness: 0.95 });

    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.22, 3.2, 20), barkMaterial);
    trunk.name = 'tree-trunk';
    trunk.position.set(-1.3, 1.55, 0);
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    scene.add(trunk);
    body(trunk, { type: 'fixed' });

    const branchCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.25, 1.35, 0),
      new THREE.Vector3(-0.8, 1.55, 0),
      new THREE.Vector3(-0.35, 1.65, 0),
      new THREE.Vector3(0.15, 1.7, -0.05),
      new THREE.Vector3(0.6, 1.8, -0.1),
    ]);
    const branch = new THREE.Mesh(createBranchGeometry(branchCurve, 0.055, 0.012), barkMaterial);
    branch.name = 'tree-branch';
    branch.castShadow = true;
    branch.receiveShadow = true;
    scene.add(branch);

    // The little spur the apple hung from
    const spur = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.004, 0.07, 8), barkMaterial);
    spur.name = 'apple-spur';
    spur.position.set(-0.35, 1.605, 0);
    spur.castShadow = true;
    scene.add(spur);

    // Leaves grow upwards from the branch, so they never cover the apple
    const leafCount = 90;
    const leaves = new THREE.InstancedMesh(
      createLeafGeometry(),
      new THREE.MeshStandardMaterial({ roughness: 0.7, side: THREE.DoubleSide }),
      leafCount,
    );
    leaves.name = 'branch-leaves';
    leaves.castShadow = true;
    leaves.receiveShadow = true;
    const leafBase = new THREE.Vector3();
    for (let i = 0; i < leafCount; i++) {
      branchCurve.getPointAt(between(0.3, 1), leafBase);
      dummy.position.copy(leafBase);
      dummy.rotation.set(between(-0.8, 0.8), between(-0.7, 0.7), between(-1.15, 1.15));
      dummy.scale.setScalar(between(0.75, 1.25));
      dummy.updateMatrix();
      leaves.setMatrixAt(i, dummy.matrix);
      tint.setHSL(between(0.25, 0.31), between(0.42, 0.58), between(0.24, 0.36));
      leaves.setColorAt(i, tint);
    }
    scene.add(leaves);

    // Crown, mostly above the frame
    const crownMaterial = new THREE.MeshStandardMaterial({
      color: 0x47752f,
      roughness: 1,
      flatShading: true,
    });
    const crownParts = [
      { x: -1.3, y: 3.0, z: -0.1, radius: 0.8 },
      { x: -1.95, y: 2.85, z: -0.3, radius: 0.65 },
      { x: -0.75, y: 3.05, z: -0.4, radius: 0.6 },
    ];
    crownParts.forEach(({ x, y, z, radius }, index) => {
      const part = new THREE.Mesh(new THREE.IcosahedronGeometry(radius, 2), crownMaterial);
      part.name = `tree-crown-${index + 1}`;
      part.position.set(x, y, z);
      part.castShadow = true;
      scene.add(part);
    });

    // Apple
    const apple = new THREE.Mesh(
      createAppleGeometry(),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35 }),
    );
    apple.name = 'apple';
    apple.position.set(-0.35, 1.5, 0);
    apple.castShadow = true;
    apple.receiveShadow = true;

    // The stem stays inside the apple's radius, so it doesn't disturb the rolling
    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.003, 0.0025, 0.027, 8),
      new THREE.MeshStandardMaterial({ color: 0x4a3220, roughness: 0.9 }),
    );
    stem.name = 'apple-stem';
    stem.position.y = 0.0535;
    stem.castShadow = true;
    apple.add(stem);
    scene.add(apple);

    // The slight sideways speed carries it along; the damping stands in for the drag of the grass
    body(apple, {
      type: 'dynamic',
      mass: 0.2,
      friction: 0.9,
      restitution: 0.42,
      velocity: [0.55, 0, 0.06],
      angularDamping: 5,
    });
    tag(apple, { subject: true });

    // Fixed camera
    camera.fov = 36;
    camera.position.set(0.1, 1.1, 3.4);
    camera.lookAt(0.05, 0.82, 0);
    camera.updateProjectionMatrix();
  },
};
