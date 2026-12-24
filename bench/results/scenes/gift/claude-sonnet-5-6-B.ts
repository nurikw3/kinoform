import * as THREE from 'three';

const G = 9.81;
const OPEN = 1.2; // lid launch
const POP = OPEN + 0.15; // ball launch

const LID_REST = 0.77;
const LID_GROUND = 0.09;
const LID_VY = 5;
const LID_FLIGHT = (LID_VY + Math.sqrt(LID_VY ** 2 + 2 * G * (LID_REST - LID_GROUND))) / G;

const RADIUS = 0.28;
const BALL_START = 0.05 + RADIUS;
const BALL_VY = 5.6;
const BALL_FLIGHT = (BALL_VY + Math.sqrt(BALL_VY ** 2 + 2 * G * (BALL_START - RADIUS))) / G;
const BALL_DIR = new THREE.Vector3(1.5, 0, 0.5).normalize();
const BALL_SPEED = Math.hypot(1.5, 0.5) / BALL_FLIGHT;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (v: number) => {
  const u = clamp01(v);
  return u * u * (3 - 2 * u);
};

function ballState(s: number) {
  if (s <= 0) return { y: BALL_START, distance: 0 };
  if (s <= BALL_FLIGHT) {
    return { y: BALL_START + BALL_VY * s - (G / 2) * s * s, distance: BALL_SPEED * s };
  }
  let rest = s - BALL_FLIGHT;
  let distance = BALL_SPEED * BALL_FLIGHT;
  for (const [vy, factor] of [[2.8, 0.55], [1.5, 0.4], [0.7, 0.3]]) {
    const span = (2 * vy) / G;
    const speed = BALL_SPEED * factor;
    if (rest <= span) {
      return { y: RADIUS + vy * rest - (G / 2) * rest * rest, distance: distance + speed * rest };
    }
    rest -= span;
    distance += speed * span;
  }
  const tau = 0.8;
  distance += BALL_SPEED * 0.3 * tau * (1 - Math.exp(-rest / tau));
  return { y: RADIUS, distance };
}

