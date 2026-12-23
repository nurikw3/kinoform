import * as THREE from 'three';

const RELEASE = 7.2;
const HOVER_Y = 3.9;
const HANG = 0.46; // box centre below drone centre
const BOX = { w: 0.5, h: 0.38, d: 0.45 };
const MAT_TOP = 0.34;
const REST_Y = MAT_TOP + BOX.h / 2;
const FALL_V = 1.3;
const FALL_TAU = 0.18;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (a: number, b: number, t: number) => {
  const u = clamp01((t - a) / (b - a));
  return u * u * u * (u * (u * 6 - 15) + 10);
};

const flightPath = new THREE.CatmullRomCurve3(
  [
    new THREE.Vector3(-24, 6.6, 6.2),
    new THREE.Vector3(-16, 5.4, 5.2),
    new THREE.Vector3(-9, 6.0, 6.0),
    new THREE.Vector3(-3.5, 5.0, 3.8),
    new THREE.Vector3(0, HOVER_Y, 0.15),
  ],
  false,
  'centripetal',
);

function dronePosition(t: number): THREE.Vector3 {
  // Cruise at the start, long gentle braking over the porch.
  const u = clamp01(t / 6.2);
  const p = flightPath.getPointAt(1 - Math.pow(1 - u, 1.8));
  p.y += Math.sin(t * 3.1) * 0.035 * (1 - smooth(6.6, RELEASE, t));
  p.y += 1.5 * smooth(RELEASE, 8.1, t);
  const leave = smooth(8.4, 12.5, t);
  p.x += 14 * leave;
  p.y += 4 * leave;
  p.z += 3 * leave;
  return p;
}

const boxCarried = (t: number) => dronePosition(t).add(new THREE.Vector3(0, -HANG, 0));

function fallHeight(sinceRelease: number): number {
  const s = Math.max(0, sinceRelease);
  return boxCarried(RELEASE).y - FALL_V * (s - FALL_TAU * (1 - Math.exp(-s / FALL_TAU)));
}

const LAND = (() => {
  let t = RELEASE;
  while (fallHeight(t - RELEASE) > REST_Y && t < 12) t += 1 / 240;
  return t;
})();

function mat(color: number, extra: THREE.MeshStandardMaterialParameters = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.82, ...extra });
}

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

const block = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const rod = (r1: number, r2: number, h: number, s = 12) => new THREE.CylinderGeometry(r1, r2, h, s);

const glass = mat(0xffd99a, { emissive: 0xffb45a, emissiveIntensity: 0.55, roughness: 0.25 });
const trim = mat(0xf6efe2);
const wood = mat(0x8a5a3b);
const brick = mat(0x9c4f3f);
const metal = mat(0x34383f, { metalness: 0.6, roughness: 0.4 });

function addWindow(parent: THREE.Object3D, x: number, y: number, z: number) {
  add(parent, block(0.95, 1.05, 0.08), trim, x, y, z, 'window-frame');
  add(parent, block(0.78, 0.88, 0.04), glass, x, y, z + 0.05, 'window-glass');
  add(parent, block(0.05, 0.9, 0.03), trim, x, y, z + 0.08, 'window-bar-v');
  add(parent, block(0.8, 0.05, 0.03), trim, x, y, z + 0.08, 'window-bar-h');
  add(parent, block(1.1, 0.09, 0.22), trim, x, y - 0.57, z + 0.07, 'window-sill');
}

