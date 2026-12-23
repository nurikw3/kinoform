import * as THREE from 'three';

const DURATION = 11.5;
const FLOOR_H = 2.4;
const TOP = FLOOR_H * 3; // third floor
const SHAFT_X = -0.9;
const CAR_Z = -0.9;
const CAR_LIP = 0.02; // car floor sits just above the slab
const DOCK_X = 1.5;
const LANDING_Z = 0.75;
const WHEEL_R = 0.14;

/** Smooth 0..1 ramp between two times. */
const ramp = (t: number, from: number, to: number) => {
  const x = THREE.MathUtils.clamp((t - from) / (to - from), 0, 1);
  return x * x * x * (x * (x * 6 - 15) + 10);
};
const lerp = THREE.MathUtils.lerp;

const carHeight = (t: number) => TOP * ramp(t, 1.2, 6.4);

type Vec = [number, number, number];

const mat = (color: number, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...extra });

function mesh(
  parent: THREE.Object3D,
  name: string,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  position: Vec,
  shadows = true,
) {
  const m = new THREE.Mesh(geometry, material);
  m.name = name;
  m.position.set(...position);
  m.castShadow = shadows;
  m.receiveShadow = shadows;
  parent.add(m);
  return m;
}

const box = (
  parent: THREE.Object3D,
  name: string,
  size: Vec,
  material: THREE.Material,
  position: Vec,
  shadows = true,
) => mesh(parent, name, new THREE.BoxGeometry(...size), material, position, shadows);

function group(parent: THREE.Object3D, name: string, position: Vec = [0, 0, 0]) {
  const g = new THREE.Group();
  g.name = name;
  g.position.set(...position);
  parent.add(g);
  return g;
}

// Seven-segment signs: [x, y, horizontal]
const SEGMENTS: Record<string, [number, number, boolean]> = {
  a: [0, 0.17, true],
  b: [0.09, 0.085, false],
  c: [0.09, -0.085, false],
  d: [0, -0.17, true],
  e: [-0.09, -0.085, false],
  f: [-0.09, 0.085, false],
  g: [0, 0, true],
};
const GLYPHS = ['acdef', 'bc', 'abged', 'abgcd']; // G, 1, 2, 3

function buildShell(scene: THREE.Scene) {
  const shell = group(scene, 'building');
  const concrete = mat(0xe9e0d0);
  const edge = mat(0xb5533c);
  const wallColors = [0x6f8f8a, 0x8d86a8, 0xb98a72, 0x5f7f9f];
  const planks = [0xb99169, 0x9c8f80, 0xa87f5d, 0xc7a47a];

  for (let level = 0; level <= 4; level++) {
    const y = level * FLOOR_H;
    const floorMat = mat(level < 4 ? planks[level] : 0x8a5a4a);
    const slab = (name: string, x0: number, x1: number, z0: number, z1: number) => {
      box(shell, `${name}-${level}`, [x1 - x0, 0.18, z1 - z0], concrete,
        [(x0 + x1) / 2, y - 0.11, (z0 + z1) / 2]);
      box(shell, `${name}-top-${level}`, [x1 - x0, 0.02, z1 - z0], floorMat,
        [(x0 + x1) / 2, y - 0.01, (z0 + z1) / 2]);
      if (z1 > 1) {
        box(shell, `${name}-trim-${level}`, [x1 - x0, 0.2, 0.04], edge,
          [(x0 + x1) / 2, y - 0.1, z1 + 0.02]);
      }
    };
    if (level === 0 || level === 4) {
      slab('slab', -4, 4, -2.1, 1.6);
    } else {
      slab('slab-left', -4, SHAFT_X - 0.98, -2.1, 1.6);
      slab('slab-right', SHAFT_X + 0.98, 4, -2.1, 1.6);
      slab('slab-front', SHAFT_X - 0.98, SHAFT_X + 0.98, -0.1, 1.6);
    }
    if (level === 4) continue;

    box(shell, `back-wall-${level}`, [8, FLOOR_H - 0.2, 0.12], mat(wallColors[level]),
      [0, y + (FLOOR_H - 0.2) / 2, -2.16]);
    box(shell, `skirting-${level}`, [8, 0.1, 0.03], concrete, [0, y + 0.05, -2.08], false);

    // Ceiling lamp
    box(shell, `lamp-${level}`, [1.1, 0.04, 0.3],
      mat(0xfff1cf, { emissive: 0xffdc9a, emissiveIntensity: 1.3 }),
      [1.9, y + FLOOR_H - 0.22, -0.7], false);
    const glow = new THREE.PointLight(0xffd9a0, 2.2, 4, 1.6);
    glow.position.set(1.9, y + FLOOR_H - 0.45, -0.6);
    shell.add(glow);
  }

  for (const side of [-1, 1]) {
    box(shell, `side-wall-${side}`, [0.18, TOP + FLOOR_H, 3.8], concrete,
      [side * 4.09, (TOP + FLOOR_H) / 2 - 0.1, -0.3]);
  }
  box(shell, 'parapet', [8.36, 0.35, 0.2], edge, [0, TOP + FLOOR_H + 0.17, 1.5]);
}

