import * as THREE from 'three';

const DURATION = 12.5;
const HINGE_X = 2.4;
const BRIDGE_LEN = 3.75;
const RIDE_FROM = -3.3;
const RIDE_TO = 6.5;
const RIDE_START = 4.2;
const RIDE_END = 11.8;
const RAMP = 0.8;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (v: number) => {
  const u = clamp01(v);
  return u * u * (3 - 2 * u);
};
const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** Trapezoidal speed profile: position and relative speed as pure functions of time. */
function ride(time: number) {
  const total = RIDE_END - RIDE_START;
  const t = Math.min(total, Math.max(0, time - RIDE_START));
  const v = (RIDE_TO - RIDE_FROM) / (total - RAMP);
  let d: number;
  let speed: number;
  if (t < RAMP) {
    d = (v * t * t) / (2 * RAMP);
    speed = t / RAMP;
  } else if (t > total - RAMP) {
    const left = total - t;
    d = RIDE_TO - RIDE_FROM - (v * left * left) / (2 * RAMP);
    speed = left / RAMP;
  } else {
    d = v * (t - RAMP / 2);
    speed = 1;
  }
  return { x: RIDE_FROM + d, d, speed };
}

/** Lowering angle of the bridge: PI/2 is shut, 0 is flat. A small wooden bounce on landing. */
function bridgeAngle(time: number) {
  const start = 0.7;
  const land = 3.6;
  if (time < land) {
    const u = clamp01((time - start) / (land - start));
    return (Math.PI / 2) * (1 - u * u * (2 - u * u));
  }
  const after = time - land;
  return 0.035 * Math.abs(Math.sin(after * 11)) * Math.exp(-after * 6);
}

