import * as THREE from 'three';

const DURATION = 10;

// Layout (metres)
const SHOULDER_Y = 1.15;
const UPPER = 1.55;
const FORE = 1.4;
const TOOL_DROP = 0.45; // wrist joint to gripping face
const CRATE = { w: 0.6, h: 0.5, d: 0.6 };
const BELT_X = -1.9;
const BELT_TOP = 0.8;
const PALLET_TOP = 0.16;
const SLOT = { x: 2.38, z: 0.33 };
const GRAB_TIME = 3.05;
const RELEASE_TIME = 7.8;

const PLACE_YAW = Math.atan2(-SLOT.z, SLOT.x);
const PLACE_R = Math.hypot(SLOT.x, SLOT.z);
const PICK_Y = BELT_TOP + CRATE.h;
const PLACE_Y = PALLET_TOP + CRATE.h;

type Key = { t: number; yaw: number; r: number; y: number };

// Tool path in cylindrical coordinates around the robot base.
const PATH: Key[] = [
  { t: 0, yaw: 2.25, r: 1.35, y: 2.2 },
  { t: 2.1, yaw: Math.PI, r: -BELT_X, y: 1.75 },
  { t: 2.9, yaw: Math.PI, r: -BELT_X, y: PICK_Y },
  { t: 3.35, yaw: Math.PI, r: -BELT_X, y: PICK_Y },
  { t: 4.35, yaw: Math.PI, r: -BELT_X, y: 2.15 },
  { t: 6.5, yaw: PLACE_YAW, r: PLACE_R, y: 2.0 },
  { t: 7.6, yaw: PLACE_YAW, r: PLACE_R, y: PLACE_Y },
  { t: 8.05, yaw: PLACE_YAW, r: PLACE_R, y: PLACE_Y },
  { t: 8.9, yaw: PLACE_YAW, r: PLACE_R, y: 1.75 },
  { t: DURATION, yaw: 0.8, r: 1.35, y: 2.2 },
];

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (v: number) => {
  const x = clamp01(v);
  return x * x * x * (x * (x * 6 - 15) + 10);
};
const ramp = (time: number, from: number, to: number) => smooth((time - from) / (to - from));

function sample(time: number): Key {
  const next = PATH.findIndex((k) => k.t >= time);
  if (next === 0) return PATH[0];
  if (next < 0) return PATH[PATH.length - 1];
  const a = PATH[next - 1];
  const b = PATH[next];
  const s = ramp(time, a.t, b.t);
  const mix = (p: number, q: number) => p + (q - p) * s;
  return { t: time, yaw: mix(a.yaw, b.yaw), r: mix(a.r, b.r), y: mix(a.y, b.y) };
}

const mat = (color: number, roughness = 0.6, metalness = 0.1) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness });

const glow = (color: number, intensity = 1) =>
  new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: intensity });

function add(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  x: number,
  y: number,
  z: number,
  name: string,
) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const cyl = (r: number, h: number, seg = 32) => new THREE.CylinderGeometry(r, r, h, seg);

function makeCrate(name: string, wood: number) {
  const { w, h, d } = CRATE;
  const crate = new THREE.Group();
  crate.name = name;
  const plank = mat(wood, 0.85, 0);
  const frame = mat(0x6e4420, 0.8, 0);
  add(crate, box(w - 0.04, h - 0.04, d - 0.04), plank, 0, 0, 0, `${name} core`);
  const t = 0.06;
  for (const sy of [-1, 1]) {
    for (const s of [-1, 1]) {
      add(crate, box(w, t, t), frame, 0, sy * (h / 2 - t / 2), s * (d / 2 - t / 2), `${name} rail x`);
      add(crate, box(t, t, d - 2 * t), frame, s * (w / 2 - t / 2), sy * (h / 2 - t / 2), 0, `${name} rail z`);
    }
  }
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      add(crate, box(t, h - 2 * t, t), frame, sx * (w / 2 - t / 2), 0, sz * (d / 2 - t / 2), `${name} post`);
    }
  }
  for (const s of [-1, 1]) {
    const brace = add(crate, box(0.66, 0.05, 0.015), frame, 0, 0, s * (d / 2 - 0.012), `${name} brace`);
    brace.rotation.z = s * Math.atan2(h - 0.12, w - 0.12);
  }
  return crate;
}