function buildSigns(scene: THREE.Scene) {
  return GLYPHS.map((glyph, level) => {
    const sign = group(scene, `floor-sign-${level}`, [0.55, level * FLOOR_H + 1.55, -2.04]);
    box(sign, `sign-plate-${level}`, [0.42, 0.58, 0.04], mat(0x20262e), [0, 0, 0], false);
    const lit = mat(0xfff4dd, { emissive: 0xffa630, emissiveIntensity: 0 });
    for (const key of glyph) {
      const [x, y, flat] = SEGMENTS[key];
      box(sign, `sign-${level}-${key}`, flat ? [0.17, 0.035, 0.02] : [0.035, 0.15, 0.02],
        lit, [x, y, 0.035], false);
    }
    return lit;
  });
}

function plant(parent: THREE.Object3D, name: string, x: number, y: number, z: number) {
  const p = group(parent, name, [x, y, z]);
  mesh(p, `${name}-pot`, new THREE.CylinderGeometry(0.17, 0.12, 0.3, 20), mat(0xc4673f), [0, 0.15, 0]);
  const leaf = mat(0x3f7d4a, { flatShading: true });
  const blobs: [number, number, number, number][] = [
    [0, 0.55, 0, 0.24], [-0.13, 0.72, 0.03, 0.17], [0.12, 0.79, -0.04, 0.15],
  ];
  blobs.forEach(([bx, by, bz, r], i) =>
    mesh(p, `${name}-leaves-${i}`, new THREE.IcosahedronGeometry(r, 0), leaf, [bx, by, bz]));
}

