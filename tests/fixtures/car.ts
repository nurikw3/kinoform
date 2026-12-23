import * as THREE from 'three';

const G = 9.81;
const WHEEL_R = 0.22;
const HALF_WB = 0.42;
const START_X = -5.6;
const RAMP_L = 2.0;
const RAMP_H = 0.7;
const TAKEOFF_V = 5.8;
const IDLE = 0.4;
const BRAKE = 2.3;
const DURATION = 7.5;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (a: number, b: number, v: number) => {
  const u = clamp01((v - a) / (b - a));
  return u * u * (3 - 2 * u);
};
const mix = (a: number, b: number, u: number) => a + (b - a) * u;

// ---------- motion (pure functions of time) ----------

// Floor + curved ramp (+ tangent extension), sampled by arc length.
const path: { s: number; x: number; y: number }[] = [];
{
  let s = 0;
  let px = START_X - 1;
  let py = 0;
  const push = (x: number, y: number) => {
    s += Math.hypot(x - px, y - py);
    path.push({ s, x, y });
    px = x;
    py = y;
  };
  push(START_X - 1, 0);
  push(0, 0);
  for (let i = 1; i <= 60; i++) push((RAMP_L * i) / 60, RAMP_H * (i / 60) ** 2);
  push(RAMP_L + 2, RAMP_H + ((2 * RAMP_H) / RAMP_L) * 2);
}
const pointAt = (s: number) => {
  let i = 1;
  while (i < path.length - 1 && path[i].s < s) i++;
  const a = path[i - 1];
  const b = path[i];
  const u = (s - a.s) / (b.s - a.s);
  return { x: mix(a.x, b.x, u), y: mix(a.y, b.y, u) };
};
const groundPose = (s: number) => {
  const r = pointAt(s - HALF_WB);
  const f = pointAt(s + HALF_WB);
  return { x: (r.x + f.x) / 2, y: (r.y + f.y) / 2, a: Math.atan2(f.y - r.y, f.x - r.x) };
};

const S0 = 1; // arc length at START_X
const S_TAKEOFF = path[path.length - 2].s;
const T_ACC = (2 * (S_TAKEOFF - S0)) / TAKEOFF_V;
const T_TAKEOFF = IDLE + T_ACC;
const LAUNCH = groundPose(S_TAKEOFF);
const THETA = Math.atan((2 * RAMP_H) / RAMP_L);
const VX = TAKEOFF_V * Math.cos(THETA);
const VY = TAKEOFF_V * Math.sin(THETA);
const LAND_PITCH = -0.19;

const airY = (t: number) => LAUNCH.y + VY * t - 0.5 * G * t * t;
let FLIGHT = VY / G;
while (airY(FLIGHT) > HALF_WB * Math.sin(-LAND_PITCH)) FLIGHT += 0.002;
const T_LAND = T_TAKEOFF + FLIGHT;
const LAND_X = LAUNCH.x + VX * FLIGHT;

function carState(t: number) {
  if (t < T_TAKEOFF) {
    const u = Math.max(0, t - IDLE);
    const s = S0 + 0.5 * (TAKEOFF_V / T_ACC) * u * u;
    return { ...groundPose(s), dist: s - S0 };
  }
  const base = S_TAKEOFF - S0;
  if (t < T_LAND) {
    const tau = t - T_TAKEOFF;
    const u = tau / FLIGHT;
    return {
      x: LAUNCH.x + VX * tau,
      y: airY(tau),
      a: mix(LAUNCH.a, LAND_PITCH, smooth(0, 1, u)),
      dist: base + TAKEOFF_V * tau,
    };
  }
  const tau = t - T_LAND;
  const roll = Math.min(tau, VX / BRAKE);
  const d = VX * roll - 0.5 * BRAKE * roll * roll;
  const a = LAND_PITCH * (1 - smooth(0, 0.16, tau));
  const hop = tau < 0.46 && tau > 0.16 ? 0.09 * Math.sin((Math.PI * (tau - 0.16)) / 0.3) : 0;
  return {
    x: LAND_X + d,
    y: HALF_WB * Math.sin(Math.abs(a)) + hop,
    a: a + hop * 0.35,
    dist: base + TAKEOFF_V * FLIGHT + d,
  };
}