export default {
  id: 'drawbridge',
  title: 'The knight comes home',
  prompt:
    'A castle drawbridge lowers, and a toy knight on a horse rides across it and through the gate. The camera watches from the side and moves along with the knight.',
  duration: DURATION,
  fps: 30,
  aspect: 16 / 9,
  build({ scene, camera, tag, onFrame }: any) {
    scene.background = new THREE.Color(0xa9d4ee);
    scene.fog = new THREE.Fog(0xbfdcee, 22, 55);
    camera.fov = 38;
    camera.updateProjectionMatrix();

    const mat = (color: number, roughness = 0.85, metalness = 0) =>
      new THREE.MeshStandardMaterial({ color, roughness, metalness });

    const stone = mat(0xbdb4a4);
    const stoneLight = mat(0xd3cbbb);
    const stoneDark = mat(0x8d8578);
    const inner = mat(0x6f665b);
    const roof = mat(0xa63d32, 0.6);
    const wood = mat(0x9a6536, 0.7);
    const woodDark = mat(0x6e4524, 0.75);
    const iron = mat(0x3c4046, 0.45, 0.6);
    const grass = mat(0x6fa64b);
    const earth = mat(0x7a5a3e);
    const gold = mat(0xe8b93a, 0.35, 0.55);

    function mesh(
      name: string,
      geo: THREE.BufferGeometry,
      material: THREE.Material,
      parent: THREE.Object3D,
      x = 0,
      y = 0,
      z = 0,
    ) {
      const m = new THREE.Mesh(geo, material);
      m.name = name;
      m.position.set(x, y, z);
      m.castShadow = true;
      m.receiveShadow = true;
      parent.add(m);
      return m;
    }
    const box = (
      name: string,
      w: number,
      h: number,
      d: number,
      material: THREE.Material,
      parent: THREE.Object3D,
      x = 0,
      y = 0,
      z = 0,
    ) => mesh(name, new THREE.BoxGeometry(w, h, d), material, parent, x, y, z);
    const ball = (name: string, r: number, material: THREE.Material, parent: THREE.Object3D, x = 0, y = 0, z = 0) =>
      mesh(name, new THREE.SphereGeometry(r, 24, 16), material, parent, x, y, z);
    const rod = (
      name: string,
      r1: number,
      r2: number,
      h: number,
      material: THREE.Material,
      parent: THREE.Object3D,
      x = 0,
      y = 0,
      z = 0,
      seg = 16,
    ) => mesh(name, new THREE.CylinderGeometry(r1, r2, h, seg), material, parent, x, y, z);

    // ---------- light ----------
    const sun = new THREE.DirectionalLight(0xfff0d6, 2.5);
    sun.position.set(-4, 10, 8);
    sun.target.position.set(2, 0, 0);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 10, bottom: -8, near: 0.5, far: 35 });
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.02;
    scene.add(sun, sun.target, new THREE.HemisphereLight(0xdcefff, 0x8a7458, 1.15));

    // ---------- land and moat (cut through like a toy play set) ----------
    const land = new THREE.Group();
    land.name = 'land';
    scene.add(land);
    box('left-bank-earth', 18, 3.8, 9, earth, land, -10.2, -2.08, -2.5);
    box('left-bank-grass', 18, 0.18, 9.04, grass, land, -10.2, -0.09, -2.5);
    box('castle-bank-earth', 20, 3.8, 9, earth, land, 12.4, -2.08, -2.5);
    box('castle-bank-paving', 20, 0.18, 9.04, stoneDark, land, 12.4, -0.09, -2.5);
    box('moat-bed', 3.6, 1, 9, mat(0x4c4034), land, 0.6, -3.5, -2.5);
    const water = new THREE.MeshStandardMaterial({ color: 0x2f7f9e, roughness: 0.2, metalness: 0.15 });
    box('moat-water', 3.6, 2.3, 8.96, water, land, 0.6, -1.85, -2.52);
    for (let i = 0; i < 14; i++) {
      const ripple = box('ripple-' + i, 0.45, 0.012, 0.045, mat(0x9fd6e4, 0.3), land);
      ripple.position.set(-0.7 + hash(i) * 2.6, -0.693, 1.7 - hash(i + 40) * 4);
      ripple.castShadow = false;
    }
    // Road up to the bridge and cobbles beyond it
    box('road', 9, 0.02, 1.5, mat(0xc4a677), land, -5.75, 0.0, 0);
    for (let i = 0; i < 90; i++) {
      const cx = 4.6 + (i % 18) * 0.42 + hash(i) * 0.1;
      const cz = -0.9 + Math.floor(i / 18) * 0.42;
      box('cobble-' + i, 0.32, 0.025, 0.32, i % 3 ? stone : stoneLight, land, cx, 0.0, cz);
    }
    for (let i = 0; i < 70; i++) {
      const gx = -12 + hash(i + 3) * 10.4;
      const gz = i % 4 === 0 ? 1.0 + hash(i + 9) * 0.8 : -1.1 - hash(i + 9) * 4;
      mesh('tuft-' + i, new THREE.ConeGeometry(0.07, 0.2, 5), mat(0x558b39), land, gx, 0.09, gz);
      if (i % 5 === 0) ball('flower-' + i, 0.045, mat(i % 2 ? 0xfff3b0 : 0xf08aa0), land, gx + 0.15, 0.07, gz);
    }
    // Stone facing on the moat walls, visible in the cut
    for (let row = 0; row < 7; row++) {
      for (const [side, x] of [['l', -1.2], ['r', HINGE_X]] as const) {
        box(`moat-stone-${side}-${row}`, 0.16, 0.26, 0.3 + hash(row) * 0.2, row % 2 ? stone : stoneDark, land, x, -0.34 - row * 0.29, 1.95);
      }
    }

    // ---------- scenery ----------
    const scenery = new THREE.Group();
    scenery.name = 'scenery';
    scene.add(scenery);
    for (let i = 0; i < 9; i++) {
      const hill = ball('hill-' + i, 1, mat(i % 2 ? 0x8cbb6a : 0x79ab62), scenery, -18 + i * 5 + hash(i) * 2, -0.5, -17 - hash(i + 2) * 5);
      hill.scale.set(4.5, 2 + hash(i + 7) * 2, 2);
      hill.castShadow = false;
    }
    for (let i = 0; i < 8; i++) {
      const tx = -11.5 + i * 1.35 + hash(i + 20) * 0.5;
      if (tx > -2) continue;
      const tz = -2.8 - hash(i + 21) * 2.5;
      rod('trunk-' + i, 0.1, 0.14, 0.8, woodDark, scenery, tx, 0.4, tz);
      mesh('pine-low-' + i, new THREE.ConeGeometry(0.65, 1.2, 10), mat(0x3f7d45), scenery, tx, 1.3, tz);
      mesh('pine-top-' + i, new THREE.ConeGeometry(0.46, 0.9, 10), mat(0x4c9150), scenery, tx, 1.95, tz);
    }
    const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x777777, roughness: 1 });
    for (let i = 0; i < 6; i++) {
      const cloud = new THREE.Group();
      cloud.name = 'cloud-' + i;
      cloud.position.set(-12 + i * 5.2, 5.2 + hash(i) * 2, -14);
      scenery.add(cloud);
      for (let j = 0; j < 4; j++) {
        const puff = ball(`puff-${i}-${j}`, 0.55 + hash(i * 4 + j) * 0.35, cloudMat, cloud, j * 0.65, hash(j + i) * 0.25, 0);
        puff.castShadow = false;
      }
    }

    // ---------- castle ----------
    const castle = new THREE.Group();
    castle.name = 'castle';
    scene.add(castle);

    function stones(prefix: string, x0: number, x1: number, y0: number, y1: number, z: number, count: number) {
      for (let i = 0; i < count; i++) {
        const w = 0.28 + hash(i + x0) * 0.16;
        const x = x0 + w / 2 + hash(i * 3 + 1) * (x1 - x0 - w);
        const y = y0 + 0.09 + Math.floor(hash(i * 3 + 2) * ((y1 - y0) / 0.22)) * 0.22;
        box(`${prefix}-${i}`, w, 0.17, 0.05, i % 2 ? stoneLight : stoneDark, castle, x, Math.min(y, y1 - 0.09), z);
      }
    }

    // Curtain wall behind the courtyard
    box('curtain-wall', 13, 3.3, 0.6, stone, castle, 10.9, 1.65, -2.7);
    for (let i = 0; i < 18; i++) box('merlon-' + i, 0.4, 0.42, 0.6, stone, castle, 4.7 + i * 0.73, 3.5, -2.7);
    stones('curtain-stone', 4.5, 14, 0.1, 3.2, -2.39, 90);

    // Passage: far wall in shadow, roof block, and an arched near face
    box('passage-far-wall', 2, 3.2, 0.4, inner, castle, 3.4, 1.6, -1.2);
    box('passage-ceiling', 2, 1.4, 1.85, stone, castle, 3.4, 3.9, -0.075);
    const arch = new THREE.Shape();
    arch.moveTo(2.4, 0);
    arch.lineTo(2.58, 0);
    arch.lineTo(2.58, 2.3);
    arch.absarc(3.4, 2.3, 0.82, Math.PI, 0, true);
    arch.lineTo(4.22, 0);
    arch.lineTo(4.4, 0);
    arch.lineTo(4.4, 4.6);
    arch.lineTo(2.4, 4.6);
    arch.closePath();
    mesh(
      'gate-arch',
      new THREE.ExtrudeGeometry(arch, { depth: 0.22, bevelEnabled: false, curveSegments: 24 }),
      stoneLight,
      castle,
      0,
      0,
      0.85,
    );
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI * (i / 10);
      const v = box('voussoir-' + i, 0.2, 0.19, 0.07, i % 2 ? stone : stoneDark, castle, 3.4 - Math.cos(a) * 0.94, 2.3 + Math.sin(a) * 0.94, 1.09);
      v.rotation.z = -a;
    }
    stones('gate-stone', 2.42, 4.38, 3.45, 4.5, 1.09, 20);
    for (let i = 0; i < 4; i++) box('gate-merlon-' + i, 0.34, 0.4, 2.45, stone, castle, 2.57 + i * 0.555, 4.8, -0.18);

    const flags: THREE.Mesh[] = [];
    function tower(name: string, x: number, z: number, r: number, h: number) {
      rod(name + '-shaft', r, r * 1.08, h, stone, castle, x, h / 2, z, 28);
      rod(name + '-collar', r * 1.18, r * 1.05, 0.34, stoneLight, castle, x, h, z, 28);
      mesh(name + '-roof', new THREE.ConeGeometry(r * 1.3, r * 1.8, 28), roof, castle, x, h + 0.17 + r * 0.9, z);
      const top = h + 0.17 + r * 1.8;
      rod(name + '-pole', 0.025, 0.025, 0.8, iron, castle, x, top + 0.35, z, 8);
      const flag = box(name + '-flag', 0.55, 0.3, 0.025, mat(0x2858b8), castle, x + 0.29, top + 0.58, z);
      flags.push(flag);
      for (let i = 0; i < 3; i++) box(`${name}-slit-${i}`, 0.12, 0.42, 0.05, mat(0x2b2620), castle, x, 1.5 + i * 1.25, z + r * 1.05 - i * 0.025);
    }
    tower('tower-front', 3.2, -2.1, 0.8, 5.0);
    tower('tower-far', 8.6, -3.1, 0.95, 4.5);
    tower('tower-end', 13.5, -2.7, 0.85, 4.9);

    for (const [i, x] of [5.6, 10.6].entries()) {
      box('banner-rod-' + i, 0.8, 0.06, 0.08, woodDark, castle, x, 2.75, -2.34);
      box('banner-' + i, 0.65, 1.25, 0.03, mat(0xb8302c), castle, x, 2.1, -2.34);
      const sigil = box('banner-sigil-' + i, 0.27, 0.27, 0.03, gold, castle, x, 2.2, -2.31);
      sigil.rotation.z = Math.PI / 4;
    }
    for (const [i, x, z] of [[0, 6.9, -1.9], [1, 7.45, -1.75], [2, 11.8, -1.8]]) {
      rod('barrel-' + i, 0.27, 0.27, 0.65, wood, castle, x, 0.33, z);
      rod('barrel-hoop-' + i, 0.285, 0.285, 0.06, iron, castle, x, 0.48, z);
    }
    const flames: THREE.Mesh[] = [];
    const fire = new THREE.MeshStandardMaterial({ color: 0xffb030, emissive: 0xff7a10, emissiveIntensity: 1.6 });
    for (const [i, x] of [2.95, 3.85].entries()) {
      rod('torch-' + i, 0.04, 0.03, 0.36, woodDark, castle, x, 1.95, -0.94, 8);
      flames.push(mesh('flame-' + i, new THREE.ConeGeometry(0.08, 0.22, 10), fire, castle, x, 2.24, -0.94));
    }
    const glow = new THREE.PointLight(0xff9a40, 4, 4, 1.6);
    glow.position.set(3.4, 2.2, -0.4);
    scene.add(glow);

    // ---------- drawbridge ----------
    const bridge = new THREE.Group();
    bridge.name = 'drawbridge';
    bridge.position.set(HINGE_X, 0, 0);
    scene.add(bridge);
    for (let i = 0; i < 15; i++) {
      const w = BRIDGE_LEN / 15;
      box('plank-' + i, w - 0.02, 0.13, 1.6, i % 2 ? wood : mat(0xa9733f, 0.7), bridge, -w * (i + 0.5), -0.045, 0);
    }
    for (const [i, z] of [-0.77, 0.77].entries()) {
      box('bridge-beam-' + i, BRIDGE_LEN, 0.17, 0.1, woodDark, bridge, -BRIDGE_LEN / 2, -0.07, z);
      for (let j = 0; j < 8; j++) ball(`stud-${i}-${j}`, 0.032, iron, bridge, -0.2 - j * 0.48, -0.05, z + Math.sign(z) * 0.055);
    }
    const axle = rod('hinge-axle', 0.09, 0.09, 1.75, iron, scene, HINGE_X, -0.1, 0);
    axle.rotation.x = Math.PI / 2;

    const LINKS = 30;
    const linkGeo = new THREE.TorusGeometry(0.055, 0.016, 8, 14);
    const chains = [-0.72, 0.72].map((z, c) => {
      const wheel = mesh('pulley-' + c, new THREE.TorusGeometry(0.11, 0.035, 8, 20), iron, scene, HINGE_X - 0.04, 4.1, z);
      const links = Array.from({ length: LINKS }, (_, i) => mesh(`chain-${c}-${i}`, linkGeo, iron, scene));
      return { z, wheel, links };
    });

    // ---------- knight and horse (faces +x) ----------
    const knight = new THREE.Group();
    knight.name = 'knight-on-horse';
    scene.add(knight);
    const rig = new THREE.Group();
    rig.name = 'rig';
    knight.add(rig);

    const coat = mat(0xf1e9dc, 0.4);
    const mane = mat(0x5a3b28, 0.55);
    const hoof = mat(0x2f2722, 0.4);
    const cloth = mat(0x2456c4, 0.5);
    const armour = mat(0xc3ccd6, 0.25, 0.75);
    const red = mat(0xd2322d, 0.45);

    const trunk = mesh('horse-body', new THREE.CapsuleGeometry(0.29, 0.56, 8, 20), coat, rig, 0, 0.98, 0);
    trunk.rotation.z = Math.PI / 2;
    const caparison = rod('caparison', 0.315, 0.315, 0.56, cloth, rig, -0.04, 0.975, 0, 28);
    caparison.rotation.z = Math.PI / 2;
    for (const [i, z] of [-0.3, 0.3].entries()) {
      box('drape-' + i, 0.58, 0.32, 0.035, cloth, rig, -0.04, 0.8, z);
      box('drape-trim-' + i, 0.6, 0.055, 0.045, gold, rig, -0.04, 0.65, z);
      const gem = box('drape-gem-' + i, 0.13, 0.13, 0.05, gold, rig, -0.04, 0.84, z);
      gem.rotation.z = Math.PI / 4;
    }

    const neck = new THREE.Group();
    neck.name = 'neck';
    neck.position.set(0.45, 1.06, 0);
    rig.add(neck);
    const throat = mesh('horse-neck', new THREE.CapsuleGeometry(0.15, 0.36, 6, 16), coat, neck, 0.13, 0.22, 0);
    throat.rotation.z = -0.55;
    const head = mesh('horse-head', new THREE.CapsuleGeometry(0.125, 0.22, 6, 16), coat, neck, 0.39, 0.42, 0);
    head.rotation.z = Math.PI / 2 - 0.45;
    ball('muzzle', 0.105, mat(0xd9c4b4, 0.5), neck, 0.54, 0.345, 0);
    for (const [i, z] of [-0.085, 0.085].entries()) {
      mesh('ear-' + i, new THREE.ConeGeometry(0.045, 0.15, 10), coat, neck, 0.27, 0.62, z);
      ball('eye-' + i, 0.028, hoof, neck, 0.4, 0.47, Math.sign(z) * 0.118);
    }
    for (let i = 0; i < 7; i++) ball('mane-' + i, 0.085 - i * 0.003, mane, neck, 0.23 - i * 0.052, 0.56 - i * 0.082, 0);
    const bridle = rod('bridle', 0.135, 0.135, 0.035, red, neck, 0.45, 0.39, 0, 20);
    bridle.rotation.z = Math.PI / 2 - 0.45;

    const tail = new THREE.Group();
    tail.name = 'tail';
    tail.position.set(-0.54, 1.06, 0);
    rig.add(tail);
    for (let i = 0; i < 6; i++) ball('tail-' + i, 0.085 + Math.sin((i / 5) * Math.PI) * 0.04, mane, tail, -0.06 - i * 0.045, -i * 0.09, 0);

    // diagonal pairs move together: a trot
    const legs = [
      { x: 0.36, z: 0.18, off: 0 },
      { x: 0.36, z: -0.18, off: Math.PI },
      { x: -0.38, z: 0.18, off: Math.PI },
      { x: -0.38, z: -0.18, off: 0 },
    ].map((l, i) => {
      const hip = new THREE.Group();
      hip.name = 'hip-' + i;
      hip.position.set(l.x, 0.86, l.z);
      rig.add(hip);
      rod('thigh-' + i, 0.095, 0.065, 0.4, coat, hip, 0, -0.2, 0);
      const knee = new THREE.Group();
      knee.name = 'knee-' + i;
      knee.position.y = -0.4;
      hip.add(knee);
      ball('knee-joint-' + i, 0.068, coat, knee);
      rod('shin-' + i, 0.062, 0.055, 0.36, coat, knee, 0, -0.18, 0);
      rod('hoof-' + i, 0.068, 0.088, 0.1, hoof, knee, 0, -0.41, 0);
      return { hip, knee, off: l.off };
    });

    const rider = new THREE.Group();
    rider.name = 'rider';
    rider.position.set(-0.05, 1.27, 0);
    rig.add(rider);
    box('saddle', 0.46, 0.09, 0.42, woodDark, rider, 0, 0.02, 0);
    box('saddle-back', 0.07, 0.2, 0.36, woodDark, rider, -0.23, 0.12, 0);
    mesh('torso', new THREE.CapsuleGeometry(0.17, 0.2, 8, 20), armour, rider, 0, 0.34, 0);
    rod('tabard', 0.178, 0.19, 0.25, red, rider, 0, 0.29, 0, 24);
    rod('belt', 0.194, 0.194, 0.045, gold, rider, 0, 0.2, 0, 24);
    ball('helmet', 0.17, armour, rider, 0.02, 0.73, 0);
    box('visor-slit', 0.04, 0.035, 0.23, hoof, rider, 0.175, 0.745, 0);
    box('visor-side', 0.11, 0.035, 0.02, hoof, rider, 0.12, 0.745, 0.163);
    rod('helmet-rim', 0.174, 0.174, 0.035, gold, rider, 0.02, 0.66, 0, 24);
    const plume = new THREE.Group();
    plume.name = 'plume';
    plume.position.set(0, 0.89, 0);
    rider.add(plume);
    for (let i = 0; i < 5; i++) ball('plume-' + i, 0.075 - i * 0.008, red, plume, -i * 0.065, 0.04 - i * i * 0.012, 0);
    for (const [i, z] of [-0.25, 0.25].entries()) {
      const thigh = mesh('rider-thigh-' + i, new THREE.CapsuleGeometry(0.07, 0.2, 5, 12), armour, rider, 0.1, 0.06, z);
      thigh.rotation.z = 1.15;
      mesh('rider-shin-' + i, new THREE.CapsuleGeometry(0.06, 0.24, 5, 12), armour, rider, 0.21, -0.17, z * 1.42);
      box('boot-' + i, 0.18, 0.09, 0.11, hoof, rider, 0.25, -0.35, z * 1.42);
      const arm = mesh('arm-' + i, new THREE.CapsuleGeometry(0.058, 0.23, 5, 12), armour, rider, 0.12, 0.38, z * 0.93);
      arm.rotation.z = 1.0;
      ball('hand-' + i, 0.065, woodDark, rider, 0.27, 0.29, z * 0.93);
    }
    const shield = rod('shield', 0.19, 0.19, 0.05, cloth, rider, 0.03, 0.34, 0.33, 6);
    shield.rotation.x = Math.PI / 2;
    box('shield-bar-v', 0.055, 0.27, 0.02, gold, rider, 0.03, 0.34, 0.365);
    box('shield-bar-h', 0.23, 0.055, 0.02, gold, rider, 0.03, 0.37, 0.367);
    rod('lance', 0.022, 0.028, 1.25, wood, rider, 0.28, 0.65, -0.24, 10);
    mesh('lance-tip', new THREE.ConeGeometry(0.05, 0.16, 10), armour, rider, 0.28, 1.35, -0.24);
    const pennantShape = new THREE.Shape();
    pennantShape.moveTo(0, 0.1);
    pennantShape.lineTo(-0.45, 0);
    pennantShape.lineTo(0, -0.1);
    pennantShape.closePath();
    const pennantMat = new THREE.MeshStandardMaterial({ color: 0xd2322d, side: THREE.DoubleSide });
    const pennant = mesh('pennant', new THREE.ShapeGeometry(pennantShape), pennantMat, rider, 0.28, 1.16, -0.24);
    const cape = new THREE.Group();
    cape.name = 'cape';
    cape.position.set(-0.16, 0.5, 0);
    rider.add(cape);
    box('cape-cloth', 0.05, 0.48, 0.38, red, cape, -0.02, -0.22, 0);

    tag(knight, { subject: true, allow: ['floating', { rule: 'occluded', from: 7.5, to: 11 }] });
    tag(bridge, { subject: { from: 0, to: 5 }, allow: ['floating'] });

    // ---------- animation ----------
    const from = new THREE.Vector3();
    const to = new THREE.Vector3();
    onFrame((time: number) => {
      const a = bridgeAngle(time);
      bridge.rotation.z = -a;
      for (const chain of chains) {
        from.set(HINGE_X - Math.cos(a) * (BRIDGE_LEN - 0.15), Math.sin(a) * (BRIDGE_LEN - 0.15) + 0.04, chain.z);
        to.set(HINGE_X - 0.04, 4.1, chain.z);
        const angle = Math.atan2(to.y - from.y, to.x - from.x);
        const visible = Math.min(LINKS, Math.ceil(from.distanceTo(to) / 0.085));
        chain.links.forEach((link, i) => {
          link.visible = i < visible;
          link.position.lerpVectors(from, to, Math.min(1, (i + 0.5) / visible));
          link.rotation.set(i % 2 ? Math.PI / 2.3 : 0, 0, angle);
          link.scale.set(1.25, 1, 1);
        });
        chain.wheel.rotation.z = a * 6;
      }

      const r = ride(time);
      const phase = (r.d / 1.15) * Math.PI * 2;
      let lowest = Infinity;
      for (const leg of legs) {
        const p = phase + leg.off;
        const swing = 0.4 * r.speed * Math.sin(p);
        const bend = 1.1 * r.speed * Math.max(0, Math.cos(p));
        leg.hip.rotation.z = swing;
        leg.knee.rotation.z = -bend;
        lowest = Math.min(lowest, 0.86 - 0.4 * Math.cos(swing) - 0.46 * Math.cos(swing - bend));
      }
      // before setting off, the horse paws the ground while the bridge comes down
      const paw = smooth((time - 2.2) / 0.3) * (1 - smooth((time - 3.5) / 0.4));
      if (paw > 0) {
        legs[0].hip.rotation.z += paw * 0.45;
        legs[0].knee.rotation.z -= paw * (0.9 + 0.35 * Math.sin(time * 11));
      }

      knight.position.set(r.x, 0.022, 0);
      rig.position.y = -lowest;
      const beat = Math.sin(phase * 2) * r.speed;
      rider.position.y = 1.27 + 0.025 * beat;
      rider.rotation.z = -0.05 * r.speed + 0.015 * beat;
      neck.rotation.z = 0.06 * beat + 0.03 * Math.sin(time * 2) * (1 - r.speed);
      tail.rotation.z = -0.35 * r.speed + 0.1 * Math.sin(time * 4);
      tail.rotation.x = 0.12 * Math.sin(time * 3);
      plume.rotation.z = 0.12 * beat;
      cape.rotation.z = -0.55 * r.speed - 0.07 * Math.sin(time * 9) * r.speed - 0.05;
      pennant.rotation.y = 0.25 * Math.sin(time * 7);
      flags.forEach((flag, i) => (flag.rotation.y = 0.28 * Math.sin(time * 4 + i * 2)));
      flames.forEach((flame, i) => flame.scale.set(1, 1 + 0.22 * Math.sin(time * 17 + i * 3), 1));
      glow.intensity = 4 + 0.6 * Math.sin(time * 13);

      // side-on camera: a wide view of the lowering bridge, then it travels with the knight
      const follow = smooth((time - 3.6) / 2);
      const x = THREE.MathUtils.lerp(-0.2, r.x + 0.35, follow);
      const dist = THREE.MathUtils.lerp(12.2, 8.6, follow);
      camera.position.set(x - 0.7, 2.9 - 0.45 * follow, dist);
      camera.lookAt(x, 1.75 - 0.3 * follow, 0);
    });
  },
};
