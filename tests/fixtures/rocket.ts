import * as THREE from 'three';

const DURATION = 10;
const IGNITION = 2.5;
const LIFTOFF = 3.15;
const PAD_TOP = 0.5;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (a: number, b: number, v: number) => {
  const x = clamp01((v - a) / (b - a));
  return x * x * (3 - 2 * x);
};
const rand = (i: number) => {
  const s = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const altitude = (t: number) => {
  const tau = Math.max(0, t - LIFTOFF);
  return 1.3 * tau * tau;
};

const paint = (color: number, roughness = 0.35, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness, ...extra });

function mesh(
  name: string,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  parent: THREE.Object3D,
  position: [number, number, number] = [0, 0, 0],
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

function group(name: string, parent: THREE.Object3D, position: [number, number, number] = [0, 0, 0]) {
  const g = new THREE.Group();
  g.name = name;
  g.position.set(...position);
  parent.add(g);
  return g;
}

const lathe = (points: [number, number][]) =>
  new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), 48);

export default {
  id: 'toy-rocket-launch',
  title: 'Toy rocket launch',
  prompt:
    'A toy rocket counts down, lifts off from its launch pad with smoke, and flies up past the clouds. The camera follows the rocket.',
  duration: DURATION,
  fps: 30,
  aspect: 16 / 9,
  build({ scene, camera, tag, onFrame }: any) {
    const skyLow = new THREE.Color(0x9fd8f5);
    const skyMid = new THREE.Color(0x4f9be0);
    const skyHigh = new THREE.Color(0x18285c);
    const sky = skyLow.clone();
    scene.background = sky;
    scene.fog = new THREE.Fog(skyLow.getHex(), 45, 230);
    camera.fov = 40;
    camera.far = 600;
    camera.updateProjectionMatrix();

    scene.add(new THREE.HemisphereLight(0xdcefff, 0x6f8f55, 1.5));
    const sun = new THREE.DirectionalLight(0xffe7c2, 2.4);
    sun.position.set(8, 14, 9);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 1, far: 45 });
    sun.shadow.bias = -0.0004;
    scene.add(sun);

    // Ground and toy scenery
    const ground = mesh('ground', new THREE.CircleGeometry(260, 64), paint(0x7cbf5a, 0.95), scene);
    ground.rotation.x = -Math.PI / 2;
    ground.castShadow = false;

    const trunk = paint(0x8a5a32, 0.8);
    const leaves = [paint(0x2f8f4e, 0.7), paint(0x49a84f, 0.7), paint(0x2c7a5b, 0.7)];
    for (let i = 0; i < 46; i++) {
      const angle = Math.PI * 0.62 + rand(i) * Math.PI * 1.25; // behind and beside, never in front
      const r = 7 + rand(i + 50) * 24;
      const s = 0.6 + rand(i + 90) * 0.8;
      const tree = group(`tree-${i}`, scene, [Math.sin(angle + 0.5) * r, 0, Math.cos(angle + 0.5) * r]);
      tree.scale.setScalar(s);
      mesh(`trunk-${i}`, new THREE.CylinderGeometry(0.13, 0.17, 0.7, 10), trunk, tree, [0, 0.35, 0]);
      mesh(`crown-${i}`, new THREE.ConeGeometry(0.7, 1.5, 16), leaves[i % 3], tree, [0, 1.35, 0]);
    }
    for (let i = 0; i < 9; i++) {
      const angle = Math.PI + 0.5 + (i - 4) * 0.3;
      const hill = mesh(
        `hill-${i}`,
        new THREE.SphereGeometry(1, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2),
        paint(i % 2 ? 0x6aaf55 : 0x5a9c52, 0.95),
        scene,
        [Math.sin(angle) * 55, 0, Math.cos(angle) * 55],
      );
      hill.scale.set(9 + rand(i) * 7, 3 + rand(i + 7) * 5, 8);
    }

    // Launch pad
    const pad = group('launch-pad', scene);
    mesh('pad-base', new THREE.CylinderGeometry(2.05, 2.25, 0.26, 48), paint(0x7d8794, 0.8), pad, [0, 0.13, 0]);
    mesh('pad-top', new THREE.CylinderGeometry(1.5, 1.6, 0.24, 48), paint(0xc9d0d8, 0.7), pad, [0, 0.38, 0]);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const stripe = mesh(
        `pad-stripe-${i}`,
        new THREE.BoxGeometry(0.27, 0.03, 0.3),
        paint(i % 2 ? 0x2b2f38 : 0xffc62e, 0.6),
        pad,
        [Math.sin(a) * 1.8, 0.275, Math.cos(a) * 1.8],
      );
      stripe.rotation.y = a;
    }

    // Service tower with a swinging arm
    const tower = group('tower', scene, [-1.75, 0.26, -0.55]);
    const orange = paint(0xf0702c, 0.5);
    for (const [x, z] of [[-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25], [0.25, 0.25]]) {
      mesh(`tower-leg-${x}-${z}`, new THREE.BoxGeometry(0.08, 3.4, 0.08), orange, tower, [x, 1.7, z]);
    }
    for (let i = 0; i < 6; i++) {
      const y = 0.35 + i * 0.6;
      mesh(`tower-deck-${i}`, new THREE.BoxGeometry(0.6, 0.06, 0.6), orange, tower, [0, y, 0]);
      if (i < 5) {
        const brace = mesh(`tower-brace-${i}`, new THREE.BoxGeometry(0.05, 0.76, 0.04), orange, tower, [0, y + 0.3, 0.27]);
        brace.rotation.z = i % 2 ? 0.68 : -0.68;
      }
    }
    const beacon = paint(0xff3b30, 0.3, { emissive: 0xff2015 });
    mesh('tower-beacon', new THREE.SphereGeometry(0.11, 20, 14), beacon, tower, [0, 3.52, 0]);
    const armAngle = Math.atan2(-0.55, 1.75);
    const arm = group('tower-arm', tower, [0, 2.15, 0]);
    mesh('arm-beam', new THREE.BoxGeometry(1.1, 0.1, 0.16), paint(0x49525e, 0.5), arm, [0.7, 0, 0]);
    mesh('arm-grip', new THREE.BoxGeometry(0.12, 0.22, 0.34), paint(0xffc62e, 0.5), arm, [1.28, 0, 0]);

    // Countdown board
    const board = group('countdown-board', scene, [2.55, 0, -0.2]);
    board.rotation.y = 0.45;
    mesh('board-post', new THREE.CylinderGeometry(0.09, 0.11, 1.3, 16), paint(0x49525e), board, [0, 0.65, 0]);
    mesh('board-frame', new THREE.BoxGeometry(1.3, 1.65, 0.18), paint(0x2f6fdb), board, [0, 2.0, 0]);
    mesh('board-screen', new THREE.BoxGeometry(1.08, 1.43, 0.04), paint(0x101521, 0.6), board, [0, 2.0, 0.095]);
    const lit = new THREE.MeshBasicMaterial({ color: 0xffc233, fog: false });
    const dim = paint(0x232b3d, 0.7);
    const segmentLayout: [number, number, boolean][] = [
      [0, 0.52, true], [0.3, 0.26, false], [0.3, -0.26, false], [0, -0.52, true],
      [-0.3, -0.26, false], [-0.3, 0.26, false], [0, 0, true],
    ];
    const segments = segmentLayout.map(([x, y, flat], i) =>
      mesh(
        `segment-${i}`,
        new THREE.BoxGeometry(flat ? 0.46 : 0.12, flat ? 0.12 : 0.4, 0.05),
        dim,
        board,
        [x, 2.0 + y, 0.13],
        false,
      ),
    );
    const digits: Record<number, string> = { 3: '1111001', 2: '1101101', 1: '0110000', 0: '1111110' };

    // Rocket
    const rocket = group('rocket', scene, [0, PAD_TOP, 0]);
    const red = paint(0xe8383d, 0.25, { side: THREE.DoubleSide });
    const white = paint(0xfaf6ee, 0.25, { side: THREE.DoubleSide });
    const gold = paint(0xffc62e, 0.25, { metalness: 0.45 });
    mesh('rocket-body', lathe([[0, 0.45], [0.34, 0.45], [0.5, 0.8], [0.56, 1.4], [0.52, 2.05], [0.42, 2.48]]), white, rocket);
    mesh('rocket-nose', lathe([[0.42, 2.48], [0.32, 2.86], [0.18, 3.14], [0.07, 3.27], [0, 3.3]]), red, rocket);
    mesh('rocket-tip', new THREE.SphereGeometry(0.08, 20, 14), gold, rocket, [0, 3.32, 0]);
    for (const [y, r] of [[2.48, 0.425], [0.82, 0.505]]) {
      const band = mesh(`rocket-band-${y}`, new THREE.TorusGeometry(r, 0.045, 12, 48), gold, rocket, [0, y, 0]);
      band.rotation.x = Math.PI / 2;
    }
    mesh('rocket-nozzle', new THREE.CylinderGeometry(0.22, 0.33, 0.26, 32), paint(0x4a505c, 0.35, { metalness: 0.6 }), rocket, [0, 0.33, 0]);

    const finShape = new THREE.Shape();
    finShape.moveTo(0.46, 1.4);
    finShape.quadraticCurveTo(1.02, 1.0, 1.05, 0.0);
    finShape.lineTo(0.76, 0.0);
    finShape.quadraticCurveTo(0.7, 0.5, 0.36, 0.55);
    finShape.closePath();
    const finGeometry = new THREE.ExtrudeGeometry(finShape, {
      depth: 0.09, bevelEnabled: true, bevelSize: 0.025, bevelThickness: 0.025, bevelSegments: 3,
    });
    finGeometry.translate(0, 0.025, -0.045);
    const face = 0.5;
    for (let i = 0; i < 3; i++) {
      const fin = mesh(`rocket-fin-${i}`, finGeometry, red, rocket);
      fin.rotation.y = face + Math.PI / 3 + (i * Math.PI * 2) / 3 - Math.PI / 2;
    }

    const porthole = group('porthole', rocket, [Math.sin(face) * 0.53, 1.75, Math.cos(face) * 0.53]);
    porthole.rotation.y = face;
    const glass = mesh('porthole-glass', new THREE.SphereGeometry(0.23, 32, 20), paint(0x55c8f0, 0.08, { emissive: 0x0e3a55 }), porthole);
    glass.scale.z = 0.35;
    mesh('porthole-ring', new THREE.TorusGeometry(0.25, 0.055, 16, 40), gold, porthole, [0, 0, 0.035]);
    mesh('porthole-glint', new THREE.SphereGeometry(0.045, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }), porthole, [-0.08, 0.08, 0.09], false);

    const flame = group('flame', rocket, [0, 0.22, 0]);
    const flameLayer = (name: string, radius: number, length: number, color: number, opacity: number) => {
      const geometry = new THREE.ConeGeometry(radius, length, 24, 1, true);
      geometry.rotateX(Math.PI);
      geometry.translate(0, -length / 2, 0);
      const material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false });
      mesh(name, geometry, material, flame, [0, 0, 0], false);
    };
    flameLayer('flame-outer', 0.34, 1.5, 0xff6a1a, 0.8);
    flameLayer('flame-middle', 0.24, 1.1, 0xffc22e, 0.9);
    flameLayer('flame-core', 0.13, 0.7, 0xfff6c8, 1);
    const glow = new THREE.PointLight(0xff9a3c, 0, 14, 1.6);
    glow.position.set(0, -0.3, 0);
    rocket.add(glow);

    tag(rocket, { subject: true, allow: ['floating'] });

    // Smoke: every puff is a pure function of time
    const smoke = group('smoke', scene);
    const puffGeometry = new THREE.IcosahedronGeometry(1, 3);
    const puffMaterials = [0xffffff, 0xeef0f4, 0xdde2ea].map((c) => paint(c, 1, { emissive: 0x3a3d45 }));
    const puffs: ((t: number) => void)[] = [];
    const addPuff = (name: string, i: number, update: (puff: THREE.Mesh, t: number) => void) => {
      const puff = mesh(name, puffGeometry, puffMaterials[i % 3], smoke, [0, 0, 0], false);
      puff.receiveShadow = false;
      puffs.push((t) => update(puff, t));
    };
    for (let i = 0; i < 110; i++) {
      const born = IGNITION + (i / 110) * 1.9 + rand(i) * 0.08;
      const a = i * 2.39996;
      const speed = 3.5 + rand(i + 3) * 6.5;
      addPuff(`pad-smoke-${i}`, i, (puff, t) => {
        const age = t - born;
        puff.visible = age > 0 && age < 5.5;
        if (!puff.visible) return;
        const reach = 0.35 + (speed * (1 - Math.exp(-1.7 * age))) / 1.7;
        const size = (0.16 + 0.55 * (1 - Math.exp(-2.2 * age)) * (0.6 + rand(i + 9) * 0.7)) * (1 - smooth(2.6, 5.5, age));
        puff.position.set(Math.sin(a) * reach, 0.3 + size * 0.55 + age * 0.14 * rand(i + 5), Math.cos(a) * reach);
        puff.scale.setScalar(size);
      });
    }
    for (let i = 0; i < 320; i++) {
      const born = LIFTOFF + i * 0.022;
      const a = i * 2.39996;
      addPuff(`trail-smoke-${i}`, i, (puff, t) => {
        const age = t - born;
        puff.visible = age > 0 && age < 2.6;
        if (!puff.visible) return;
        const drop = 1.9 * (1 - Math.exp(-2.5 * age));
        const spread = 0.08 + 0.55 * age * (0.4 + rand(i + 21));
        const size = (0.17 + 0.4 * (1 - Math.exp(-3 * age)) * (0.7 + rand(i + 33) * 0.6)) * (1 - smooth(1.1, 2.6, age));
        const y = Math.max(0.55 + size * 0.5, PAD_TOP + altitude(born) - 0.55 - drop);
        puff.position.set(Math.sin(a) * spread, y, Math.cos(a) * spread);
        puff.scale.setScalar(size);
      });
    }
    tag(smoke, { allow: ['floating'] });

    // Clouds, placed around the flight path so they never hide the rocket
    const clouds = group('clouds', scene);
    const cloudMaterial = paint(0xffffff, 1, { emissive: 0x56667f });
    const cloudGeometry = new THREE.IcosahedronGeometry(1, 3);
    const addCloud = (name: string, angle: number, radius: number, y: number, size: number, seed: number) => {
      const cloud = group(name, clouds, [Math.sin(angle) * radius, y, Math.cos(angle) * radius]);
      cloud.rotation.y = angle;
      cloud.scale.setScalar(size);
      const lobes: [number, number, number, number][] = [
        [0, 0.1, 0, 1], [-1.05, -0.1, 0.1, 0.72], [1.1, -0.08, -0.1, 0.78],
        [-0.45, 0.45, -0.1, 0.7], [0.55, 0.4, 0.15, 0.62], [-1.8, -0.28, 0, 0.45], [1.85, -0.3, 0, 0.48],
      ];
      lobes.forEach(([x, ly, z, r], i) => {
        const lobe = mesh(`${name}-lobe-${i}`, cloudGeometry, cloudMaterial, cloud, [x, ly, z], false);
        lobe.scale.set(r, r * (0.68 + rand(seed + i) * 0.16), r * 0.85);
      });
      return cloud;
    };
    const cameraAzimuth = 0.55;
    const drifting: { cloud: THREE.Group; x: number; dir: number }[] = [];
    // Near layer: whips past on both sides and behind
    for (let i = 0; i < 24; i++) {
      const side = i % 2 ? 1 : -1;
      const front = i % 6 < 2;
      const offset = front ? 0.95 : 1.65 + rand(i + 60) * 1.35;
      const radius = front ? 6.5 + rand(i) : 6 + rand(i + 4) * 8;
      const cloud = addCloud(`cloud-near-${i}`, cameraAzimuth + side * offset, radius, 10 + i * 1.75, 0.75 + rand(i + 8) * 0.55, i * 11);
      drifting.push({ cloud, x: cloud.position.x, dir: side });
    }
    // Far sea of clouds, left below at the end of the flight
    for (let i = 0; i < 40; i++) {
      const angle = cameraAzimuth + Math.PI + (rand(i + 200) - 0.5) * 2.5;
      addCloud(`cloud-far-${i}`, angle, 18 + rand(i + 300) * 55, 22 + rand(i + 400) * 15, 2 + rand(i + 500) * 2, i * 13);
    }
    tag(clouds, { allow: ['floating'] });

    // Stars appear as the sky darkens
    const starPositions: number[] = [];
    for (let i = 0; i < 420; i++) {
      const a = rand(i + 700) * Math.PI * 2;
      const e = -0.1 + rand(i + 1200) * 1.2;
      starPositions.push(Math.cos(e) * Math.sin(a) * 300, Math.sin(e) * 300, Math.cos(e) * Math.cos(a) * 300);
    }
    const starGeometry = new THREE.BufferGeometry();
    starGeometry.setAttribute('position', new THREE.Float32BufferAttribute(starPositions, 3));
    const starMaterial = new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false });
    const stars = new THREE.Points(starGeometry, starMaterial);
    stars.name = 'stars';
    scene.add(stars);
    tag(stars, { allow: ['floating'] });

    onFrame((t: number) => {
      const h = altitude(t);
      const burning = smooth(IGNITION, IGNITION + 0.45, t);
      const rumble = smooth(IGNITION, LIFTOFF, t) * (1 - smooth(LIFTOFF, LIFTOFF + 1.1, t));

      rocket.position.set(Math.sin(t * 71) * 0.018 * rumble, PAD_TOP + h, Math.cos(t * 59) * 0.018 * rumble);
      rocket.rotation.y = 0.35 * smooth(LIFTOFF + 1, DURATION, t);
      rocket.rotation.z = Math.sin(t * 2.3) * 0.025 * smooth(LIFTOFF, LIFTOFF + 1.5, t);

      flame.visible = burning > 0;
      const flicker = 1 + 0.13 * Math.sin(t * 47) + 0.08 * Math.sin(t * 83);
      flame.scale.set(burning, burning * flicker * (1 + 0.45 * smooth(LIFTOFF, LIFTOFF + 1, t)), burning);
      // Keep the flame above the pad until the rocket has climbed
      flame.scale.y = Math.min(flame.scale.y, 0.2 + h * 0.8);
      glow.intensity = 18 * burning * flicker;

      arm.rotation.y = armAngle + 1.5 * smooth(1.6, 2.6, t);
      beacon.emissiveIntensity = Math.sin(t * Math.PI * 4) > 0 ? 1.6 : 0.15;

      // 3, 2, 1 then 0 at liftoff
      const count = t >= LIFTOFF - 0.05 ? 0 : Math.max(1, 3 - Math.floor(t));
      const pattern = digits[count];
      segments.forEach((segment, i) => {
        segment.material = pattern[i] === '1' ? lit : dim;
      });
      lit.color.set(count === 0 ? 0x4dff88 : count === 1 ? 0xff5a47 : 0xffc233);

      puffs.forEach((update) => update(t));
      for (const { cloud, x, dir } of drifting) cloud.position.x = x + dir * 0.06 * t;

      // Camera: a slow push-in during the count, then it rides up with the rocket
      const follow = smooth(LIFTOFF, LIFTOFF + 2.2, t);
      const azimuth = 0.42 + 0.26 * smooth(0, DURATION, t);
      const distance = 10.6 - 0.9 * smooth(0, LIFTOFF, t) + 4.2 * follow;
      const lookY = 1.95 + h + 0.3 * follow;
      const lift = 0.75 - 2.4 * follow + 5.2 * smooth(6.6, 9.4, t); // below, then above the cloud sea
      const shake = rumble * 0.045;
      camera.position.set(
        Math.sin(azimuth) * distance + Math.sin(t * 53) * shake,
        Math.max(1.2, lookY + lift) + Math.cos(t * 67) * shake,
        Math.cos(azimuth) * distance,
      );
      camera.lookAt(0, lookY, 0);

      const climb = clamp01(h / 58);
      if (climb < 0.5) sky.lerpColors(skyLow, skyMid, climb * 2);
      else sky.lerpColors(skyMid, skyHigh, (climb - 0.5) * 2);
      scene.fog.color.copy(sky);
      starMaterial.opacity = smooth(0.6, 1, climb);
      stars.position.copy(camera.position);
    });
  },
};