// Slow motion in the air: table of video time -> simulation time.
const warp: { v: number; s: number }[] = [{ v: 0, s: 0 }];
{
  let v = 0;
  let s = 0;
  while (v < DURATION + 0.1) {
    const slow = smooth(T_TAKEOFF - 0.12, T_TAKEOFF + 0.14, s) * (1 - smooth(T_LAND - 0.16, T_LAND, s));
    s += 0.004;
    v += 0.004 / (1 - 0.6 * slow);
    warp.push({ v, s });
  }
}
const simTime = (v: number) => {
  let lo = 0;
  let hi = warp.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (warp[m].v < v) lo = m;
    else hi = m;
  }
  return mix(warp[lo].s, warp[hi].s, clamp01((v - warp[lo].v) / (warp[hi].v - warp[lo].v)));
};

// ---------- modelling helpers ----------

const mat = (color: number, roughness = 0.6, metalness = 0) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness });

function add(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  material: THREE.Material,
  x: number,
  y: number,
  z: number,
  name: string,
) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.name = name;
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const cyl = (r: number, h: number, n = 32) => new THREE.CylinderGeometry(r, r, h, n);

function slab(shape: THREE.Shape, depth: number, bevel: number) {
  const g = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel * 0.7,
    bevelSegments: 4,
    curveSegments: 24,
  });
  g.translate(0, 0, -depth / 2);
  return g;
}