function furnish(scene: THREE.Scene) {
  const f = group(scene, 'furniture');
  const wood = mat(0x8a5c3b);
  const dark = mat(0x2d333b);
  const cream = mat(0xf0e6d2);

  const desk = (name: string, x: number, y: number) => {
    box(f, `${name}-top`, [1.2, 0.07, 0.6], wood, [x, y + 0.72, -1.5]);
    for (const side of [-0.54, 0.54]) {
      box(f, `${name}-leg-${side}`, [0.07, 0.69, 0.52], wood, [x + side, y + 0.345, -1.5]);
    }
    box(f, `${name}-screen`, [0.55, 0.34, 0.04], dark, [x, y + 1.05, -1.62]);
    box(f, `${name}-stand`, [0.07, 0.14, 0.07], dark, [x, y + 0.82, -1.62]);
  };

  // Ground floor: lobby
  desk('reception', 2.4, 0);
  plant(f, 'lobby-plant', -3.3, 0, -1.3);
  box(f, 'front-door', [0.95, 1.75, 0.05], wood, [-2.6, 0.875, -2.07]);
  mesh(f, 'door-knob', new THREE.SphereGeometry(0.05, 12, 8), mat(0xe8b84a, { metalness: 0.7, roughness: 0.3 }),
    [-2.28, 0.85, -2.02]);

  // First floor: office
  desk('office-desk', 2.2, FLOOR_H);
  desk('office-desk-left', -2.9, FLOOR_H);
  plant(f, 'office-plant', 3.55, FLOOR_H, -1.4);

  // Second floor: lounge
  const sofa = mat(0xd9a441);
  box(f, 'sofa-seat', [1.6, 0.3, 0.65], sofa, [2.4, FLOOR_H * 2 + 0.23, -1.55]);
  box(f, 'sofa-back', [1.6, 0.55, 0.18], sofa, [2.4, FLOOR_H * 2 + 0.55, -1.92]);
  for (const side of [-0.87, 0.87]) {
    box(f, `sofa-arm-${side}`, [0.16, 0.52, 0.7], sofa, [2.4 + side, FLOOR_H * 2 + 0.26, -1.55]);
  }
  box(f, 'bookcase', [1.1, 1.5, 0.3], wood, [-3, FLOOR_H * 2 + 0.75, -1.93]);
  const spines = [0xc0504a, 0x3f7f8c, 0xe2b857, 0x6d5a8d, 0xf0e6d2];
  for (let shelf = 0; shelf < 3; shelf++) {
    for (let i = 0; i < 7; i++) {
      const h = 0.26 + ((i * 3 + shelf) % 4) * 0.035;
      box(f, `book-${shelf}-${i}`, [0.1, h, 0.06], mat(spines[(i + shelf * 2) % spines.length]),
        [-3.4 + i * 0.13, FLOOR_H * 2 + 0.18 + shelf * 0.45 + h / 2, -1.75], false);
    }
  }

  // Third floor: the robot's destination
  plant(f, 'top-plant', 3.35, TOP, -0.9);
  plant(f, 'top-plant-left', -3.2, TOP, -1.2);
  const frames: [number, number, number, number][] = [
    [1.45, 1.45, 0.6, 0xe76f51], [2.3, 1.6, 0.45, 0x2a9d8f], [-2.9, 1.45, 0.7, 0xe9c46a],
  ];
  frames.forEach(([x, y, w, color], i) => {
    box(f, `frame-${i}`, [w, w * 0.8, 0.04], cream, [x, TOP + y, -2.08], false);
    box(f, `art-${i}`, [w * 0.75, w * 0.55, 0.02], mat(color), [x, TOP + y, -2.05], false);
  });
}

function buildShaft(scene: THREE.Scene) {
  const shaft = group(scene, 'shaft');
  const steel = mat(0x5b6673, { metalness: 0.6, roughness: 0.35 });
  const height = TOP + FLOOR_H - 0.2;
  for (const x of [-0.9, 0.9]) {
    box(shaft, `rail-back-${x}`, [0.07, height, 0.07], steel, [SHAFT_X + x, height / 2, -1.82]);
  }
  for (let level = 1; level <= 4; level++) {
    box(shaft, `brace-${level}`, [1.87, 0.07, 0.07], steel, [SHAFT_X, level * FLOOR_H - 0.24, -1.84]);
  }
  const wheel = group(shaft, 'pulley', [SHAFT_X, height - 0.22, CAR_Z]);
  const rim = mesh(wheel, 'pulley-rim', new THREE.TorusGeometry(0.17, 0.035, 10, 32), steel, [0, 0, 0]);
  rim.rotation.y = 0;
  box(wheel, 'pulley-spoke-h', [0.34, 0.035, 0.035], steel, [0, 0, 0]);
  box(wheel, 'pulley-spoke-v', [0.035, 0.34, 0.035], steel, [0, 0, 0]);

  const cableMat = mat(0x2a2f36, { metalness: 0.5 });
  const cableGeo = new THREE.CylinderGeometry(0.012, 0.012, 1, 8);
  const cable = mesh(shaft, 'cable', cableGeo, cableMat, [SHAFT_X, 0, CAR_Z], false);
  const weightCable = mesh(shaft, 'weight-cable', cableGeo, cableMat, [SHAFT_X, 0, -1.9], false);
  const weight = box(shaft, 'counterweight', [0.55, 0.8, 0.12], mat(0x39424d, { metalness: 0.5 }),
    [SHAFT_X, TOP, -1.9]);
  return { wheel, cable, weightCable, weight, pulleyY: height - 0.22 };
}

