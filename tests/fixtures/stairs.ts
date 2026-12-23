import * as THREE from 'three';

const STEPS = 11;
const RISE = 0.24;
const RUN = 0.48;
const TOP = (STEPS + 1) * RISE;
const FOOT = STEPS * RUN;
const END = 8.8;
const HALF_WIDTH = 0.6;
const R = 0.1;
const TILT = THREE.MathUtils.degToRad(18);

const COLORS = [
  0xff3b4e, 0xff8a1f, 0xffd21f, 0x8edb2f, 0x1fc46b,
  0x19c9d6, 0x2f86ff, 0x6a55f0, 0xc44be0, 0xff5fa8,
];

// Camera keys: [time, target x, target y, distance]
const KEYS: ReadonlyArray<readonly [number, number, number, number]> = [
  [0, -0.05, 2.95, 4.3],
  [1.2, 0.8, 2.55, 5.3],
  [2.6, 2.5, 1.7, 6.7],
  [4.2, 4.5, 1.05, 7.4],
  [6, 5.9, 0.8, 7.2],
  [9, 6.3, 0.65, 6.6],
];

// Cubic Hermite through the keys, so the camera never stops and restarts.
function sample(time: number, column: 1 | 2 | 3): number {
  const last = KEYS.length - 1;
  const t = THREE.MathUtils.clamp(time, KEYS[0][0], KEYS[last][0]);
  let i = 0;
  while (i < last - 1 && t > KEYS[i + 1][0]) i++;
  const slope = (k: number) => {
    if (k === 0 || k === last) return 0;
    return (KEYS[k + 1][column] - KEYS[k - 1][column]) / (KEYS[k + 1][0] - KEYS[k - 1][0]);
  };
  const span = KEYS[i + 1][0] - KEYS[i][0];
  const u = (t - KEYS[i][0]) / span;
  const u2 = u * u;
  const u3 = u2 * u;
  return (
    (2 * u3 - 3 * u2 + 1) * KEYS[i][column] +
    (u3 - 2 * u2 + u) * span * slope(i) +
    (-2 * u3 + 3 * u2) * KEYS[i + 1][column] +
    (u3 - u2) * span * slope(i + 1)
  );
}