function buildCar() {
  const car = new THREE.Group();
  car.name = 'toy-car';
  const chassis = new THREE.Group();
  chassis.name = 'chassis';
  car.add(chassis);

  const red = new THREE.MeshPhysicalMaterial({ color: 0xe3262f, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.15 });
  const white = mat(0xfff6e4, 0.35);
  const glass = mat(0x24486b, 0.08, 0.4);
  const dark = mat(0x1d1d22, 0.7);
  const chrome = mat(0xd8dde2, 0.2, 0.85);
  const yellow = mat(0xffc51f, 0.3, 0.1);

  const hull = new THREE.Shape();
  hull.moveTo(-0.73, 0.22);
  hull.lineTo(-0.69, 0.22);
  hull.absarc(-HALF_WB, 0.22, 0.27, Math.PI, 0, true);
  hull.lineTo(0.15, 0.22);
  hull.absarc(HALF_WB, 0.22, 0.27, Math.PI, 0, true);
  hull.lineTo(0.73, 0.22);
  hull.quadraticCurveTo(0.8, 0.44, 0.55, 0.49);
  hull.lineTo(-0.62, 0.53);
  hull.quadraticCurveTo(-0.77, 0.52, -0.73, 0.22);
  add(chassis, slab(hull, 0.5, 0.07), red, 0, 0, 0, 'hull');

  const cab = new THREE.Shape();
  cab.moveTo(-0.44, 0.5);
  cab.quadraticCurveTo(-0.38, 0.84, -0.16, 0.84);
  cab.lineTo(0.05, 0.84);
  cab.quadraticCurveTo(0.2, 0.82, 0.34, 0.49);
  cab.closePath();
  add(chassis, slab(cab, 0.4, 0.06), red, 0, 0, 0, 'cabin');

  const win = new THREE.Shape();
  win.moveTo(-0.33, 0.56);
  win.quadraticCurveTo(-0.29, 0.76, -0.15, 0.77);
  win.lineTo(0.04, 0.77);
  win.quadraticCurveTo(0.13, 0.75, 0.23, 0.55);
  win.closePath();
  for (const side of [-1, 1]) {
    add(chassis, slab(win, 0.012, 0), glass, 0, 0, side * 0.265, `side-window-${side}`);
    add(chassis, box(0.035, 0.23, 0.014), red, -0.07, 0.66, side * 0.274, `pillar-${side}`);
    const badge = add(chassis, cyl(0.095, 0.012), white, -0.02, 0.39, side * 0.325, `badge-${side}`);
    badge.rotation.x = Math.PI / 2;
    add(chassis, box(0.022, 0.11, 0.008), dark, -0.015, 0.39, side * 0.333, `badge-one-${side}`);
    const lamp = new THREE.MeshStandardMaterial({ color: 0xfff3b0, emissive: 0xffd95a, emissiveIntensity: 0.9 });
    add(chassis, new THREE.SphereGeometry(0.065, 20, 14), lamp, 0.73, 0.38, side * 0.18, `headlight-${side}`);
    add(chassis, box(0.04, 0.07, 0.1), mat(0x8c0d18, 0.2), -0.755, 0.42, side * 0.18, `taillight-${side}`);
    add(chassis, box(0.05, 0.15, 0.04), dark, -0.62, 0.58, side * 0.2, `spoiler-post-${side}`);
  }
  const screen = add(chassis, box(0.012, 0.3, 0.36), glass, 0.318, 0.66, 0, 'windscreen');
  screen.rotation.z = 0.43;
  add(chassis, box(0.2, 0.045, 0.66), white, -0.65, 0.665, 0, 'spoiler');
  add(chassis, box(0.26, 0.012, 0.15), white, -0.09, 0.906, 0, 'roof-stripe');
  const hood = add(chassis, box(0.27, 0.012, 0.15), white, 0.46, 0.546, 0, 'hood-stripe');
  hood.rotation.z = -0.035;
  add(chassis, box(0.09, 0.09, 0.62), chrome, 0.75, 0.24, 0, 'bumper-front');
  add(chassis, box(0.09, 0.09, 0.62), chrome, -0.75, 0.24, 0, 'bumper-rear');
  add(chassis, box(0.3, 0.1, 0.5), dark, 0, 0.21, 0, 'belly');

  // wind-up key on the back
  const key = new THREE.Group();
  key.name = 'wind-up-key';
  key.position.set(-0.56, 0.66, 0);
  key.rotation.z = 0.45;
  chassis.add(key);
  add(key, cyl(0.028, 0.26, 12), chrome, 0, 0.1, 0, 'key-shaft');
  for (const side of [-1, 1]) {
    const loop = add(key, new THREE.TorusGeometry(0.085, 0.032, 12, 28), yellow, 0, 0.27, side * 0.1, `key-loop-${side}`);
    loop.rotation.y = Math.PI / 2;
  }

  const wheels: THREE.Group[] = [];
  for (const wx of [-HALF_WB, HALF_WB]) {
    add(car, cyl(0.035, 0.86, 12), chrome, wx, WHEEL_R, 0, `axle-${wx}`).rotation.x = Math.PI / 2;
    for (const side of [-1, 1]) {
      const id = `${wx > 0 ? 'front' : 'rear'}-${side > 0 ? 'near' : 'far'}`;
      const wheel = new THREE.Group();
      wheel.name = `wheel-${id}`;
      wheel.position.set(wx, WHEEL_R, side * 0.43);
      car.add(wheel);
      add(wheel, new THREE.TorusGeometry(WHEEL_R - 0.07, 0.07, 16, 36), dark, 0, 0, 0, `tyre-${id}`);
      add(wheel, cyl(0.125, 0.11), yellow, 0, 0, 0, `hub-${id}`).rotation.x = Math.PI / 2;
      for (let k = 0; k < 3; k++) {
        const spoke = add(wheel, box(0.21, 0.035, 0.02), white, 0, 0, side * 0.062, `spoke-${id}-${k}`);
        spoke.rotation.z = (k * Math.PI) / 3;
      }
      add(wheel, new THREE.SphereGeometry(0.042, 16, 12), red, 0, 0, side * 0.07, `cap-${id}`);
      wheels.push(wheel);
    }
  }
  return { car, chassis, key, wheels };
}