function buildCar(scene: THREE.Scene) {
  const car = group(scene, 'elevator-car', [SHAFT_X, 0, CAR_Z]);
  const brass = mat(0xd8a84e, { metalness: 0.65, roughness: 0.3 });
  const glass = mat(0xbfe8ff, {
    transparent: true, opacity: 0.14, roughness: 0.05, metalness: 0.1, depthWrite: false,
  });

  box(car, 'car-floor', [1.6, 0.12, 1.5], mat(0x343b46), [0, CAR_LIP - 0.06, 0]);
  box(car, 'car-floor-trim', [1.62, 0.05, 0.04], brass, [0, CAR_LIP - 0.04, 0.755]);
  box(car, 'car-roof', [1.6, 0.1, 1.5], brass, [0, 1.85, 0]);
  box(car, 'car-light', [0.7, 0.03, 0.5],
    mat(0xffffff, { emissive: 0xfff0c8, emissiveIntensity: 1.5 }), [0, 1.785, 0], false);
  const lamp = new THREE.PointLight(0xfff0d0, 1.8, 2.6, 1.5);
  lamp.position.set(0, 1.55, 0.2);
  car.add(lamp);

  for (const x of [-0.765, 0.765]) {
    for (const z of [-0.715, 0.715]) {
      box(car, `car-post-${x}-${z}`, [0.07, 1.8, 0.07], brass, [x, 0.91, z]);
    }
    box(car, `car-side-glass-${x}`, [0.02, 1.75, 1.36], glass, [x, 0.9, 0], false);
    box(car, `car-handrail-${x}`, [0.04, 0.04, 1.36], brass, [x * 0.94, 0.8, 0]);
  }
  box(car, 'car-back-glass', [1.46, 1.75, 0.02], glass, [0, 0.9, -0.715], false);
  box(car, 'car-hanger', [0.3, 0.14, 0.2], brass, [0, 1.97, 0]);

  // Doors fold toward the jambs
  const doors = [-1, 1].map((side) => {
    const door = group(car, `door-${side}`, [side * 0.73, 0, 0.73]);
    const cx = -side * 0.365;
    box(door, `door-glass-${side}`, [0.72, 1.74, 0.02], glass, [cx, 0.9, 0], false);
    for (const y of [0.06, 1.76]) {
      box(door, `door-rail-${side}-${y}`, [0.73, 0.06, 0.04], brass, [cx, y, 0]);
    }
    for (const x of [-0.34, 0.34]) {
      box(door, `door-stile-${side}-${x}`, [0.045, 1.74, 0.04], brass, [cx + x, 0.9, 0]);
    }
    return door;
  });
  return { car, doors };
}