/** House whose front faces local +Z. */
function makeHouse(w: number, h: number, d: number, wall: number, roof: number, door: boolean) {
  const house = new THREE.Group();
  house.name = 'house';
  add(house, block(w, h, d), mat(wall), 0, h / 2, 0, 'walls');
  add(house, block(w + 0.12, 0.35, d + 0.12), mat(0x7d746c), 0, 0.17, 0, 'plinth');

  const rise = w * 0.32;
  const gable = new THREE.Shape();
  gable.moveTo(-w / 2, 0);
  gable.lineTo(w / 2, 0);
  gable.lineTo(0, rise);
  gable.closePath();
  const gableGeo = new THREE.ExtrudeGeometry(gable, { depth: d, bevelEnabled: false });
  gableGeo.translate(0, 0, -d / 2);
  add(house, gableGeo, mat(wall), 0, h, 0, 'gable');

  const slope = Math.atan2(rise, w / 2);
  const length = Math.hypot(w / 2, rise) + 0.35;
  for (const side of [-1, 1]) {
    const slab = add(
      house,
      block(length, 0.14, d + 0.55),
      mat(roof),
      side * (w / 4 + 0.13 * Math.cos(slope)),
      h + rise / 2 - 0.13 * Math.sin(slope) + 0.08,
      0,
      'roof-slope',
    );
    slab.rotation.z = -side * slope;
  }
  add(house, block(0.45, 1.3, 0.45), brick, w * 0.24, h + rise * 0.75, -d * 0.2, 'chimney');

  const front = d / 2 + 0.03;
  const floors = h > 3.6 ? [1.45, 3.15] : [1.55];
  for (const y of floors) {
    for (const x of [-w * 0.3, w * 0.3]) addWindow(house, x, y, front);
  }
  if (door) {
    add(house, block(1.0, 2.0, 0.1), wood, 0, 1.0, front, 'door');
    add(house, new THREE.SphereGeometry(0.05, 10, 8), metal, 0.33, 1.0, front + 0.09, 'door-knob');
  }
  return house;
}

function makeTree(scale: number) {
  const tree = new THREE.Group();
  tree.name = 'tree';
  add(tree, rod(0.1, 0.16, 1.2), wood, 0, 0.6, 0, 'trunk');
  const leaves = mat(0x5f8a4a, { flatShading: true });
  add(tree, new THREE.IcosahedronGeometry(0.75, 1), leaves, 0, 1.6, 0, 'crown');
  add(tree, new THREE.IcosahedronGeometry(0.52, 1), leaves, 0.35, 2.15, 0.1, 'crown-top');
  add(tree, new THREE.IcosahedronGeometry(0.45, 1), leaves, -0.42, 1.95, -0.1, 'crown-side');
  tree.scale.setScalar(scale);
  return tree;
}

function makeDrone() {
  const drone = new THREE.Group();
  drone.name = 'drone';
  const shell = mat(0xf4f5f7, { roughness: 0.3, metalness: 0.2 });
  const accent = mat(0xff6a2b, { roughness: 0.4 });

  add(drone, new THREE.SphereGeometry(0.28, 28, 18), shell, 0, 0, 0, 'drone-body').scale.set(1, 0.48, 1.25);
  add(drone, new THREE.SphereGeometry(0.17, 20, 14), accent, 0, 0.09, -0.02, 'drone-canopy').scale.set(1, 0.55, 1.4);
  add(drone, new THREE.SphereGeometry(0.085, 16, 12), metal, 0, -0.06, 0.34, 'drone-gimbal');
  add(drone, new THREE.SphereGeometry(0.038, 12, 8), mat(0x1a2a44, { metalness: 0.8, roughness: 0.1 }), 0, -0.06, 0.415, 'drone-lens');

  const rotors: THREE.Group[] = [];
  const blur = new THREE.MeshBasicMaterial({ color: 0x2b3038, transparent: true, opacity: 0.17, depthWrite: false, side: THREE.DoubleSide });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const x = sx * 0.52;
      const z = sz * 0.48;
      const arm = add(drone, block(0.07, 0.055, Math.hypot(x, z)), metal, x / 2, 0.01, z / 2, 'drone-arm');
      arm.rotation.y = Math.atan2(x, z);
      add(drone, rod(0.07, 0.08, 0.13, 16), shell, x, 0.04, z, 'drone-motor');
      add(
        drone,
        new THREE.SphereGeometry(0.035, 10, 8),
        mat(sz > 0 ? 0x37ff8b : 0xff3b30, { emissive: sz > 0 ? 0x37ff8b : 0xff3b30, emissiveIntensity: 2 }),
        x,
        -0.045,
        z,
        'drone-led',
      );
      const rotor = new THREE.Group();
      rotor.name = 'rotor';
      rotor.position.set(x, 0.13, z);
      add(rotor, block(0.6, 0.012, 0.05), metal, 0, 0, 0, 'blade');
      add(rotor, rod(0.025, 0.025, 0.05), accent, 0, 0, 0, 'hub');
      drone.add(rotor);
      rotors.push(rotor);
      const disc = add(drone, new THREE.CircleGeometry(0.31, 32), blur, x, 0.132, z, 'rotor-blur');
      disc.rotation.x = -Math.PI / 2;
      disc.castShadow = false;
    }
    add(drone, rod(0.022, 0.022, 0.4), metal, sx * 0.37, -0.24, 0, 'landing-strut').rotation.z = sx * 0.3;
    add(drone, block(0.04, 0.04, 0.55), metal, sx * 0.43, -0.43, 0, 'landing-skid');
  }

  const claws = [-1, 1].map((side) => {
    const claw = new THREE.Group();
    claw.name = 'claw';
    claw.position.set(side * 0.27, -0.08, 0);
    add(claw, block(0.035, 0.34, 0.12), metal, 0, -0.17, 0, 'claw-finger');
    add(claw, block(0.09, 0.03, 0.12), metal, -side * 0.035, -0.34, 0, 'claw-tip');
    drone.add(claw);
    return { claw, side };
  });
  return { drone, rotors, claws };
}