function buildRoom(scene: THREE.Scene) {
  const woods = [0xc98f55, 0xbd834b, 0xd39b61, 0xc48a50].map((c) => mat(c, 0.55));
  for (let row = 0; row < 26; row++) {
    const z = -6.3 + row * 0.6;
    for (let i = 0; i < 12; i++) {
      const x = -22 + i * 4.2 + ((row * 1.7) % 4.2);
      add(scene, box(4.185, 0.2, 0.585), woods[(row * 3 + i) % 4], x, -0.1, z, `plank-${row}-${i}`).castShadow = false;
    }
  }
  add(scene, box(60, 12, 0.3), mat(0x9fc7c4, 0.95), 4, 6, -6.8, 'wall');
  add(scene, box(60, 0.45, 0.12), mat(0xf5efe2, 0.6), 4, 0.22, -6.6, 'baseboard');

  // road tape on the floor
  const tape = mat(0xf7f0df, 0.8);
  for (let x = -9; x < 15; x += 0.9) {
    if (x > -0.5 && x < 5) continue;
    for (const z of [-0.8, 0.8]) add(scene, box(0.5, 0.008, 0.07), tape, x, 0.004, z, `tape-${x.toFixed(1)}-${z}`);
  }
  // start line
  for (let i = 0; i < 12; i++) {
    for (let j = 0; j < 2; j++) {
      add(scene, box(0.12, 0.008, 0.12), mat((i + j) % 2 ? 0x222222 : 0xffffff, 0.8), START_X + 0.85 + j * 0.12, 0.005, -0.66 + i * 0.12, `start-${i}-${j}`);
    }
  }

  // toy blocks, balls and crayons along the back
  const colors = [0xef476f, 0xffd166, 0x06d6a0, 0x118ab2, 0xf78c3b];
  const blocks: [number, number, number, number][] = [
    [-6.2, 0.3, -2.6, 0.2], [-5.5, 0.3, -2.8, -0.3], [-5.85, 0.9, -2.7, 0.5], [-1.2, 0.3, -3.4, 0.7],
    [7.2, 0.3, -2.4, -0.4], [7.9, 0.3, -2.7, 0.3], [7.5, 0.9, -2.55, 0.1], [7.55, 1.5, -2.55, -0.5], [13.5, 0.3, -1.9, 0.6],
  ];
  blocks.forEach(([x, y, z, yaw], i) => {
    const b = add(scene, box(0.6, 0.6, 0.6), mat(colors[i % 5], 0.45), x, y, z, `block-${i}`);
    b.rotation.y = yaw;
    add(b, cyl(0.17, 0.02), mat(0xfff6e4, 0.6), 0, 0, 0.31, `block-dot-${i}`).rotation.x = Math.PI / 2;
  });
  add(scene, new THREE.SphereGeometry(0.55, 40, 28), mat(0x3a78d8, 0.3), 1.2, 0.55, -3.6, 'ball-blue');
  add(scene, new THREE.SphereGeometry(0.35, 32, 20), mat(0xf2c230, 0.3), 10.4, 0.35, -2.6, 'ball-yellow');
  for (let i = 0; i < 4; i++) {
    const crayon = new THREE.Group();
    crayon.name = `crayon-${i}`;
    crayon.position.set(3.2 + i * 0.42, 0.09, -2.5 + (i % 2) * 0.25);
    crayon.rotation.y = 1.2 + i * 0.22;
    scene.add(crayon);
    const m = mat(colors[(i + 1) % 5], 0.7);
    add(crayon, cyl(0.09, 1.1, 16), m, 0, 0, 0, `crayon-body-${i}`).rotation.z = Math.PI / 2;
    add(crayon, new THREE.ConeGeometry(0.09, 0.22, 16), m, -0.66, 0, 0, `crayon-tip-${i}`).rotation.z = Math.PI / 2;
  }
  // framed pictures on the wall
  [-6, 3, 11].forEach((x, i) => {
    add(scene, box(2.4, 1.7, 0.1), mat(0xf5efe2), x, 2.7, -6.6, `frame-${i}`);
    add(scene, box(2.1, 1.4, 0.04), mat([0xf4a261, 0x5e81ac, 0xe76f51][i], 0.8), x, 2.7, -6.53, `picture-${i}`);
    add(scene, new THREE.CircleGeometry(0.3, 32), mat(0xfff0b8, 0.8), x + 0.45, 2.95, -6.5, `sun-${i}`);
  });
}

