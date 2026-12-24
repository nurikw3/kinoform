import * as THREE from 'three';

const ROCK_X = -1.5;
const SUB_Y = 1.5;
const SUB_Z = -2.8;
const SPEED = 1.4;

const smooth = (a: number, b: number, t: number) => THREE.MathUtils.smoothstep(t, a, b);

// Waits behind the rock, speeds up over two seconds, then cruises.
function subX(time: number) {
  const s = Math.max(0, time - 1.2);
  const d = s < 2 ? (SPEED * s * s) / 4 : SPEED * (s - 1);
  return ROCK_X - 0.2 + d;
}

const subY = (time: number) => SUB_Y + 0.08 * Math.sin(time * 1.7);

const hash = (n: number) => {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};

export default {
  id: 'yellow-submarine-rock',
  title: 'A yellow submarine glides out from behind a rock',
  prompt:
    'A yellow submarine glides out from behind a large rock. The camera holds on the rock, then pans to follow the submarine.',
  duration: 10,
  fps: 30,
  aspect: 16 / 9,
  build({ scene, camera, body, tag, onFrame }) {
    scene.background = new THREE.Color(0x12566e);
    scene.fog = new THREE.Fog(0x12566e, 13, 38);
    camera.fov = 45;
    camera.updateProjectionMatrix();

    const sun = new THREE.DirectionalLight(0xcdf3ff, 2.6);
    sun.position.set(3, 12, 7);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 12, bottom: -12, near: 1, far: 35 });
    scene.add(sun, new THREE.HemisphereLight(0x9fdcf0, 0x3a3a2a, 1.3));

    const mat = (color: number, roughness = 0.8, metalness = 0) =>
      new THREE.MeshStandardMaterial({ color, roughness, metalness });

    function add(
      parent: THREE.Object3D,
      name: string,
      geometry: THREE.BufferGeometry,
      material: THREE.Material,
      x = 0,
      y = 0,
      z = 0,
    ) {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = name;
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    }

    const seabed = add(scene, 'seabed', new THREE.BoxGeometry(80, 0.4, 50), mat(0xb7a476, 1), 0, -0.2, -5);
    seabed.castShadow = false;
    body(seabed, { type: 'fixed' });

    // Displacement depends only on vertex direction, so shared corners stay joined.
    function rockGeometry(seed: number) {
      const geometry = new THREE.IcosahedronGeometry(1, 4);
      const p = geometry.getAttribute('position');
      const v = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i);
        const k =
          1 +
          0.09 * Math.sin(4 * v.x + seed) * Math.sin(3 * v.y + 2 * seed) +
          0.07 * Math.sin(5 * v.z + 3 * v.x + seed) +
          0.035 * Math.sin(11 * v.y + 9 * v.z);
        v.multiplyScalar(k);
        p.setXYZ(i, v.x, v.y, v.z);
      }
      geometry.computeVertexNormals();
      return geometry;
    }

    const stone = new THREE.MeshStandardMaterial({ color: 0x66706b, roughness: 1, flatShading: true });
    const rock = add(scene, 'large rock', rockGeometry(1.3), stone, ROCK_X, 1.4, 0);
    rock.scale.set(2.5, 2.6, 1.4);
    body(rock, { type: 'fixed' });
    tag(rock, { subject: { from: 0, to: 4 } });

    // Pebbles sit in front of and far behind the submarine's path.
    for (let i = 0; i < 40; i++) {
      const r = 0.12 + 0.3 * hash(i);
      const z = i % 2 ? 1.6 + 3 * hash(i + 50) : -6 - 7 * hash(i + 50);
      const pebble = add(scene, `pebble ${i}`, rockGeometry(i), stone, -12 + 28 * hash(i + 100), r * 0.4, z);
      pebble.scale.set(r * 1.3, r * 0.7, r);
    }

    const weeds: THREE.Group[] = [];
    const weedMaterial = mat(0x2f8a55);
    for (let i = 0; i < 34; i++) {
      const weed = new THREE.Group();
      weed.name = `seaweed ${i}`;
      weed.position.set(-11 + 27 * hash(i + 7), 0, -5 - 5 * hash(i + 21));
      const height = 0.8 + 1.8 * hash(i + 33);
      const blade = add(weed, `seaweed blade ${i}`, new THREE.ConeGeometry(0.13, height, 6), weedMaterial, 0, height / 2, 0);
      blade.scale.z = 0.35;
      scene.add(weed);
      weeds.push(weed);
    }

    const yellow = mat(0xffcc14, 0.38, 0.15);
    const dark = mat(0x3b4248, 0.5, 0.5);
    const glass = new THREE.MeshStandardMaterial({
      color: 0x9feaff,
      emissive: 0x3d8fa8,
      roughness: 0.15,
    });

    const sub = new THREE.Group();
    sub.name = 'yellow submarine';
    scene.add(sub);

    const hull = add(sub, 'hull', new THREE.CapsuleGeometry(0.65, 1.7, 12, 32), yellow);
    hull.rotation.z = Math.PI / 2;
    add(sub, 'conning tower', new THREE.CylinderGeometry(0.34, 0.42, 0.6, 24), yellow, 0.15, 0.82, 0);
    add(sub, 'hatch', new THREE.CylinderGeometry(0.24, 0.24, 0.08, 24), dark, 0.15, 1.15, 0);
    add(sub, 'periscope stem', new THREE.CylinderGeometry(0.05, 0.05, 0.5, 10), dark, 0.2, 1.4, 0);
    add(sub, 'periscope head', new THREE.BoxGeometry(0.24, 0.11, 0.11), dark, 0.28, 1.66, 0);

    for (const side of [1, -1]) {
      for (const x of [-0.6, 0.05, 0.7]) {
        add(sub, 'porthole rim', new THREE.TorusGeometry(0.17, 0.045, 10, 24), dark, x, 0.05, side * 0.65);
        add(sub, 'porthole glass', new THREE.CircleGeometry(0.17, 24), glass, x, 0.05, side * 0.66)
          .rotation.y = side > 0 ? 0 : Math.PI;
      }
      add(sub, 'side fin', new THREE.BoxGeometry(0.4, 0.07, 0.45), yellow, -1.15, -0.1, side * 0.65);
    }
    add(sub, 'tail fin', new THREE.BoxGeometry(0.45, 1.5, 0.08), yellow, -1.3, 0, 0);
    add(sub, 'propeller shaft', new THREE.CylinderGeometry(0.08, 0.08, 0.3, 12), dark, -1.6, 0, 0)
      .rotation.z = Math.PI / 2;

    const propeller = new THREE.Group();
    propeller.name = 'propeller';
    propeller.position.x = -1.75;
    sub.add(propeller);
    for (let i = 0; i < 4; i++) {
      const arm = new THREE.Group();
      arm.rotation.x = (i * Math.PI) / 2;
      propeller.add(arm);
      add(arm, `propeller blade ${i}`, new THREE.BoxGeometry(0.05, 0.42, 0.17), dark, 0, 0.23, 0)
        .rotation.y = 0.5;
    }

    tag(sub, { subject: { from: 5.5, to: 10 }, allow: ['floating'] });

    const bubbleMaterial = new THREE.MeshStandardMaterial({
      color: 0xdff8ff,
      emissive: 0x4a8a99,
      transparent: true,
      opacity: 0.55,
    });
    const bubbles: THREE.Mesh[] = [];
    for (let i = 0; i < 28; i++) {
      const bubble = add(scene, `bubble ${i}`, new THREE.SphereGeometry(0.035 + 0.05 * hash(i + 3), 10, 8), bubbleMaterial);
      bubble.castShadow = false;
      tag(bubble, { allow: ['floating'] });
      bubbles.push(bubble);
    }

    const eye = new THREE.Vector3(0, 2.4, 10);
    const rockView = new THREE.Vector3(ROCK_X, 1.6, 0);
    const target = new THREE.Vector3();

    onFrame((time) => {
      const x = subX(time);
      const y = subY(time);
      sub.position.set(x, y, SUB_Z);
      sub.rotation.z = 0.025 * Math.sin(time * 1.7 + 1);
      propeller.rotation.x = 8 * Math.max(0, x - ROCK_X);

      bubbles.forEach((bubble, i) => {
        const life = 2.4;
        const age = (time + (i * life) / bubbles.length) % life;
        const born = time - age;
        bubble.visible = born > 1.4;
        bubble.position.set(
          subX(born) - 1.9 - 0.15 * age + 0.08 * Math.sin(5 * age + i),
          subY(born) + 0.5 * age + 0.3 * (hash(i) - 0.5),
          SUB_Z + 0.4 * (hash(i + 9) - 0.5),
        );
      });

      weeds.forEach((weed, i) => {
        weed.rotation.z = 0.12 * Math.sin(time * 1.4 + i);
      });

      camera.position.copy(eye);
      target.set(x, y, SUB_Z);
      target.lerpVectors(rockView, target, smooth(3.8, 7, time));
      camera.lookAt(target);
    });
  },
};