function makeParcel() {
  const parcel = new THREE.Group();
  parcel.name = 'parcel';
  add(parcel, block(BOX.w, BOX.h, BOX.d), mat(0xc4935a), 0, 0, 0, 'parcel-box');
  const tape = mat(0xe4432f, { roughness: 0.5 });
  add(parcel, block(0.09, BOX.h + 0.008, BOX.d + 0.008), tape, 0, 0, 0, 'tape-lengthwise');
  add(parcel, block(BOX.w + 0.01, 0.06, BOX.d + 0.01), tape, 0, 0, 0, 'tape-around');
  add(parcel, block(0.16, 0.11, 0.008), trim, 0.14, 0.09, BOX.d / 2 + 0.008, 'label');
  return parcel;
}

function makeChute() {
  const chute = new THREE.Group();
  chute.name = 'parachute';
  const radius = 0.62;
  const top = 0.72;
  for (let i = 0; i < 8; i++) {
    const gore = new THREE.SphereGeometry(radius, 6, 10, (i * Math.PI) / 4, Math.PI / 4, 0, Math.PI * 0.42);
    const cloth = mat(i % 2 ? 0xfff4e0 : 0xff7a3c, { side: THREE.DoubleSide });
    add(chute, gore, cloth, 0, top - radius * 0.25, 0, 'chute-gore');
  }
  const rimR = radius * Math.sin(Math.PI * 0.42);
  const rimY = top - radius * 0.25 + radius * Math.cos(Math.PI * 0.42);
  const cord = mat(0x4a4a4a);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const rim = new THREE.Vector3(Math.cos(a) * rimR, rimY, Math.sin(a) * rimR);
    const knot = new THREE.Vector3(0, BOX.h / 2, 0);
    const dir = rim.clone().sub(knot);
    const mid = knot.clone().addScaledVector(dir, 0.5);
    const line = add(chute, rod(0.005, 0.005, dir.length(), 5), cord, mid.x, mid.y, mid.z, 'chute-line');
    line.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  }
  return chute;
}