function buildRamp(scene: THREE.Scene) {
  const ramp = new THREE.Group();
  ramp.name = 'ramp';
  scene.add(ramp);
  const profile = new THREE.Shape();
  profile.moveTo(0, 0);
  for (let i = 1; i <= 30; i++) profile.lineTo((RAMP_L * i) / 30, RAMP_H * (i / 30) ** 2);
  profile.lineTo(RAMP_L, 0);
  profile.closePath();
  add(ramp, slab(profile, 1.25, 0), mat(0x2f80ed, 0.35), 0, 0.002, 0, 'ramp-wedge');
  for (const side of [-1, 1]) {
    for (let i = 0; i < 12; i++) {
      const x0 = (RAMP_L * i) / 12;
      const x1 = (RAMP_L * (i + 1)) / 12;
      const y0 = RAMP_H * (i / 12) ** 2;
      const y1 = RAMP_H * ((i + 1) / 12) ** 2;
      const curb = add(ramp, box(Math.hypot(x1 - x0, y1 - y0) + 0.01, 0.07, 0.09), mat(i % 2 ? 0xffffff : 0xef3b36, 0.4), (x0 + x1) / 2, (y0 + y1) / 2 + 0.015, side * 0.64, `curb-${side}-${i}`);
      curb.rotation.z = Math.atan2(y1 - y0, x1 - x0);
    }
  }
}

function buildBooks(scene: THREE.Scene) {
  const books = new THREE.Group();
  books.name = 'book-stack';
  scene.add(books);
  const paper = mat(0xf3e9cf, 0.9);
  const gold = mat(0xe6bc5c, 0.3, 0.6);
  // width, height, depth, color, yaw, x offset
  const spec: [number, number, number, number, number, number][] = [
    [1.36, 0.22, 1.7, 0x2d5d46, 0.04, 0],
    [1.2, 0.17, 1.55, 0x8e2f3c, -0.07, 0.04],
    [1.28, 0.2, 1.6, 0x27447a, 0.06, -0.03],
    [1.08, 0.17, 1.4, 0xd9822b, -0.05, 0.02],
  ];
  let y = 0;
  spec.forEach(([w, h, d, color, yaw, dx], i) => {
    const book = new THREE.Group();
    book.name = `book-${i}`;
    book.position.set(LAUNCH.x + 1.65 + dx, y + h / 2, 0);
    book.rotation.y = yaw;
    books.add(book);
    const cover = mat(color, 0.6);
    add(book, box(w - 0.06, h - 0.07, d - 0.06), paper, 0, 0, -0.01, `pages-${i}`);
    add(book, box(w, 0.035, d), cover, 0, h / 2 - 0.0175, 0, `cover-top-${i}`);
    add(book, box(w, 0.035, d), cover, 0, -h / 2 + 0.0175, 0, `cover-bottom-${i}`);
    add(book, box(w, h, 0.07), cover, 0, 0, d / 2 - 0.035, `spine-${i}`);
    for (const bx of [-w * 0.34, w * 0.34]) add(book, box(0.05, h + 0.004, 0.006), gold, bx, 0, d / 2, `band-${i}-${bx.toFixed(2)}`);
    add(book, box(w * 0.36, h * 0.4, 0.006), gold, 0, 0, d / 2, `label-${i}`);
    y += h;
  });
}