function buildRobot(scene: THREE.Scene) {
  const robot = group(scene, 'robot', [SHAFT_X, CAR_LIP, CAR_Z]);
  const orange = mat(0xff8a2a, { roughness: 0.4, emissive: 0x3a1600 });
  const white = mat(0xfaf6ee, { roughness: 0.35 });
  const black = mat(0x1d232b, { roughness: 0.3 });
  const cyan = mat(0x8ffcff, { emissive: 0x35e6ff, emissiveIntensity: 2 });

  const tyre = new THREE.CylinderGeometry(WHEEL_R, WHEEL_R, 0.1, 28);
  const wheels = [-1, 1].map((side) => {
    const wheel = group(robot, `wheel-${side}`, [side * 0.25, WHEEL_R, 0]);
    mesh(wheel, `tyre-${side}`, tyre, black, [0, 0, 0]).rotation.z = Math.PI / 2;
    box(wheel, `hub-${side}`, [0.02, 0.17, 0.05], white, [side * 0.055, 0, 0]);
    return wheel;
  });

  mesh(robot, 'torso', new THREE.CylinderGeometry(0.19, 0.22, 0.34, 32), orange, [0, 0.34, 0]);
  box(robot, 'chest-panel', [0.18, 0.12, 0.03], white, [0, 0.37, 0.2]);
  mesh(robot, 'chest-light', new THREE.SphereGeometry(0.025, 12, 8), cyan, [0, 0.37, 0.22], false);
  mesh(robot, 'neck', new THREE.CylinderGeometry(0.06, 0.06, 0.08, 16), black, [0, 0.54, 0]);

  const arms = [-1, 1].map((side) => {
    const arm = group(robot, `arm-${side}`, [side * 0.23, 0.45, 0]);
    mesh(arm, `upper-arm-${side}`, new THREE.CapsuleGeometry(0.04, 0.17, 4, 12), white, [side * 0.02, -0.1, 0]);
    mesh(arm, `hand-${side}`, new THREE.SphereGeometry(0.055, 14, 10), orange, [side * 0.02, -0.24, 0]);
    return arm;
  });

  const head = group(robot, 'head', [0, 0.73, 0]);
  const skull = mesh(head, 'skull', new THREE.SphereGeometry(0.2, 32, 20), white, [0, 0, 0]);
  skull.scale.set(1.15, 0.92, 1);
  box(head, 'visor', [0.29, 0.14, 0.07], black, [0, 0.01, 0.17]);
  const eyes = [-0.065, 0.065].map((x) =>
    mesh(head, `eye-${x}`, new THREE.SphereGeometry(0.032, 14, 10), cyan, [x, 0.01, 0.205], false));
  mesh(head, 'antenna', new THREE.CylinderGeometry(0.01, 0.01, 0.14, 8), black, [0, 0.24, 0]);
  const tip = mat(0xff5548, { emissive: 0xff2a1a, emissiveIntensity: 1 });
  mesh(head, 'antenna-tip', new THREE.SphereGeometry(0.035, 14, 10), tip, [0, 0.32, 0]);

  return { robot, wheels, arms, head, eyes, tip };
}

