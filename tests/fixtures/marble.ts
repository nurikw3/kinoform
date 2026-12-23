import * as THREE from 'three';

const SLOPE = THREE.MathUtils.degToRad(10);
const BALL_R = 0.09;
const BOWL_X = 1.6;
const BOWL_FLOOR = 0.2;

// Each chute: travel direction, upper end x, lower end x, surface height at the upper end.
const CHUTES = [
  { dir: 1, from: -1.2, to: 0.9, top: 3.117 },
  { dir: -1, from: 1.35, to: -0.9, top: 2.197 },
  { dir: 1, from: -1.35, to: 0.9, top: 1.247 },
];

const surfaceY = (c: (typeof CHUTES)[number], x: number) =>
  c.top - Math.abs(x - c.from) * Math.tan(SLOPE);

// Deterministic value noise for the procedural wood.
const hash = (x: number, y: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const noise = (x: number, y: number) => {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = THREE.MathUtils.smoothstep(x - ix, 0, 1);
  const fy = THREE.MathUtils.smoothstep(y - iy, 0, 1);
  return THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(hash(ix, iy), hash(ix + 1, iy), fx),
    THREE.MathUtils.lerp(hash(ix, iy + 1), hash(ix + 1, iy + 1), fx),
    fy,
  );
};

function woodTexture(light: string, dark: string, seed: number) {
  const w = 512;
  const h = 128;
  const a = new THREE.Color(light).convertLinearToSRGB();
  const b = new THREE.Color(dark).convertLinearToSRGB();
  const data = new Uint8Array(w * h * 4);
  const c = new THREE.Color();
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const warp = noise(x / 90 + seed, y / 30) * 3.2;
      const ring = Math.pow(0.5 + 0.5 * Math.sin((y / h) * 38 + warp * 3 + seed), 3);
      const fibre = noise(x / 14, y / 1.6 + seed * 7);
      c.copy(a).lerp(b, THREE.MathUtils.clamp(ring * 0.65 + fibre * 0.35, 0, 1));
      data.set([c.r * 255, c.g * 255, c.b * 255, 255], (y * w + x) * 4);
    }
  }
  const t = new THREE.DataTexture(data, w, h);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

// Small studio panorama so the glass has something to reflect and refract.
function studioEnvironment() {
  const w = 256;
  const h = 128;
  const data = new Float32Array(w * h * 4);
  const box = (u: number, v: number, cu: number, cv: number, su: number, sv: number) =>
    Math.exp(-Math.pow((u - cu) / su, 8) - Math.pow((v - cv) / sv, 8));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const v = y / h; // 0 = down, 1 = up
      const key = box(u, v, 0.68, 0.74, 0.07, 0.11) * 7;
      const strip = box(u, v, 0.3, 0.6, 0.02, 0.22) * 3.5;
      const rim = box(u, v, 0.05, 0.55, 0.05, 0.12) * 2;
      data.set(
        [
          0.08 + v * 0.35 + key + strip * 0.75 + rim,
          0.07 + v * 0.36 + key * 0.95 + strip * 0.85 + rim * 0.6,
          0.07 + v * 0.42 + key * 0.86 + strip + rim * 0.35,
          1,
        ],
        (y * w + x) * 4,
      );
    }
  }
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.FloatType);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

// Piecewise smooth keyframes: [time, value].
function track(keys: number[][], time: number) {
  if (time <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    const [t1, v1] = keys[i];
    if (time <= t1) {
      const [t0, v0] = keys[i - 1];
      return THREE.MathUtils.lerp(v0, v1, THREE.MathUtils.smoothstep(time, t0, t1));
    }
  }
  return keys[keys.length - 1][1];
}