export default {
  id: 'toy-car-book-jump',
  title: 'Прыжок через книги',
  prompt: 'Игрушечная машинка с колёсами разгоняется, заезжает на трамплин, перелетает через стопку книг и приземляется. Камера следует за машинкой.',
  duration: DURATION,
  fps: 30,
  aspect: 16 / 9,
  build({ scene, camera, tag, onFrame }: any) {
    scene.background = new THREE.Color(0x9fc7c4);
    scene.fog = new THREE.Fog(0x9fc7c4, 16, 34);

    scene.add(new THREE.HemisphereLight(0xeaf4ff, 0x8a6240, 1.25));
    const sun = new THREE.DirectionalLight(0xfff0d6, 2.4);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 0.5, far: 30 });
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.02;
    scene.add(sun, sun.target);

    buildRoom(scene);
    buildRamp(scene);
    buildBooks(scene);
    const { car, chassis, key, wheels } = buildCar();
    scene.add(car);
    tag(car, { subject: true });

    // dust puffs: behind the wheels at the start and on landing
    const dustMat = new THREE.MeshStandardMaterial({ color: 0xf1e2c8, roughness: 1, transparent: true, opacity: 0.7, depthWrite: false });
    const puffs = [
      { t: IDLE, x: START_X - HALF_WB, n: 10 },
      { t: T_LAND, x: LAND_X + 0.3, n: 22 },
    ].flatMap((burst, b) =>
      Array.from({ length: burst.n }, (_, i) => {
        const m = add(scene, new THREE.IcosahedronGeometry(0.1, 1), dustMat.clone(), 0, -1, 0, `dust-${b}-${i}`);
        m.castShadow = false;
        const side = i % 2 ? 1 : -1;
        const k = (i * 0.618) % 1;
        return {
          m,
          t: burst.t,
          x: burst.x - k * 0.5,
          z: side * (0.45 + k * 0.15),
          vx: b === 0 ? -0.6 - k : (k - 0.4) * 2.4,
          vz: side * (0.3 + ((i * 0.37) % 1) * 0.9),
        };
      }),
    );

    // camera keys: time, azimuth (+ = behind the car), distance, height
    const keys: [number, number, number, number][] = [
      [0, 0.95, 4.3, 1.5],
      [IDLE + T_ACC * 0.55, 0.65, 4.9, 1.6],
      [T_TAKEOFF, 0.18, 5.7, 1.35],
      [T_TAKEOFF + FLIGHT * 0.55, -0.05, 5.6, 1.1],
      [T_LAND + 0.25, -0.42, 5.2, 1.4],
      [T_LAND + 2.1, -0.85, 4.3, 1.55],
    ];

    onFrame((time: number) => {
      const t = simTime(time);
      const c = carState(t);
      car.position.set(c.x, c.y, 0);
      car.rotation.z = c.a;
      for (const w of wheels) w.rotation.z = -c.dist / WHEEL_R;

      // suspension: squat before the start, compression on touchdown
      const since = t - T_LAND;
      const squash = since > 0 ? Math.exp(-since * 6) * Math.sin(since * 22) : 0;
      const rev = t < IDLE ? Math.sin(t * 70) * 0.006 : 0;
      chassis.position.y = -0.075 * squash + rev;
      chassis.scale.set(1 + 0.05 * squash, 1 - 0.07 * squash, 1 + 0.05 * squash);
      chassis.rotation.z = 0.05 * smooth(IDLE, IDLE + 0.25, t) * (1 - smooth(IDLE + 0.5, IDLE + 1.1, t));
      key.rotation.y = t * 9;

      for (const p of puffs) {
        const age = t - p.t;
        const alive = age > 0 && age < 0.9;
        p.m.visible = alive;
        if (!alive) continue;
        const e = (1 - Math.exp(-age * 4)) / 4;
        p.m.position.set(p.x + p.vx * e * 2, 0.08 + age * 0.22, p.z + p.vz * e * 2);
        p.m.scale.setScalar(0.5 + age * 1.8);
        (p.m.material as THREE.MeshStandardMaterial).opacity = 0.65 * (1 - age / 0.9);
      }

      let i = 0;
      while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
      const k0 = keys[i];
      const k1 = keys[i + 1];
      const u = smooth(k0[0], k1[0], t);
      const az = mix(k0[1], k1[1], u);
      const dist = mix(k0[2], k1[2], u);
      const height = mix(k0[3], k1[3], u);
      // look slightly ahead during the jump so the books and landing stay in frame
      const lead = 0.5 * smooth(0.8, T_TAKEOFF, t) * (1 - smooth(T_LAND - 0.3, T_LAND + 0.6, t));
      const shake = since > 0 ? Math.exp(-since * 9) * Math.sin(since * 48) * 0.05 : 0;
      const fx = c.x + lead;
      const fy = 0.45 + c.y * 0.6;
      camera.position.set(fx - Math.sin(az) * dist, height + c.y * 0.3 + shake, Math.cos(az) * dist);
      camera.fov = 40;
      camera.updateProjectionMatrix();
      camera.lookAt(fx, fy + shake, 0);

      sun.position.set(c.x - 3, 8, 5);
      sun.target.position.set(c.x + 1, 0, 0);
    });
  },
};