// A sphere with a cream band, so that rolling and spin are visible.
function ballGeometry(color: number): THREE.BufferGeometry {
  const geometry = new THREE.SphereGeometry(R, 32, 24);
  const base = new THREE.Color(color);
  const band = new THREE.Color(0xfff4dc);
  const position = geometry.getAttribute('position');
  const colors: number[] = [];
  for (let i = 0; i < position.count; i++) {
    const c = Math.abs(position.getY(i)) < R * 0.17 ? band : base;
    colors.push(c.r, c.g, c.b);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geometry;
}

export default {
  id: 'bucket-of-balls',
  title: 'A bucket of rubber balls on the stairs',
  prompt:
    'Twenty colorful rubber balls pour out of a tipped bucket and bounce down a staircase. The camera looks at the stairs from the side and follows the balls down.',
  duration: 9,
  fps: 30,
  aspect: 16 / 9,
  build({ scene, camera, body, tag, onFrame }: any) {
    scene.background = new THREE.Color(0x17323f);

    const material = (color: number, roughness = 0.7) =>
      new THREE.MeshStandardMaterial({ color, roughness });

    const box = (
      name: string,
      size: [number, number, number],
      at: [number, number, number],
      mat: THREE.Material,
    ) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), mat);
      mesh.name = name;
      mesh.position.set(...at);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      scene.add(mesh);
      return mesh;
    };

    const fixed = (mesh: THREE.Mesh, restitution = 0.62, friction = 0.5) => {
      body(mesh, { type: 'fixed', restitution, friction });
      return mesh;
    };

    // ---------- staircase ----------
    const oak = material(0xd9a86c, 0.6);
    const oakDark = material(0xc99559, 0.6);
    const trim = material(0xf6e3bd, 0.45);
    const depth = HALF_WIDTH * 2;

    const flight = (name: string, x0: number, x1: number, height: number, mat: THREE.Material) => {
      fixed(box(name, [x1 - x0, height, depth], [(x0 + x1) / 2, height / 2, 0], mat));
      box(`${name}-nosing`, [x1 - x0, 0.05, 0.012], [(x0 + x1) / 2, height - 0.025, HALF_WIDTH + 0.007], trim);
    };

    flight('landing', -2.6, 0, TOP, oak);
    for (let i = 1; i <= STEPS; i++) {
      flight(`step-${i}`, (i - 1) * RUN, i * RUN, TOP - i * RISE, i % 2 ? oakDark : oak);
    }

    fixed(box('bottom-floor', [END - FOOT, 0.2, depth], [(FOOT + END) / 2, -0.1, 0], material(0x9c6f48)), 0.55, 0.6);
    fixed(box('end-curb', [0.16, 0.5, depth], [END + 0.08, 0.25, 0], material(0xe2654a, 0.5)), 0.4);
    box('ground', [24, 0.1, 6], [3, -0.26, 0], material(0x24424d, 0.95));
    fixed(box('back-wall', [20, 9, 0.2], [3, 3.9, -HALF_WIDTH - 0.1], material(0x2b5866, 0.95)), 0.4, 0.2);

    // Unseen front barrier that keeps the balls on the stairs.
    const unseen = new THREE.MeshBasicMaterial({ visible: false });
    const barrier = (name: string, length: number, x: number, y: number, angle: number) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(length, 2, 0.1), unseen);
      mesh.name = name;
      mesh.position.set(x, y, HALF_WIDTH + 0.07);
      mesh.rotation.z = angle;
      scene.add(mesh);
      tag(mesh, { allow: ['floating'] });
      body(mesh, { type: 'fixed', restitution: 0.3, friction: 0.05 });
    };
    barrier('barrier-top', 2.7, -1.3, TOP + 0.8, 0);
    barrier('barrier-slope', Math.hypot(FOOT, TOP), FOOT / 2, TOP / 2 + 0.7, -Math.atan2(TOP, FOOT));
    barrier('barrier-bottom', END - FOOT + 0.2, (FOOT + END) / 2, 0.9, 0);

    // ---------- tipped bucket ----------
    const LENGTH = 0.8;
    const R0 = 0.3;
    const R1 = 0.36;
    const axis = new THREE.Vector3(Math.cos(TILT), -Math.sin(TILT), 0);
    const up = new THREE.Vector3(Math.sin(TILT), Math.cos(TILT), 0);
    const side = new THREE.Vector3(0, 0, 1);
    const mouth = new THREE.Vector3(-0.2, TOP + 0.42, 0);
    const base = mouth.clone().addScaledVector(axis, -LENGTH);

    const radial = (angle: number) =>
      up.clone().multiplyScalar(-Math.cos(angle)).addScaledVector(side, Math.sin(angle));

    const plastic = new THREE.MeshStandardMaterial({
      color: 0x55b8ff,
      roughness: 0.25,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    const SLATS = 18;
    for (let i = 0; i < SLATS; i++) {
      const out = radial((i / SLATS) * Math.PI * 2);
      const from = base.clone().addScaledVector(out, R0);
      const to = mouth.clone().addScaledVector(out, R1);
      const along = to.clone().sub(from);
      const length = along.length();
      along.normalize();
      const normal = out.clone().addScaledVector(along, -out.dot(along)).normalize();
      const across = along.clone().cross(normal);
      const slat = new THREE.Mesh(new THREE.BoxGeometry(length, 0.03, 0.12), plastic);
      slat.name = `bucket-slat-${i + 1}`;
      slat.position.copy(from).add(to).multiplyScalar(0.5);
      slat.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(along, normal, across));
      scene.add(slat);
      tag(slat, { allow: ['floating'] });
      body(slat, { type: 'fixed', restitution: 0.2, friction: 0.25 });
    }

    const lid = new THREE.Mesh(new THREE.CylinderGeometry(R0 + 0.015, R0 + 0.015, 0.04, 32), material(0x2a78c2, 0.35));
    lid.name = 'bucket-base';
    lid.position.copy(base).addScaledVector(axis, -0.02);
    lid.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis);
    lid.castShadow = true;
    scene.add(lid);
    tag(lid, { allow: ['floating'] });
    body(lid, { type: 'fixed', restitution: 0.2, friction: 0.3 });

    const rimMaterial = material(0x1f6fbd, 0.3);
    const ring = (name: string, radius: number, centre: THREE.Vector3) => {
      const mesh = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.02, 12, 48), rimMaterial);
      mesh.name = name;
      mesh.position.copy(centre);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), axis);
      mesh.castShadow = true;
      scene.add(mesh);
      tag(mesh, { allow: ['floating'] });
    };
    ring('bucket-rim', R1 + 0.012, mouth);
    ring('bucket-foot', R0 + 0.008, base);

    // Wire handle that has flopped back behind the bucket.
    const hingeRadius = (R0 + R1) / 2 + 0.03;
    const hinge = base.clone().addScaledVector(axis, LENGTH * 0.6);
    const handle = new THREE.Mesh(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3([
          hinge.clone().addScaledVector(side, hingeRadius),
          hinge.clone().addScaledVector(up, 0.3).addScaledVector(side, 0.24),
          hinge.clone().addScaledVector(up, 0.44),
          hinge.clone().addScaledVector(up, 0.3).addScaledVector(side, -0.24),
          hinge.clone().addScaledVector(side, -hingeRadius),
        ]),
        48,
        0.012,
        8,
      ),
      material(0xdfe6ea, 0.25),
    );
    handle.name = 'bucket-handle';
    handle.castShadow = true;
    scene.add(handle);
    tag(handle, { allow: ['floating'] });

    fixed(box('bucket-block', [0.28, 0.26, 0.7], [-0.9, TOP + 0.13, 0], material(0xe2654a, 0.55)), 0.3);

    // ---------- twenty balls, four layers of five inside the bucket ----------
    for (let i = 0; i < 20; i++) {
      const layer = Math.floor(i / 5);
      const angle = ((i % 5) / 5 + (layer % 2) * 0.1) * Math.PI * 2;
      const ball = new THREE.Mesh(
        ballGeometry(COLORS[(i * 3) % COLORS.length]),
        new THREE.MeshPhysicalMaterial({
          vertexColors: true,
          roughness: 0.38,
          clearcoat: 0.6,
          clearcoatRoughness: 0.25,
        }),
      );
      ball.name = `ball-${i + 1}`;
      ball.position
        .copy(base)
        .addScaledVector(axis, 0.12 + layer * 0.21)
        .addScaledVector(radial(angle), 0.174);
      ball.rotation.set(i * 1.3, i * 0.7, i * 2.1);
      ball.castShadow = true;
      ball.receiveShadow = true;
      scene.add(ball);
      body(ball, {
        type: 'dynamic',
        mass: 0.12,
        friction: 0.45,
        restitution: 0.74,
        angularDamping: 0.6,
        // Small spread so the stream fans out instead of moving as one clump.
        velocity: [0.15 + layer * 0.12, 0, ((i % 5) - 2) * 0.05],
      });
      tag(ball, { subject: true });
    }

    // ---------- light ----------
    scene.add(new THREE.HemisphereLight(0xdcefff, 0x4a3426, 1.25));

    const sun = new THREE.DirectionalLight(0xfff0d8, 2.4);
    sun.position.set(0.5, 8, 6);
    sun.target.position.set(3.2, 1, 0);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 5, bottom: -5, near: 1, far: 22 });
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.02;
    scene.add(sun, sun.target);

    const rim = new THREE.DirectionalLight(0x8fc6ff, 0.8);
    rim.position.set(8, 4, 3);
    scene.add(rim);

    // ---------- camera ----------
    camera.fov = 35;
    camera.updateProjectionMatrix();
    const frame = (time: number) => {
      const x = sample(time, 1);
      const y = sample(time, 2);
      const distance = sample(time, 3);
      camera.position.set(x - 0.35, y + distance * 0.17, distance);
      camera.lookAt(x, y, 0);
    };
    frame(0);
    onFrame(frame);
  },
};
