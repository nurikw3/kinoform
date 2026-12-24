import * as THREE from 'three';

const DURATION = 9;
const RISE_START = 0.8;
const RISE_END = 7.8;

const POLE_BOTTOM = 0.3;
const POLE_TOP = 9;
const ROPE_X = 0.13;

const FLAG_LENGTH = 1.8;
const FLAG_HEIGHT = 1.2;
const FLAG_COLUMNS = 48;
const FLAG_ROWS = 20;
const HOIST_LOW = 2.75; // height of the flag's top edge before the raise
const HOIST_HIGH = 8.85;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => {
  const c = clamp01(x);
  return c * c * (3 - 2 * c);
};

/** Smooth 0..1 progress of the raise; the camera follows this. */
const riseAt = (time: number) => smooth((time - RISE_START) / (RISE_END - RISE_START));

/** The same progress with gentle hand-over-hand pulls; the flag follows this. */
const pulledRiseAt = (time: number) => {
  const p = riseAt(time);
  const pulls = 9;
  return p - (0.5 * Math.sin(2 * Math.PI * pulls * p)) / (2 * Math.PI * pulls);
};

/** Three bands with a sun disc, painted into a texture in code. */
function makeFlagTexture() {
  const width = 480;
  const height = 320;
  const data = new Uint8Array(width * height * 4);
  const teal = [18, 104, 122];
  const cream = [250, 240, 216];
  const coral = [222, 78, 58];
  const gold = [246, 178, 44];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const v = y / height;
      let color = v > 2 / 3 ? teal : v > 1 / 3 ? cream : coral;
      if (Math.hypot(x - width / 2, y - height / 2) < 78) color = gold;
      const i = (y * width + x) * 4;
      data[i] = color[0];
      data[i + 1] = color[1];
      data[i + 2] = color[2];
      data[i + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

export default {
  id: 'flag-raising',
  title: 'A flag is raised up a pole',
  prompt: 'A flag is raised up a pole. The camera starts low and rises with the flag.',
  duration: DURATION,
  fps: 30,
  aspect: 16 / 9,
  build({ scene, camera, body, tag, onFrame }) {
    const skyColor = new THREE.Color(0xb9dcef);
    scene.background = skyColor;
    scene.fog = new THREE.Fog(skyColor, 40, 210);

    // Light
    const sun = new THREE.DirectionalLight(0xfff0d6, 2.8);
    sun.name = 'sun';
    sun.position.set(7, 18, 12);
    sun.target.position.set(0, 4, 0);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -13;
    sun.shadow.camera.right = 13;
    sun.shadow.camera.top = 13;
    sun.shadow.camera.bottom = -13;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 50;
    sun.shadow.normalBias = 0.03;
    scene.add(sun, sun.target, new THREE.HemisphereLight(0xd6ecff, 0x7d9160, 1.3));

    // Ground
    const ground = new THREE.Mesh(
      new THREE.CylinderGeometry(200, 200, 0.2, 96),
      new THREE.MeshStandardMaterial({ color: 0x7fa65a, roughness: 1 }),
    );
    ground.name = 'ground';
    ground.position.y = -0.1;
    ground.receiveShadow = true;
    scene.add(ground);
    body(ground, { type: 'fixed' });

    // Stone plinth
    const plinth = new THREE.Mesh(
      new THREE.CylinderGeometry(0.8, 0.95, POLE_BOTTOM, 48),
      new THREE.MeshStandardMaterial({ color: 0xc9c2b4, roughness: 0.9 }),
    );
    plinth.name = 'plinth';
    plinth.position.y = POLE_BOTTOM / 2;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    scene.add(plinth);
    body(plinth, { type: 'fixed' });

    // Pole
    const poleHeight = POLE_TOP - POLE_BOTTOM;
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.075, poleHeight, 24),
      new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.4, metalness: 0.1 }),
    );
    pole.name = 'pole';
    pole.position.y = POLE_BOTTOM + poleHeight / 2;
    pole.castShadow = true;
    pole.receiveShadow = true;
    scene.add(pole);
    body(pole, { type: 'fixed' });

    // Pole fittings: cap, golden ball, cleat and the two sides of the halyard
    const brass = new THREE.MeshStandardMaterial({
      color: 0xe0ac3c,
      roughness: 0.35,
      metalness: 0.4,
    });
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.06, 32), brass);
    cap.name = 'pole-cap';
    cap.position.y = POLE_TOP + 0.03;
    cap.castShadow = true;

    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.14, 32, 20), brass);
    ball.name = 'pole-ball';
    ball.position.y = POLE_TOP + 0.18;
    ball.castShadow = true;

    const cleatY = 1.1;
    const cleat = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.05, 0.06), brass);
    cleat.name = 'cleat';
    cleat.position.y = cleatY;
    cleat.castShadow = true;
    scene.add(cap, ball, cleat);

    const ropeMaterial = new THREE.MeshStandardMaterial({ color: 0xd8c9a4, roughness: 1 });
    const ropeLength = POLE_TOP - cleatY;
    for (const side of [1, -1]) {
      const rope = new THREE.Mesh(
        new THREE.CylinderGeometry(0.008, 0.008, ropeLength, 8),
        ropeMaterial,
      );
      rope.name = side > 0 ? 'halyard-flag-side' : 'halyard-return-side';
      rope.position.set(side * ROPE_X, cleatY + ropeLength / 2, 0);
      rope.castShadow = true;
      scene.add(rope);
    }

    // Flag: the group's origin is the top corner at the rope
    const flag = new THREE.Group();
    flag.name = 'flag';
    flag.position.set(ROPE_X, HOIST_LOW, 0);
    scene.add(flag);

    const clothGeometry = new THREE.PlaneGeometry(
      FLAG_LENGTH,
      FLAG_HEIGHT,
      FLAG_COLUMNS,
      FLAG_ROWS,
    );
    const cloth = new THREE.Mesh(
      clothGeometry,
      new THREE.MeshStandardMaterial({
        map: makeFlagTexture(),
        side: THREE.DoubleSide,
        roughness: 0.8,
      }),
    );
    cloth.name = 'flag-cloth';
    cloth.castShadow = true;
    cloth.receiveShadow = true;
    flag.add(cloth);

    const sleeve = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.018, FLAG_HEIGHT + 0.04, 12),
      new THREE.MeshStandardMaterial({ color: 0xfaf5e8, roughness: 0.9 }),
    );
    sleeve.name = 'flag-sleeve';
    sleeve.position.y = -FLAG_HEIGHT / 2;
    sleeve.castShadow = true;
    flag.add(sleeve);

    // The flag hangs from the rope, so nothing supports it from below.
    tag(flag, { subject: true, allow: ['floating'] });

    const positions = clothGeometry.getAttribute('position') as THREE.BufferAttribute;

    /** Rebuilds the cloth from scratch, so any frame can be shown in any order. */
    const shapeCloth = (time: number, wind: number) => {
      const droop = THREE.MathUtils.lerp(0.58, 0.1, wind);
      const swing = THREE.MathUtils.lerp(0.4, 0.62, wind);
      const step = FLAG_LENGTH / FLAG_COLUMNS;
      for (let row = 0; row <= FLAG_ROWS; row++) {
        const v = row / FLAG_ROWS;
        let x = 0;
        let y = -v * FLAG_HEIGHT;
        let z = 0;
        for (let column = 0; column <= FLAG_COLUMNS; column++) {
          positions.setXYZ(row * (FLAG_COLUMNS + 1) + column, x, y, z);
          const u = (column + 0.5) / FLAG_COLUMNS;
          const looseness = smooth(u * 2.5);
          const yaw =
            looseness *
            (swing * Math.sin(8.5 * u - 6.5 * time + 0.7 * v) +
              0.16 * Math.sin(15 * u - 10.3 * time - 1.4 * v));
          const pitch = droop + 0.05 * looseness * Math.sin(5 * u - 4.1 * time);
          // Following the cloth's length keeps it from stretching.
          x += Math.cos(yaw) * Math.cos(pitch) * step;
          y -= Math.sin(pitch) * step;
          z += Math.sin(yaw) * Math.cos(pitch) * step;
        }
      }
      positions.needsUpdate = true;
      clothGeometry.computeVertexNormals();
      clothGeometry.computeBoundingBox();
      clothGeometry.computeBoundingSphere();
    };

    // Distant hills
    const hills: [number, number, number, number, number][] = [
      // x, z, radius x, height, colour
      [-62, -105, 58, 15, 0x7da273],
      [18, -125, 70, 20, 0x87aa80],
      [85, -100, 52, 13, 0x7a9f6e],
    ];
    hills.forEach(([x, z, radius, height, color], i) => {
      const hill = new THREE.Mesh(
        new THREE.SphereGeometry(1, 48, 24),
        new THREE.MeshStandardMaterial({ color, roughness: 1 }),
      );
      hill.name = `hill-${i + 1}`;
      hill.position.set(x, 0, z);
      hill.scale.set(radius, height, 30);
      scene.add(hill);
    });

    // Trees give the rising camera some parallax
    const trunkMaterial = new THREE.MeshStandardMaterial({ color: 0x77553a, roughness: 1 });
    const leafMaterial = new THREE.MeshStandardMaterial({ color: 0x47763f, roughness: 1 });
    const trees: [number, number, number][] = [
      // x, z, scale
      [-17, -22, 1.1],
      [-12, -29, 1.35],
      [-6.5, -25, 0.9],
      [5, -33, 1.2],
      [11, -26, 1],
      [16, -31, 1.4],
      [23, -28, 1.05],
      [-25, -33, 1.3],
    ];
    trees.forEach(([x, z, scale], i) => {
      const tree = new THREE.Group();
      tree.name = `tree-${i + 1}`;
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 1.2, 12), trunkMaterial);
      trunk.name = `tree-${i + 1}-trunk`;
      trunk.position.y = 0.6;
      const crown = new THREE.Mesh(new THREE.ConeGeometry(1.25, 3.4, 20), leafMaterial);
      crown.name = `tree-${i + 1}-crown`;
      crown.position.y = 2.7;
      tree.add(trunk, crown);
      tree.position.set(x, 0, z);
      tree.scale.setScalar(scale);
      scene.add(tree);
    });

    // Clouds
    const cloudMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xffffff,
      emissiveIntensity: 0.35,
      roughness: 1,
      fog: false,
    });
    const cloudSpots: [number, number, number, number][] = [
      // x, y, z, scale
      [-38, 34, -95, 1.2],
      [30, 40, -110, 1.5],
      [2, 52, -120, 1.1],
    ];
    const clouds = cloudSpots.map(([x, y, z, scale], i) => {
      const cloud = new THREE.Group();
      cloud.name = `cloud-${i + 1}`;
      const puffs: [number, number, number][] = [
        [-5, 0, 3],
        [0, 1, 4.2],
        [5, 0, 3.2],
      ];
      puffs.forEach(([px, py, radius], j) => {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(radius, 24, 16), cloudMaterial);
        puff.name = `cloud-${i + 1}-puff-${j + 1}`;
        puff.position.set(px, py, 0);
        puff.scale.y = 0.6;
        cloud.add(puff);
      });
      cloud.position.set(x, y, z);
      cloud.scale.setScalar(scale);
      scene.add(cloud);
      tag(cloud, { allow: ['floating'] });
      return { cloud, x };
    });

    camera.fov = 42;
    camera.near = 0.1;
    camera.far = 500;
    camera.updateProjectionMatrix();

    onFrame((time) => {
      const rise = riseAt(time);

      flag.position.y = THREE.MathUtils.lerp(HOIST_LOW, HOIST_HIGH, pulledRiseAt(time));
      // The wind picks up as the flag climbs, and it opens out.
      shapeCloth(time, smooth(rise * 1.15));

      for (const { cloud, x } of clouds) cloud.position.x = x + 0.5 * time;

      // Start near the grass looking up, then climb level with the flag.
      camera.position.set(
        THREE.MathUtils.lerp(2.3, 1.5, rise),
        THREE.MathUtils.lerp(0.55, 7.5, rise),
        THREE.MathUtils.lerp(5.6, 6, rise),
      );
      camera.lookAt(0.65, THREE.MathUtils.lerp(1.95, 8.15, rise), 0);
    });
  },
};