export default {
  id: 'glass-marble-zigzag',
  title: 'Стеклянный шарик и три желоба',
  prompt:
    'Стеклянный шарик скатывается по трём наклонным деревянным желобам зигзагом и падает в чашу внизу. Камера спускается вместе с шариком.',
  duration: 10,
  fps: 30,
  aspect: 16 / 9,
  build({ scene, camera, body, tag, onFrame }: any) {
    scene.background = new THREE.Color('#241c1a');
    scene.fog = new THREE.Fog('#241c1a', 8, 16);
    scene.environment = studioEnvironment();

    const wood = (light: string, dark: string, seed: number) =>
      new THREE.MeshStandardMaterial({
        map: woodTexture(light, dark, seed),
        roughness: 0.46,
        metalness: 0,
        envMapIntensity: 0.55,
      });
    const oak = wood('#c58a4e', '#8a5328', 1);
    const rail = wood('#a9693a', '#63361b', 4);
    const walnut = wood('#6b432a', '#2f1a10', 9);

    const add = (
      name: string,
      geometry: THREE.BufferGeometry,
      material: THREE.Material,
      position: [number, number, number],
    ) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = name;
      mesh.position.set(...position);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      scene.add(mesh);
      return mesh;
    };
    const solid = { type: 'fixed', friction: 0.5, restitution: 0.12 };

    // Chutes: a floor plank with a tall back rail and a low front lip.
    CHUTES.forEach((c, i) => {
      const length = Math.abs(c.to - c.from) / Math.cos(SLOPE);
      const midX = (c.from + c.to) / 2;
      const midY = surfaceY(c, midX);
      const nx = c.dir * Math.sin(SLOPE);
      const ny = Math.cos(SLOPE);
      const part = (
        name: string,
        height: number,
        depth: number,
        lift: number,
        z: number,
        material: THREE.Material,
      ) => {
        const mesh = add(name, new THREE.BoxGeometry(length, height, depth), material, [
          midX + nx * lift,
          midY + ny * lift,
          z,
        ]);
        mesh.rotation.z = -c.dir * SLOPE;
        body(mesh, solid);
      };
      part(`chute-${i}-floor`, 0.06, 0.34, -0.03, 0, oak);
      part(`chute-${i}-back`, 0.21, 0.04, 0.045, -0.15, rail);
      part(`chute-${i}-front`, 0.11, 0.04, -0.005, 0.15, rail);

      // Dowels that hold the chute on the two posts.
      for (const px of [-0.65, 0.65]) {
        const y = surfaceY(c, px) - 0.09;
        const dowel = add(
          `chute-${i}-dowel-${px}`,
          new THREE.CylinderGeometry(0.03, 0.03, 0.42, 16),
          walnut,
          [px, y, -0.16],
        );
        dowel.rotation.x = Math.PI / 2;
      }
    });

    for (const px of [-0.65, 0.65]) {
      add(`post-${px}`, new THREE.BoxGeometry(0.11, 3.2, 0.1), walnut, [px, 1.6, -0.39]);
      add(`post-foot-${px}`, new THREE.BoxGeometry(0.3, 0.08, 0.7), walnut, [px, 0.04, -0.39]);
    }

    // Upper end cap and the two catch boards that turn the marble around.
    const cap = add('start-cap', new THREE.BoxGeometry(0.06, 0.24, 0.34), walnut, [
      -1.22,
      CHUTES[0].top + 0.05,
      0,
    ]);
    body(cap, solid);
    [0, 1].forEach((i) => {
      const upper = CHUTES[i];
      const lower = CHUTES[i + 1];
      const high = surfaceY(upper, upper.to) + 0.26;
      const low = surfaceY(lower, lower.from) - 0.08;
      const board = add(
        `catch-board-${i}`,
        new THREE.BoxGeometry(0.08, high - low, 0.34),
        walnut,
        [upper.dir * 1.34, (high + low) / 2, 0],
      );
      body(board, { type: 'fixed', friction: 0.05, restitution: 0.08 });
    });

    // Glass marble with a coloured twist inside, so the rolling is visible.
    const glass = new THREE.MeshPhysicalMaterial({
      color: '#eafffb',
      roughness: 0.02,
      metalness: 0,
      transmission: 0.96,
      thickness: 0.16,
      ior: 1.5,
      attenuationColor: new THREE.Color('#7fe0d4'),
      attenuationDistance: 0.35,
      clearcoat: 1,
      clearcoatRoughness: 0.02,
      envMapIntensity: 1.6,
    });
    const first = CHUTES[0];
    const startX = -1.08;
    const ball = add('glass-marble', new THREE.SphereGeometry(BALL_R, 48, 32), glass, [
      startX,
      surfaceY(first, startX) + BALL_R / Math.cos(SLOPE) + 0.002,
      0,
    ]);
    ['#ff5a36', '#ffc83d', '#2f7dff'].forEach((color, k) => {
      const points = Array.from({ length: 24 }, (_, j) => {
        const s = j / 23;
        const angle = s * Math.PI * 1.6 + (k * Math.PI * 2) / 3;
        const radius = Math.sin(s * Math.PI) * BALL_R * 0.55;
        return new THREE.Vector3(
          Math.cos(angle) * radius,
          Math.sin(angle) * radius,
          (s - 0.5) * BALL_R * 1.5,
        );
      });
      const ribbon = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 48, BALL_R * 0.09, 8),
        new THREE.MeshStandardMaterial({
          color,
          emissive: color,
          emissiveIntensity: 0.45,
          roughness: 0.35,
        }),
      );
      ribbon.name = `marble-swirl-${k}`;
      ball.add(ribbon);
    });
    body(ball, { type: 'dynamic', mass: 0.08, friction: 0.5, restitution: 0.15 });
    tag(ball, { subject: true });

    // Ceramic bowl: a smooth lathe shell for the eye, simple blocks for physics.
    const profile = [
      [0.22, 0],
      [0.4, 0.06],
      [0.53, 0.16],
      [0.62, 0.32],
    ];
    const shell = [
      new THREE.Vector2(0.001, 0),
      ...profile.map(([r, y]) => new THREE.Vector2(r, y)),
      new THREE.Vector2(0.645, 0.34),
      new THREE.Vector2(0.675, 0.32),
      new THREE.Vector2(0.58, 0.13),
      new THREE.Vector2(0.44, 0.005),
      new THREE.Vector2(0.28, -0.06),
      new THREE.Vector2(0.001, -0.06),
    ];
    const bowl = add(
      'bowl',
      new THREE.LatheGeometry(shell, 96),
      new THREE.MeshPhysicalMaterial({
        color: '#1f5f7a',
        roughness: 0.22,
        clearcoat: 1,
        clearcoatRoughness: 0.08,
        side: THREE.DoubleSide,
      }),
      [BOWL_X, BOWL_FLOOR, 0],
    );
    const lip = new THREE.Mesh(
      new THREE.TorusGeometry(0.647, 0.014, 12, 96),
      new THREE.MeshStandardMaterial({ color: '#d9b877', roughness: 0.3, metalness: 0.8 }),
    );
    lip.name = 'bowl-lip';
    lip.rotation.x = Math.PI / 2;
    lip.position.y = 0.33;
    bowl.add(lip);

    const hidden = new THREE.MeshBasicMaterial();
    const base = add('bowl-collider-floor', new THREE.CylinderGeometry(0.23, 0.23, 0.06, 32), hidden, [
      BOWL_X,
      BOWL_FLOOR - 0.03,
      0,
    ]);
    base.visible = false;
    body(base, solid);
    const SEGMENTS = 32;
    const THICK = 0.05;
    for (let j = 0; j < profile.length - 1; j++) {
      const [r1, y1] = profile[j];
      const [r2, y2] = profile[j + 1];
      const slope = Math.atan2(y2 - y1, r2 - r1);
      const radius = (r1 + r2) / 2 + (Math.sin(slope) * THICK) / 2;
      const height = (y1 + y2) / 2 - (Math.cos(slope) * THICK) / 2;
      for (let k = 0; k < SEGMENTS; k++) {
        const phi = (k / SEGMENTS) * Math.PI * 2;
        const block = add(
          `bowl-collider-${j}-${k}`,
          new THREE.BoxGeometry(
            Math.hypot(r2 - r1, y2 - y1),
            THICK,
            ((Math.PI * 2 * r2) / SEGMENTS) * 1.04,
          ),
          hidden,
          [BOWL_X + Math.cos(phi) * radius, BOWL_FLOOR + height, Math.sin(phi) * radius],
        );
        block.rotation.set(0, -phi, slope, 'YZX');
        block.visible = false;
        body(block, solid);
      }
    }
    add('bowl-stand', new THREE.CylinderGeometry(0.34, 0.38, 0.14, 48), walnut, [BOWL_X, 0.07, 0]);

    // Room.
    const table = add('table', new THREE.BoxGeometry(14, 0.2, 5), wood('#5a3a28', '#2b1a12', 13), [
      0,
      -0.1,
      0,
    ]);
    body(table, solid);
    add(
      'back-wall',
      new THREE.BoxGeometry(16, 9, 0.1),
      new THREE.MeshStandardMaterial({ color: '#5d6b66', roughness: 0.95, envMapIntensity: 0.25 }),
      [0, 3.5, -1.35],
    );

    scene.add(new THREE.HemisphereLight('#dfe8ff', '#3a261a', 0.55));
    const key = new THREE.DirectionalLight('#ffe2bd', 2.6);
    key.name = 'key-light';
    key.position.set(-2.5, 6, 4);
    key.target.position.set(0.2, 1.4, 0);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -3.2, right: 3.2, top: 3.2, bottom: -3.2, far: 14 });
    key.shadow.bias = -0.0003;
    key.shadow.normalBias = 0.015;
    scene.add(key, key.target);
    const back = new THREE.DirectionalLight('#86b6ff', 1.1);
    back.name = 'rim-light';
    back.position.set(3.5, 2.5, 1.5);
    scene.add(back);
    const glow = new THREE.PointLight('#ffb36b', 2.2, 4, 2);
    glow.name = 'bowl-glow';
    glow.position.set(BOWL_X + 0.3, 1.1, 0.6);
    scene.add(glow);

    // The camera descends on a timeline that matches the marble's run.
    camera.fov = 34;
    camera.updateProjectionMatrix();
    const heights = [
      [0, 2.82],
      [1.2, 2.75],
      [2.9, 2.05],
      [3.7, 1.82],
      [5.3, 1.15],
      [6.2, 0.98],
      [7.8, 0.62],
      [10, 0.55],
    ];
    const sideways = [
      [0, -0.3],
      [2, 0.15],
      [4.3, -0.2],
      [6.3, 0.05],
      [8, 0.85],
      [10, 0.95],
    ];
    const distance = [
      [0, 4.3],
      [6.5, 4.3],
      [10, 3.3],
    ];
    const frame = (time: number) => {
      const y = track(heights, time);
      const x = track(sideways, time);
      camera.position.set(x + 0.35, y + 0.75, track(distance, time));
      camera.lookAt(x, y, 0);
    };
    frame(0);
    onFrame(frame);
  },
};