export default {
  id: 'drone-delivery',
  title: 'Доставка дроном',
  prompt:
    'Дрон с посылкой летит между домами маленького города, зависает над крыльцом и сбрасывает коробку, она мягко падает на коврик. Камера следит за дроном, потом за коробкой.',
  duration: 12,
  fps: 30,
  aspect: 16 / 9,
  build({ scene, camera, tag, onFrame }: any) {
    scene.background = new THREE.Color(0xf3c9a5);
    scene.fog = new THREE.Fog(0xf3c9a5, 28, 80);

    scene.add(new THREE.HemisphereLight(0xcfe0ff, 0x6b5a48, 1.25));
    const sun = new THREE.DirectionalLight(0xffd3a0, 2.6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(4096, 4096);
    Object.assign(sun.shadow.camera, { left: -18, right: 18, top: 18, bottom: -18, near: 1, far: 70 });
    sun.shadow.bias = -0.0003;
    sun.shadow.normalBias = 0.03;
    scene.add(sun, sun.target);

    // Ground, street and pavements (street runs along X).
    const flat = (w: number, d: number, color: number, y: number, z: number, name: string) => {
      const m = add(scene, block(w, 0.1, d), mat(color), 0, y, z, name);
      m.castShadow = false;
      return m;
    };
    flat(160, 120, 0x8fa85f, -0.06, 0, 'lawn');
    flat(160, 5, 0x55555c, -0.035, 6.2, 'road');
    flat(160, 1.3, 0xc9bfae, -0.02, 3.0, 'pavement-far');
    flat(160, 1.3, 0xc9bfae, -0.02, 9.4, 'pavement-near');
    for (let x = -45; x <= 45; x += 3) add(scene, block(1.4, 0.01, 0.14), trim, x, 0.021, 6.2, 'road-dash');
    add(scene, block(1.1, 0.04, 2.1), mat(0xbdb29f), 0, 0.02, 2.0, 'porch-path');

    const walls = [0xe9b9a0, 0x9fbcc4, 0xf0d38a, 0xb9c9a0, 0xd9a7b0, 0xe8ded0];
    const roofs = [0x8c3f36, 0x47576b, 0x6b4a3a, 0x3f6158];
    const place = (x: number, z: number, i: number, turn: number) => {
      const house = makeHouse(4 + (i % 3) * 0.4, i % 2 ? 4.1 : 2.9, 4, walls[i % 6], roofs[i % 4], true);
      house.position.set(x, 0, z);
      house.rotation.y = turn;
      scene.add(house);
    };
    [-30, -23.5, -17, -11, -5.8, 6, 12, 18.5, 25].forEach((x, i) => place(x, -2.4 - (i % 2) * 0.5, i + 1, 0));
    [-32, -25, -18.5, -12, -5.5, 1.5, 8.5, 15, 22].forEach((x, i) => place(x, 14.2 + (i % 2) * 0.5, i + 3, Math.PI));
    for (let i = 0; i < 14; i++) place(-38 + i * 6, -12 - (i % 3), i + 2, 0);

    for (const [x, z, s] of [
      [-26.8, 1, 1], [-14, 0.6, 1.15], [-8.4, 1.2, 0.85], [-3.2, -0.6, 0.9], [3.2, -0.8, 1.05],
      [9, 0.8, 1], [15.3, 1, 1.2], [-21.5, 11.4, 1], [-2, 11.6, 0.9], [11.8, 11.4, 1.1],
    ]) {
      const tree = makeTree(s);
      tree.position.set(x, 0, z);
      scene.add(tree);
    }
    for (const x of [-20, -11.5, -5, 7.5, 17]) {
      add(scene, rod(0.05, 0.08, 3, 10), metal, x, 1.5, 2.6, 'lamp-post');
      add(scene, new THREE.SphereGeometry(0.17, 16, 12), glass, x, 3.1, 2.6, 'lamp-globe');
    }
    for (let x = -9; x <= 9; x += 0.35) {
      if (Math.abs(x) < 2.1) continue;
      add(scene, block(0.1, 0.65, 0.06), trim, x, 0.33, 2.2, 'fence-picket');
    }

    // The delivery house with its porch. Front wall sits at z = -1.5.
    const home = makeHouse(4.8, 4.2, 4, 0xf2e3c6, 0x9a3f33, false);
    home.position.set(0, 0, -3.5);
    scene.add(home);
    add(scene, block(3.4, 0.3, 2.3), mat(0xa9754e), 0, 0.15, -0.37, 'porch-deck');
    add(scene, block(1.6, 0.15, 0.4), mat(0x946442), 0, 0.075, 0.98, 'porch-step');
    add(scene, block(1.05, 2.1, 0.1), mat(0x2f6b73), 0, 1.35, -1.43, 'front-door');
    add(scene, block(1.25, 0.12, 0.14), trim, 0, 2.46, -1.42, 'door-lintel');
    add(scene, new THREE.SphereGeometry(0.055, 12, 8), mat(0xd9a93a, { metalness: 0.8, roughness: 0.3 }), 0.36, 1.3, -1.34, 'front-door-knob');
    add(scene, block(1.7, 0.1, 0.55), mat(0x9a3f33), 0, 2.68, -1.23, 'door-awning').rotation.x = 0.22;
    add(scene, new THREE.SphereGeometry(0.11, 14, 10), glass, 0.82, 1.95, -1.38, 'porch-lamp');
    const porchLight = new THREE.PointLight(0xffbf73, 3, 5, 2);
    porchLight.position.set(0.82, 1.95, -1.1);
    scene.add(porchLight);
    for (const x of [-1.4, 1.4]) {
      add(scene, rod(0.2, 0.14, 0.34, 16), brick, x, 0.47, -1.1, 'flower-pot');
      add(scene, new THREE.IcosahedronGeometry(0.25, 1), mat(0x4f8344, { flatShading: true }), x, 0.82, -1.1, 'flower-bush');
      for (let i = 0; i < 5; i++) {
        add(scene, new THREE.SphereGeometry(0.05, 8, 6), mat(0xff6f8f), x + Math.cos(i * 1.3) * 0.2, 0.85 + (i % 3) * 0.07, -1.1 + Math.sin(i * 1.3) * 0.2, 'flower');
      }
    }

    // Doormat: top surface at MAT_TOP.
    add(scene, block(1.25, 0.03, 0.85), mat(0x6e4a2e, { roughness: 1 }), 0, 0.315, 0.15, 'doormat');
    add(scene, block(1.05, 0.01, 0.65), mat(0xc79a5b, { roughness: 1 }), 0, 0.333, 0.15, 'doormat-inner');
    for (const z of [-0.02, 0.15, 0.32]) add(scene, block(0.85, 0.004, 0.05), mat(0x7b3f2c), 0, 0.339, z, 'doormat-stripe');

    const { drone, rotors, claws } = makeDrone();
    const parcel = makeParcel();
    const chute = makeChute();
    scene.add(drone, parcel, chute);
    tag(drone, { subject: true });
    tag(parcel, { subject: true });

    const puffs = Array.from({ length: 10 }, (_, i) => {
      const puff = add(
        scene,
        new THREE.SphereGeometry(0.07, 10, 8),
        new THREE.MeshStandardMaterial({ color: 0xf1e2c8, transparent: true, depthWrite: false }),
        0, 0, 0,
        `dust-${i}`,
      );
      puff.castShadow = false;
      return puff;
    });

    const UP = new THREE.Vector3(0, 1, 0);

    onFrame((time: number) => {
      // Drone: thrust vector follows acceleration and drag, so it banks and brakes believably.
      const dt = 0.08;
      const p = dronePosition(time);
      const before = dronePosition(time - dt);
      const after = dronePosition(time + dt);
      const velocity = after.clone().sub(before).divideScalar(2 * dt);
      const accel = after.clone().add(before).addScaledVector(p, -2).divideScalar(dt * dt);
      const thrust = accel.multiplyScalar(0.5).addScaledVector(velocity, 0.3);
      thrust.x = THREE.MathUtils.clamp(thrust.x, -3.5, 3.5);
      thrust.z = THREE.MathUtils.clamp(thrust.z, -3.5, 3.5);
      thrust.y = 9.81;
      const heading = THREE.MathUtils.lerp(Math.PI / 2, 0.35, smooth(3.5, 6.4, time)) + 1.1 * smooth(8.3, 9.6, time);
      drone.position.copy(p);
      drone.quaternion
        .setFromUnitVectors(UP, thrust.normalize())
        .multiply(new THREE.Quaternion().setFromAxisAngle(UP, heading));
      rotors.forEach((rotor, i) => (rotor.rotation.y = time * (i % 2 ? 47 : -47) + i));
      const open = smooth(RELEASE - 0.08, RELEASE + 0.18, time);
      claws.forEach(({ claw, side }) => (claw.rotation.z = side * 0.75 * open));

      // Parcel: carried, then a parachute-softened drop with a tiny settle.
      const since = time - RELEASE;
      const landed = time - LAND;
      if (since < 0) {
        parcel.position.set(0, -HANG, 0).applyQuaternion(drone.quaternion).add(p);
        parcel.quaternion.copy(drone.quaternion);
        parcel.scale.set(1, 1, 1);
      } else {
        const start = new THREE.Vector3(0, -HANG, 0).add(dronePosition(RELEASE));
        const carried = new THREE.Quaternion().setFromAxisAngle(UP, 0.35);
        const airborne = clamp01((LAND - time) / 0.5);
        const sway = Math.sin(since * 4.2) * 0.09 * airborne * smooth(0.3, 0.9, since);
        const settle = smooth(RELEASE, LAND, time);
        const squash = landed > 0 ? Math.exp(-landed * 7) * Math.sin(landed * 20) * 0.16 : 0;
        const y = landed < 0 ? Math.max(REST_Y, fallHeight(since)) : REST_Y;
        parcel.scale.set(1 + squash * 0.5, 1 - squash, 1 + squash * 0.5);
        parcel.position.set(
          THREE.MathUtils.lerp(start.x, 0, settle) + sway * 0.5,
          y - (BOX.h / 2) * squash,
          THREE.MathUtils.lerp(start.z, 0.15, settle),
        );
        parcel.quaternion.copy(carried).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), sway));
      }

      const inflate = smooth(RELEASE + 0.2, RELEASE + 0.75, time);
      const collapse = smooth(LAND, LAND + 1.0, time);
      chute.visible = inflate > 0.01;
      chute.position.copy(parcel.position);
      chute.quaternion.copy(parcel.quaternion);
      chute.scale.set(0.15 + 0.85 * inflate, 0.4 + 0.6 * inflate, 0.15 + 0.85 * inflate);
      if (collapse > 0) {
        // Canopy slumps onto the deck beside the parcel.
        chute.position.x -= 0.55 * collapse;
        chute.position.y = THREE.MathUtils.lerp(parcel.position.y, 0.28, collapse);
        chute.position.z -= 0.3 * collapse;
        chute.rotation.z += 0.5 * Math.sin(Math.PI * collapse);
        chute.scale.set(1 - 0.2 * collapse, 1 - 0.86 * collapse, 1 - 0.2 * collapse);
      }

      puffs.forEach((puff, i) => {
        const life = clamp01(landed / 0.7);
        puff.visible = landed > 0 && life < 1;
        const a = (i / puffs.length) * Math.PI * 2;
        const r = 0.28 + 0.42 * (1 - (1 - life) * (1 - life));
        puff.position.set(parcel.position.x + Math.cos(a) * r, MAT_TOP + 0.03 + life * 0.14, 0.15 + Math.sin(a) * r * 0.8);
        puff.scale.setScalar(0.5 + life * 1.1);
        (puff.material as THREE.MeshStandardMaterial).opacity = 0.75 * (1 - life);
      });

      // Camera: chase the drone down the street, then hand over to the parcel.
      const swing = smooth(0.8, 5.2, time);
      const chase = p.clone().add(
        new THREE.Vector3(
          THREE.MathUtils.lerp(-5.2, -1.5, swing),
          THREE.MathUtils.lerp(1.5, 0.8, swing),
          THREE.MathUtils.lerp(2.2, 5.2, swing),
        ),
      );
      const porchShot = new THREE.Vector3(3.9, 2.9, 6.6)
        .lerp(new THREE.Vector3(2.5, 1.9, 4.3), smooth(7.6, LAND, time))
        .lerp(new THREE.Vector3(1.55, 1.55, 2.9), smooth(LAND, 12, time));
      camera.position.copy(chase).lerp(porchShot, smooth(4.2, 6.6, time));

      const onDrone = p.clone().add(new THREE.Vector3(0, -0.3, 0));
      const onParcel = parcel.position.clone().add(new THREE.Vector3(0, 0.35 * (1 - collapse) + 0.05, 0));
      const look = onDrone.lerp(onParcel, smooth(RELEASE - 0.3, RELEASE + 0.9, time));
      camera.lookAt(look);
      camera.fov = 46 - 6 * smooth(LAND, 12, time);
      camera.updateProjectionMatrix();

      sun.target.position.copy(look);
      sun.position.copy(look).add(new THREE.Vector3(-12, 18, 14));
    });
  },
};