export default {
  id: 'glass-elevator-robot',
  title: 'A robot rides the glass elevator',
  prompt:
    'A glass elevator carries a small robot from the ground floor to the third floor of a cutaway building, the doors open and the robot rolls out. The camera rises with the elevator.',
  duration: DURATION,
  fps: 30,
  aspect: 16 / 9,
  build({ scene, camera, tag, onFrame }: any) {
    scene.background = new THREE.Color(0xbfdcea);
    scene.add(new THREE.HemisphereLight(0xeaf6ff, 0x8a6f5c, 1.15));
    const sun = new THREE.DirectionalLight(0xfff0da, 1.9);
    sun.position.set(4, 13, 10);
    sun.target.position.set(0, 4.5, 0);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 35 });
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.02;
    scene.add(sun, sun.target);

    // Street and distant skyline
    const outside = group(scene, 'outside');
    box(outside, 'ground', [60, 0.2, 30], mat(0x8fae7a), [0, -0.31, -5]);
    const skyline: [number, number, number][] = [
      [-10, 5.5, 2.4], [-7, 8, 2], [-6, 3.5, 1.8], [6.2, 6.5, 2.2], [8.6, 10, 2], [11, 4.5, 2.6],
    ];
    skyline.forEach(([x, h, w], i) =>
      box(outside, `tower-${i}`, [w, h, 1], mat(i % 2 ? 0x9dbccd : 0xaac6d4), [x, h / 2 - 0.2, -9], false));

    buildShell(scene);
    const signs = buildSigns(scene);
    furnish(scene);

    const dock = group(scene, 'charging-dock', [DOCK_X, TOP, LANDING_Z]);
    const dockMat = mat(0x58f0b0, { emissive: 0x20d890, emissiveIntensity: 0.4 });
    mesh(dock, 'dock-ring', new THREE.TorusGeometry(0.4, 0.022, 8, 48), dockMat, [0, 0.012, 0], false)
      .rotation.x = Math.PI / 2;

    const shaft = buildShaft(scene);
    const { car, doors } = buildCar(scene);
    const bot = buildRobot(scene);

    tag(bot.robot, {
      subject: true,
      allow: [{ rule: 'occluded', from: 0, to: 7.8 }], // seen through the glass
    });
    tag(car, { subject: { from: 0, to: 7.5 }, allow: ['floating'] }); // hangs on its cable

    camera.fov = 36;
    camera.updateProjectionMatrix();

    onFrame((t: number) => {
      const y = carHeight(t);
      car.position.y = y;

      // Doors: closing at the start, opening on arrival
      const open = 1 - ramp(t, 0.2, 1.0) + ramp(t, 6.6, 7.5);
      doors.forEach((door) => door.scale.set(lerp(1, 0.13, open), 1, 1));

      // Cable, counterweight and pulley
      const carTop = y + 2.04;
      shaft.cable.scale.y = Math.max(shaft.pulleyY - carTop, 0.01);
      shaft.cable.position.y = (shaft.pulleyY + carTop) / 2;
      const weightY = TOP + 0.6 - y;
      shaft.weight.position.y = weightY;
      shaft.weightCable.scale.y = shaft.pulleyY - (weightY + 0.4);
      shaft.weightCable.position.y = (shaft.pulleyY + weightY + 0.4) / 2;
      shaft.wheel.rotation.z = -y / 0.17;

      signs.forEach((lit, level) => {
        const near = 1 - THREE.MathUtils.clamp(Math.abs(y - level * FLOOR_H) / 1.2, 0, 1);
        lit.emissiveIntensity = 0.1 + 1.8 * near;
      });

      // Robot: ride, roll out, turn, drive to the dock
      const out = ramp(t, 7.6, 9.0);
      const turn = ramp(t, 8.8, 9.5);
      const drive = ramp(t, 9.4, 10.7);
      const x = lerp(SHAFT_X, DOCK_X, drive);
      const z = lerp(CAR_Z, LANDING_Z, out);
      const floorY = y + CAR_LIP * (1 - ramp(z, -0.2, 0));
      bot.robot.position.set(x, floorY, z);
      bot.robot.rotation.y = (Math.PI / 2) * turn * (1 - ramp(t, 10.6, 11.2));

      const travelled = out * (LANDING_Z - CAR_Z) + drive * (DOCK_X - SHAFT_X);
      bot.wheels.forEach((wheel) => { wheel.rotation.x = travelled / WHEEL_R; });

      // Look around on the way up, then greet the viewer
      bot.head.rotation.y =
        0.5 * Math.sin((t - 1.6) * 1.5) * ramp(t, 1.6, 2.4) * (1 - ramp(t, 5.6, 6.6));
      bot.head.rotation.x = -0.22 * ramp(t, 2, 3) * (1 - ramp(t, 5.8, 6.6));
      const wave = ramp(t, 10.6, 11.0);
      bot.arms[1].rotation.z = wave * (2.4 + 0.3 * Math.sin((t - 10.6) * 14));

      const blink = Math.abs(t - 3.3) < 0.07 || Math.abs(t - 7.55) < 0.07 || Math.abs(t - 11.15) < 0.07;
      bot.eyes.forEach((eye) => eye.scale.set(1, blink ? 0.15 : 1, 1));
      bot.tip.emissiveIntensity = 0.5 + 1.2 * (0.5 + 0.5 * Math.sin(t * 6));
      dockMat.emissiveIntensity = 0.4 + 1.6 * ramp(t, 10.3, 10.9);

      // Camera rises with the car, then follows the robot out
      const follow = ramp(t, 7.4, 10.8);
      camera.position.set(lerp(-1.2, 0.9, follow), y + 2.0 - 0.15 * follow, lerp(8.8, 7.5, follow));
      camera.lookAt(lerp(-0.5, 0.25, follow), y + 0.95 - 0.1 * follow, -0.6);
    });
  },
};
