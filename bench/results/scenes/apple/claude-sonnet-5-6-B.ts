import * as THREE from 'three';

const APPLE_RADIUS = 0.11;

// Deterministic noise, so the scene looks the same on every build.
const noise = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

export default {
  id: 'apple-drop',
  title: 'An apple falls from a tree',
  prompt: 'An apple falls from a tree branch, bounces on the grass and rolls to a stop. A fixed camera watches.',
  duration: 7,
  fps: 30,
  aspect: 16 / 9,
  build({ scene, camera, body, tag, onFrame }) {
    scene.background = new THREE.Color(0xbfe0f2);
    scene.fog = new THREE.Fog(0xbfe0f2, 9, 22);

    camera.fov = 40;
    camera.position.set(0.1, 1.35, 4.6);
    camera.lookAt(-0.15, 0.95, 0);
    camera.updateProjectionMatrix();

    const sun = new THREE.DirectionalLight(0xfff0d0, 2.6);
    sun.position.set(2.5, 5, 3.5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -3.5;
    sun.shadow.camera.right = 3.5;
    sun.shadow.camera.top = 3.5;
    sun.shadow.camera.bottom = -3.5;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.01;
    scene.add(sun, new THREE.HemisphereLight(0xdcefff, 0x4d6b2f, 1.1));

    const lawn = new THREE.Mesh(
      new THREE.BoxGeometry(30, 0.2, 30),
      new THREE.MeshStandardMaterial({ color: 0x5f9a3c, roughness: 1 }),
    );
    lawn.name = 'lawn';
    lawn.position.y = -0.1;
    lawn.receiveShadow = true;
    scene.add(lawn);
    body(lawn, { type: 'fixed', friction: 0.9, restitution: 0.45 });

    const blades = new THREE.InstancedMesh(
      new THREE.ConeGeometry(0.008, 1, 3),
      new THREE.MeshStandardMaterial({ color: 0x6fad43, roughness: 1 }),
      5000,
    );
    blades.name = 'grass blades';
    blades.receiveShadow = true;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < blades.count; i++) {
      const height = 0.025 + 0.04 * noise(i + 0.3);
      dummy.position.set(-4 + 8 * noise(i + 0.1), height / 2, -3 + 5.5 * noise(i + 0.2));
      dummy.rotation.set((noise(i + 0.4) - 0.5) * 0.6, 0, (noise(i + 0.5) - 0.5) * 0.6);
      dummy.scale.set(1, height, 1);
      dummy.updateMatrix();
      blades.setMatrixAt(i, dummy.matrix);
    }
    scene.add(blades);

    const tree = new THREE.Group();
    tree.name = 'apple tree';
    scene.add(tree);

    const bark = new THREE.MeshStandardMaterial({ color: 0x6b4a2f, roughness: 1 });
    const limb = (name: string, from: THREE.Vector3, to: THREE.Vector3, r0: number, r1: number) => {
      const direction = to.clone().sub(from);
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, direction.length(), 12), bark);
      mesh.name = name;
      mesh.position.copy(from).addScaledVector(direction, 0.5);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      tree.add(mesh);
    };
    const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    limb('trunk', v(-1.85, 0, -0.45), v(-1.7, 2.3, -0.4), 0.23, 0.14);
    limb('apple branch', v(-1.75, 1.85, -0.35), v(-0.45, 2.04, 0), 0.07, 0.022);
    limb('upper branch', v(-1.72, 2.1, -0.4), v(-0.8, 2.65, -0.7), 0.08, 0.03);

    const leafColors = [0x3f7d2c, 0x4c8f33, 0x376f29];
    const clusters = [
      [-1.9, 2.75, -0.6, 0.62],
      [-1.25, 2.9, -0.8, 0.55],
      [-0.65, 2.7, -0.75, 0.4],
      [-2.45, 2.4, -0.5, 0.5],
      [-1.6, 3.25, -0.5, 0.5],
      [-0.46, 2.1, -0.04, 0.12],
    ];
    clusters.forEach(([x, y, z, r], i) => {
      const leaves = new THREE.Mesh(
        new THREE.IcosahedronGeometry(r, 1),
        new THREE.MeshStandardMaterial({ color: leafColors[i % 3], flatShading: true, roughness: 0.9 }),
      );
      leaves.name = `foliage ${i + 1}`;
      leaves.position.set(x, y, z);
      leaves.castShadow = true;
      tree.add(leaves);
    });
    tag(tree, { allow: ['floating'] });

    const red = new THREE.MeshStandardMaterial({ color: 0xc8231c, roughness: 0.35 });
    [
      [-1.63, 2.44, -0.12],
      [-2.15, 2.55, -0.02],
      [-1.05, 2.65, -0.28],
    ].forEach(([x, y, z], i) => {
      const hanging = new THREE.Mesh(new THREE.SphereGeometry(0.09, 20, 14), red);
      hanging.name = `hanging apple ${i + 1}`;
      hanging.position.set(x, y, z);
      hanging.castShadow = true;
      tree.add(hanging);
    });

    const apple = new THREE.Mesh(new THREE.SphereGeometry(APPLE_RADIUS, 32, 24), red);
    apple.name = 'apple';
    apple.position.set(-0.7, 1.83, -0.06);
    apple.castShadow = true;
    apple.receiveShadow = true;

    // A blush patch makes the rolling visible.
    const blush = new THREE.Mesh(
      new THREE.SphereGeometry(APPLE_RADIUS * 1.004, 24, 12, 0, Math.PI * 2, 0, 0.85),
      new THREE.MeshStandardMaterial({ color: 0xe8a52e, roughness: 0.4 }),
    );
    blush.name = 'apple blush';
    blush.rotation.x = 1.1;

    const stalk = new THREE.Group();
    stalk.name = 'apple stalk';
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.009, 0.06, 8), bark);
    stem.name = 'apple stem';
    stem.position.y = APPLE_RADIUS + 0.022;
    const leaf = new THREE.Mesh(
      new THREE.SphereGeometry(0.035, 12, 8),
      new THREE.MeshStandardMaterial({ color: 0x4c8f33, roughness: 0.8 }),
    );
    leaf.name = 'apple leaf';
    leaf.scale.set(1.4, 0.2, 0.7);
    leaf.position.set(0.045, APPLE_RADIUS + 0.015, 0);
    leaf.rotation.z = 0.35;
    stalk.add(stem, leaf, blush);
    stalk.position.copy(apple.position);

    scene.add(apple, stalk);
    body(apple, {
      type: 'dynamic',
      mass: 0.2,
      friction: 0.8,
      restitution: 0.5,
      velocity: [0.7, 0, 0.08],
      angularDamping: 3.5,
    });
    tag(apple, { subject: true });

    onFrame(() => {
      stalk.position.copy(apple.position);
      stalk.quaternion.copy(apple.quaternion);
    });
  },
};