export default {
  id: 'gift-box-pop',
  title: 'A gift box pops open',
  prompt: 'A gift box opens: the lid flies off and a ball pops out. The camera circles around the box.',
  duration: 6,
  fps: 30,
  aspect: 16 / 9,
  build({ scene, camera, body, tag, onFrame }) {
    scene.background = new THREE.Color(0x1f2a44);
    camera.fov = 42;
    camera.updateProjectionMatrix();

    const sun = new THREE.DirectionalLight(0xfff1dc, 2.4);
    sun.position.set(3, 6, 4);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -5;
    sun.shadow.camera.right = 5;
    sun.shadow.camera.top = 5;
    sun.shadow.camera.bottom = -5;
    sun.shadow.normalBias = 0.02;
    scene.add(sun, new THREE.HemisphereLight(0xdfe8ff, 0x6b4a3a, 1.1));

    const material = (color: number, roughness = 0.6) =>
      new THREE.MeshStandardMaterial({ color, roughness });
    const paper = material(0xc8283c);
    const ribbon = material(0xf4c34a, 0.35);

    const block = (
      w: number, h: number, d: number,
      mat: THREE.Material,
      x: number, y: number, z: number,
    ) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      return mesh;
    };

    const floor = block(14, 0.2, 14, material(0xe9e2d4, 0.9), 0, -0.1, 0);
    floor.name = 'floor';
    scene.add(floor);
    body(floor, { type: 'fixed' });

    const bottom = block(1, 0.05, 1, paper, 0, 0.025, 0);
    bottom.name = 'box bottom';
    const front = block(1, 0.75, 0.05, paper, 0, 0.425, 0.475);
    front.name = 'box front';
    const back = block(1, 0.75, 0.05, paper, 0, 0.425, -0.475);
    back.name = 'box back';
    const right = block(0.05, 0.75, 0.9, paper, 0.475, 0.425, 0);
    right.name = 'box right';
    const left = block(0.05, 0.75, 0.9, paper, -0.475, 0.425, 0);
    left.name = 'box left';

    front.add(block(0.16, 0.75, 0.01, ribbon, 0, 0, 0.03));
    back.add(block(0.16, 0.75, 0.01, ribbon, 0, 0, -0.03));
    right.add(block(0.01, 0.75, 0.16, ribbon, 0.03, 0, 0));
    left.add(block(0.01, 0.75, 0.16, ribbon, -0.03, 0, 0));

    for (const part of [bottom, front, back, right, left]) {
      scene.add(part);
      body(part, { type: 'fixed' });
    }
    tag(front, { subject: true, allow: ['occluded'] });
    tag(back, { allow: ['occluded'] });

    const lid = new THREE.Group();
    lid.name = 'lid';
    lid.add(
      block(1.1, 0.06, 1.1, paper, 0, 0.06, 0),
      block(1.1, 0.12, 0.04, paper, 0, -0.03, 0.53),
      block(1.1, 0.12, 0.04, paper, 0, -0.03, -0.53),
      block(0.04, 0.12, 1.02, paper, 0.53, -0.03, 0),
      block(0.04, 0.12, 1.02, paper, -0.53, -0.03, 0),
      block(0.16, 0.012, 1.11, ribbon, 0, 0.096, 0),
      block(1.11, 0.012, 0.16, ribbon, 0, 0.097, 0),
    );
    for (const side of [-1, 1]) {
      const loop = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.04, 12, 32), ribbon);
      loop.position.set(side * 0.13, 0.19, 0);
      loop.rotation.y = side * 0.25;
      loop.rotation.z = -side * 0.35;
      loop.scale.y = 0.7;
      loop.castShadow = true;
      lid.add(loop);
    }
    scene.add(lid);
    tag(lid, { subject: true, allow: ['floating'] });

    const ball = new THREE.Mesh(new THREE.SphereGeometry(RADIUS, 48, 32), material(0x2fb6c9, 0.3));
    ball.name = 'ball';
    ball.castShadow = true;
    ball.receiveShadow = true;
    const stripe = new THREE.Mesh(new THREE.TorusGeometry(RADIUS, 0.022, 12, 64), material(0xffffff, 0.3));
    ball.add(stripe);
    const stripe2 = stripe.clone();
    stripe2.rotation.x = Math.PI / 2;
    ball.add(stripe2);
    scene.add(ball);
    tag(ball, {
      subject: { from: POP + 0.3, to: 6 },
      allow: ['floating', { rule: 'occluded', from: 0, to: POP + 0.6 }],
    });

    const rollAxis = new THREE.Vector3(BALL_DIR.z, 0, -BALL_DIR.x);

    onFrame((time) => {
      const t = time - OPEN;
      if (t <= 0) {
        // Rattle grows stronger just before the lid bursts off.
        const strength = smooth((time - 0.3) / 0.9);
        const wave = Math.sin(time * 34);
        lid.position.set(0, LID_REST + 0.06 * strength * Math.abs(wave), 0);
        lid.rotation.set(0, 0, 0.05 * strength * wave);
      } else {
        const air = Math.min(t, LID_FLIGHT);
        const after = Math.max(0, t - LID_FLIGHT);
        const hop = Math.max(0, 1 * after - (G / 2) * after * after);
        const slide = 0.2 * (1 - Math.exp(-after / 0.2));
        lid.position.set(
          -1.9 * (air / LID_FLIGHT) - slide,
          after > 0 ? LID_GROUND + hop : LID_REST + LID_VY * air - (G / 2) * air * air,
          -0.35 * (air / LID_FLIGHT),
        );
        lid.rotation.set(0, 0, Math.PI * 2 * smooth(air / (LID_FLIGHT * 0.85)));
      }

      const state = ballState(time - POP);
      ball.position.set(BALL_DIR.x * state.distance, state.y, BALL_DIR.z * state.distance);
      ball.quaternion.setFromAxisAngle(rollAxis, state.distance / RADIUS);

      const angle = 0.3 + (time / 6) * Math.PI * 1.5;
      const radius = 6.4 - 0.4 * smooth(time / OPEN) + 0.6 * smooth(t / 1.2);
      camera.position.set(Math.sin(angle) * radius, 3.1, Math.cos(angle) * radius);
      camera.lookAt(0, 0.7, 0);
    });
  },
};