export default {
  id: 'robot-palletiser',
  title: 'Robot arm palletising in a small factory',
  prompt:
    'A robot arm in a small factory picks a crate up from a conveyor belt and puts it on a pallet. The camera circles around it.',
  duration: DURATION,
  fps: 30,
  aspect: 16 / 9,
  build({ scene, camera, body, tag, onFrame }: any) {
    scene.background = new THREE.Color(0x1b222c);
    scene.fog = new THREE.Fog(0x1b222c, 14, 30);

    const orange = mat(0xf2761b, 0.38, 0.35);
    const dark = mat(0x23272e, 0.5, 0.6);
    const steel = mat(0x9aa4ae, 0.32, 0.8);
    const yellow = mat(0xf4c21b, 0.6, 0.1);

    // ---------- Room ----------
    const floor = add(scene, box(22, 0.2, 22), mat(0x59616a, 0.82, 0.1), 0, -0.1, 0, 'floor');
    floor.castShadow = false;
    body(floor, { type: 'fixed' });

    // Single-sided walls facing inwards, so they never block the view from outside.
    for (let i = 0; i < 4; i++) {
      const side = new THREE.Group();
      side.name = `wall ${i}`;
      side.rotation.y = (i * Math.PI) / 2;
      scene.add(side);
      const wall = add(side, new THREE.PlaneGeometry(22, 7), mat(0x6d7785, 0.95, 0), 0, 3.5, -11, `wall panel ${i}`);
      wall.castShadow = false;
      for (let j = -2; j <= 2; j++) {
        add(side, box(2.4, 1.5, 0.08), dark, j * 4, 4.2, -10.95, `window frame ${i} ${j}`);
        add(side, box(2.2, 1.3, 0.04), glow(0xa9d4ff, 0.75), j * 4, 4.2, -10.89, `window ${i} ${j}`);
        add(side, box(0.06, 1.3, 0.04), dark, j * 4, 4.2, -10.86, `mullion ${i} ${j}`);
      }
      for (let j = -1; j <= 1; j++) {
        add(side, box(0.3, 7, 0.3), mat(0x3d4652, 0.6, 0.5), j * 6 + 2, 3.5, -10.8, `column ${i} ${j}`);
      }
      add(side, box(22, 0.18, 0.1), yellow, 0, 1.1, -10.93, `wall stripe ${i}`);
    }

    // Floor markings around the work cell
    const line = (w: number, d: number, x: number, z: number, name: string) => {
      const m = add(scene, box(w, 0.006, d), yellow, x, 0.004, z, name);
      m.castShadow = false;
    };
    line(7, 0.09, 0, 2.3, 'cell line front');
    line(7, 0.09, 0, -4.4, 'cell line back');
    line(0.09, 6.7, -3.5, -1.05, 'cell line left');
    line(0.09, 6.7, 3.5, -1.05, 'cell line right');

    // Props well outside the camera path
    const barrelSpots = [[-8.6, -7.8], [-7.8, -8.5], [-8.7, -6.8], [8.4, 8.1]];
    barrelSpots.forEach(([x, z], i) => {
      const barrel = add(scene, cyl(0.36, 1), mat(i % 2 ? 0x2f6f9f : 0xa33b2f, 0.5, 0.4), x, 0.5, z, `barrel ${i}`);
      add(barrel, cyl(0.375, 0.05), steel, 0, 0.22, 0, `barrel ring top ${i}`);
      add(barrel, cyl(0.375, 0.05), steel, 0, -0.22, 0, `barrel ring bottom ${i}`);
    });
    for (let level = 0; level < 3; level++) {
      add(scene, box(3.2, 0.08, 0.8), steel, 7.4, 0.5 + level * 0.95, -9.6, `shelf ${level}`);
      for (let k = 0; k < 3; k++) {
        add(scene, box(0.7, 0.55, 0.6), mat(0xb08a58, 0.9, 0), 6.4 + k, 0.815 + level * 0.95, -9.6, `stock ${level} ${k}`);
      }
    }
    for (const x of [5.82, 8.98]) {
      add(scene, box(0.08, 2.9, 0.8), dark, x, 1.45, -9.6, `shelf upright ${x}`);
    }

    // ---------- Conveyor ----------
    const conveyor = new THREE.Group();
    conveyor.name = 'conveyor';
    scene.add(conveyor);
    const bed = add(conveyor, box(0.72, 0.12, 5), mat(0x15171a, 0.9, 0), BELT_X, BELT_TOP - 0.07, -1.9, 'belt bed');
    body(bed, { type: 'fixed' });
    for (const s of [-1, 1]) {
      add(conveyor, box(0.08, 0.16, 5.05), steel, BELT_X + s * 0.42, BELT_TOP - 0.07, -1.9, `side rail ${s}`);
      for (const z of [-4.2, -2.6, -1.1, 0.4]) {
        add(conveyor, box(0.09, BELT_TOP - 0.15, 0.09), dark, BELT_X + s * 0.38, (BELT_TOP - 0.15) / 2, z, `belt leg ${s} ${z}`);
      }
    }
    add(conveyor, box(0.84, 0.12, 0.06), yellow, BELT_X, BELT_TOP + 0.05, 0.57, 'end stop');
    const rollers: THREE.Object3D[] = [];
    for (const z of [-4.4, 0.6]) {
      const roller = new THREE.Group();
      roller.name = `roller ${z}`;
      roller.position.set(BELT_X, BELT_TOP - 0.09, z);
      conveyor.add(roller);
      const drum = add(roller, cyl(0.09, 0.82), steel, 0, 0, 0, `drum ${z}`);
      drum.rotation.z = Math.PI / 2;
      add(roller, box(0.86, 0.04, 0.04), dark, 0, 0, 0, `drum key ${z}`);
      rollers.push(roller);
    }
    const slats: THREE.Mesh[] = [];
    for (let i = 0; i < 20; i++) {
      const slat = add(conveyor, box(0.7, 0.008, 0.06), mat(0x3a3f46, 0.8, 0.1), BELT_X, BELT_TOP - 0.006, 0, `slat ${i}`);
      slats.push(slat);
    }

    // ---------- Pallet ----------
    const pallet = new THREE.Group();
    pallet.name = 'pallet';
    scene.add(pallet);
    const pine = mat(0xc69a62, 0.9, 0);
    for (let i = 0; i < 5; i++) {
      add(pallet, box(1.42, 0.035, 0.22), pine, 2.05, PALLET_TOP - 0.0175, -0.6 + i * 0.3, `deck board ${i}`);
    }
    for (const x of [1.4, 2.05, 2.7]) {
      for (const z of [-0.6, 0, 0.6]) {
        add(pallet, box(0.12, 0.09, 0.22), pine, x, 0.08, z, `pallet block ${x} ${z}`);
      }
      add(pallet, box(0.12, 0.035, 1.42), pine, x, 0.0175, 0, `bottom board ${x}`);
    }

    const stacked = [
      [1.72, PLACE_Y, -0.33],
      [2.38, PLACE_Y, -0.33],
      [2.38, PLACE_Y + CRATE.h, -0.33],
    ];
    stacked.forEach(([x, y, z], i) => {
      const c = makeCrate(`stacked crate ${i}`, [0xb57a3c, 0xc08a4a, 0xa96f35][i]);
      c.position.set(x, y, z);
      scene.add(c);
    });

    // ---------- Robot ----------
    const robot = new THREE.Group();
    robot.name = 'robot arm';
    scene.add(robot);
    add(robot, cyl(0.62, 0.12, 48), dark, 0, 0.06, 0, 'base plate');
    add(robot, cyl(0.42, 0.55, 48), orange, 0, 0.395, 0, 'pedestal');
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      add(robot, cyl(0.035, 0.05, 12), steel, Math.cos(a) * 0.53, 0.14, Math.sin(a) * 0.53, `bolt ${i}`);
    }

    const turret = new THREE.Group();
    turret.name = 'turret';
    robot.add(turret);
    add(turret, cyl(0.44, 0.16, 48), dark, 0, 0.75, 0, 'turntable');
    for (const s of [-1, 1]) {
      add(turret, box(0.34, 0.5, 0.09), orange, 0, 1.04, s * 0.22, `yoke ${s}`);
    }
    add(turret, box(0.4, 0.34, 0.34), dark, -0.34, 0.99, 0, 'counterweight');

    const joint = (parent: THREE.Object3D, radius: number, width: number, name: string) => {
      const hub = add(parent, cyl(radius, width), dark, 0, 0, 0, `${name} hub`);
      hub.rotation.x = Math.PI / 2;
      add(hub, cyl(radius * 0.55, width + 0.04), steel, 0, 0, 0, `${name} cap`);
    };

    const shoulder = new THREE.Group();
    shoulder.name = 'shoulder';
    shoulder.position.y = SHOULDER_Y;
    turret.add(shoulder);
    joint(shoulder, 0.2, 0.58, 'shoulder');
    add(shoulder, box(UPPER, 0.24, 0.24), orange, UPPER / 2, 0, 0, 'upper arm');
    add(shoulder, box(UPPER * 0.6, 0.06, 0.26), dark, UPPER / 2, 0, 0, 'upper arm inlay');

    const elbow = new THREE.Group();
    elbow.name = 'elbow';
    elbow.position.x = UPPER;
    shoulder.add(elbow);
    joint(elbow, 0.17, 0.38, 'elbow');
    add(elbow, box(FORE, 0.17, 0.18), orange, FORE / 2, 0, 0, 'forearm');
    add(elbow, box(0.36, 0.24, 0.24), dark, 0.12, 0, 0, 'forearm motor');

    const wrist = new THREE.Group();
    wrist.name = 'wrist';
    wrist.position.x = FORE;
    elbow.add(wrist);
    joint(wrist, 0.11, 0.28, 'wrist');

    const gripper = new THREE.Group();
    gripper.name = 'gripper';
    wrist.add(gripper);
    add(gripper, cyl(0.065, 0.34), steel, 0, -0.21, 0, 'wrist shaft');
    add(gripper, box(0.78, 0.07, 0.24), dark, 0, -TOOL_DROP + 0.04, 0, 'gripper bar');
    const jaws = [-1, 1].map((s) => {
      const jaw = new THREE.Group();
      jaw.name = `jaw ${s}`;
      gripper.add(jaw);
      add(jaw, box(0.05, 0.28, 0.2), steel, 0, -TOOL_DROP - 0.1, 0, `jaw plate ${s}`);
      add(jaw, box(0.052, 0.05, 0.21), yellow, 0, -TOOL_DROP - 0.19, 0, `jaw stripe ${s}`);
      return { jaw, s };
    });

    // ---------- Crates on the belt ----------
    const crate = makeCrate('crate', 0xd8913f);
    scene.add(crate);
    const nextCrate = makeCrate('next crate', 0xb57a3c);
    scene.add(nextCrate);

    // ---------- Control cabinet and beacon ----------
    add(scene, box(0.55, 1.1, 0.4), mat(0x3f5a73, 0.5, 0.4), -0.2, 0.55, -3.6, 'control cabinet');
    add(scene, box(0.34, 0.24, 0.02), glow(0x39d0c4, 0.8), -0.2, 0.82, -3.39, 'cabinet screen');
    add(scene, cyl(0.025, 0.4, 12), steel, -0.2, 1.3, -3.6, 'beacon pole');
    const beaconMat = glow(0x30e070, 1.4);
    add(scene, cyl(0.08, 0.14, 20), beaconMat, -0.2, 1.57, -3.6, 'beacon');

    // ---------- Lights ----------
    scene.add(new THREE.HemisphereLight(0xcfe2ff, 0x4a4038, 1.1));
    const sun = new THREE.DirectionalLight(0xfff0da, 2.4);
    sun.position.set(4, 9, 5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 24 });
    sun.shadow.bias = -0.0003;
    sun.shadow.normalBias = 0.02;
    scene.add(sun);
    const fill = new THREE.DirectionalLight(0x8fb8ff, 0.8);
    fill.position.set(-6, 4, -5);
    scene.add(fill);
    for (const x of [-3, 3]) {
      const lamp = new THREE.PointLight(0xffc98a, 12, 12, 2);
      lamp.position.set(x, 4.6, -1);
      scene.add(lamp);
    }

    tag(robot, { subject: true, allow: ['floating'] });
    tag(crate, { subject: true, allow: ['floating'] });
    tag(nextCrate, { allow: ['floating'] });

    camera.fov = 40;
    camera.updateProjectionMatrix();

    onFrame((time: number) => {
      // Arm: inverse kinematics for a tool that always points down.
      const pose = sample(time);
      const h = pose.y + TOOL_DROP - SHOULDER_Y;
      const d = Math.min(Math.hypot(pose.r, h), UPPER + FORE - 0.001);
      const acos = (v: number) => Math.acos(Math.min(1, Math.max(-1, v)));
      const a1 = Math.atan2(h, pose.r) + acos((UPPER * UPPER + d * d - FORE * FORE) / (2 * UPPER * d));
      const a2 = -(Math.PI - acos((UPPER * UPPER + FORE * FORE - d * d) / (2 * UPPER * FORE)));
      turret.rotation.y = pose.yaw;
      shoulder.rotation.z = a1;
      elbow.rotation.z = a2;
      wrist.rotation.z = -(a1 + a2);
      // Keep the gripper square to the belt and pallet.
      gripper.rotation.y = -pose.yaw;

      const closed = ramp(time, 2.9, GRAB_TIME) - ramp(time, RELEASE_TIME, 8.05);
      const half = CRATE.w / 2 + 0.025 + (1 - closed) * 0.09;
      for (const { jaw, s } of jaws) jaw.position.x = s * half;

      // Crate: rides the belt, then the gripper, then rests on the pallet.
      const arrive = 1 - Math.pow(1 - clamp01(time / 2.3), 2);
      if (time < GRAB_TIME) {
        crate.position.set(BELT_X, BELT_TOP + CRATE.h / 2, -2.3 * (1 - arrive));
      } else if (time < RELEASE_TIME) {
        crate.position.set(
          Math.cos(pose.yaw) * pose.r,
          pose.y - CRATE.h / 2,
          -Math.sin(pose.yaw) * pose.r,
        );
      } else {
        crate.position.set(SLOT.x, PLACE_Y - CRATE.h / 2, SLOT.z);
      }

      // The next crate queues behind, then advances to the pick point.
      const advance = ramp(time, 4.6, 8.8);
      const nextZ = -2.3 * (1 - arrive) - 1.5 * (1 - advance);
      nextCrate.position.set(BELT_X, BELT_TOP + CRATE.h / 2, nextZ);

      // Belt travel follows the crates.
      const travel = 2.3 * arrive + 1.5 * advance;
      slats.forEach((slat, i) => {
        slat.position.z = -4.35 + ((i * 0.245 + travel) % 4.9);
      });
      for (const roller of rollers) roller.rotation.x = travel / 0.09;

      const busy = time >= GRAB_TIME && time < RELEASE_TIME;
      beaconMat.color.setHex(busy ? 0xffa51f : 0x30e070);
      beaconMat.emissive.setHex(busy ? 0xffa51f : 0x30e070);

      // One full, steady orbit.
      const angle = 0.55 + (time / DURATION) * Math.PI * 2;
      camera.position.set(Math.sin(angle) * 7.2, 4.0, -0.3 + Math.cos(angle) * 7.2);
      camera.lookAt(0, 0.95, -0.3);
    });
  },
};
