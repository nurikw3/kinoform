import * as THREE from 'three';

const DURATION = 5;
const G = 9.81;

const PEDESTAL_TOP = 1;
const CAN_R = 0.09;
const CAN_HALF = 0.12;
const BOB_R = 0.14;
const LENGTH = 1.6;
const HIT_Y = 1.17;
const PIVOT = new THREE.Vector3(-(BOB_R + CAN_R), HIT_Y + LENGTH, 0);
const RELEASE_TIME = 0.6;
const RELEASE_ANGLE = -Math.PI / 3;

// Pendulum angle is integrated once, so any frame can be looked up in any order.
const STEP = 1 / 2000;
const angles: number[] = [];
let impactTime = DURATION;
{
  let angle = RELEASE_ANGLE;
  let speed = 0;
  let hit = false;
  for (let i = 0; i <= DURATION / STEP + 1; i++) {
    const t = i * STEP;
    angles.push(angle);
    if (t < RELEASE_TIME) continue;
    speed -= (G / LENGTH) * Math.sin(angle) * STEP;
    speed *= 1 - 0.04 * STEP;
    angle += speed * STEP;
    if (!hit && angle >= 0) {
      hit = true;
      impactTime = t;
      speed *= 0.885; // momentum given to the can
    }
  }
}

function pendulumAngle(time: number): number {
  const x = THREE.MathUtils.clamp(time / STEP, 0, angles.length - 2);
  const i = Math.floor(x);
  return THREE.MathUtils.lerp(angles[i], angles[i + 1], x - i);
}

const START_Y = PEDESTAL_TOP + CAN_HALF;
const VX = 4;
const VY = 1;
const FLIGHT = (VY + Math.sqrt(VY * VY + 2 * G * (START_Y - CAN_R))) / G;
const LAND_X = VX * FLIGHT;
const BOUNCE_VY = 1;
const BOUNCE_VX = 2;
const BOUNCE = (2 * BOUNCE_VY) / G;
const SLIDE_V = 1.4;
const SLIDE_A = 3;
const SLIDE = SLIDE_V / SLIDE_A;
const FINAL_TUMBLE = 1.5 * Math.PI;

function canState(time: number) {
  const t = time - impactTime;
  if (t <= 0) return { x: 0, y: START_Y, tumble: 0, yaw: 0 };
  if (t < FLIGHT) {
    const tumble = (FINAL_TUMBLE * t) / FLIGHT;
    const support = CAN_HALF * Math.abs(Math.cos(tumble)) + CAN_R * Math.abs(Math.sin(tumble));
    const y = START_Y + VY * t - (G / 2) * t * t;
    return { x: VX * t, y: t > FLIGHT / 2 ? Math.max(y, support) : y, tumble, yaw: 0 };
  }
  const ground = t - FLIGHT;
  const yawProgress = Math.min(ground / (BOUNCE + SLIDE), 1);
  const yaw = 0.8 * (1 - (1 - yawProgress) ** 2);
  if (ground < BOUNCE) {
    return {
      x: LAND_X + BOUNCE_VX * ground,
      y: CAN_R + BOUNCE_VY * ground - (G / 2) * ground * ground,
      tumble: FINAL_TUMBLE,
      yaw,
    };
  }
  const s = Math.min(ground - BOUNCE, SLIDE);
  return {
    x: LAND_X + BOUNCE_VX * BOUNCE + SLIDE_V * s - (SLIDE_A / 2) * s * s,
    y: CAN_R,
    tumble: FINAL_TUMBLE,
    yaw,
  };
}

export default {
  id: 'pendulum-can',
  title: 'A pendulum knocks a tin can off a pedestal',
  prompt: 'A pendulum swings and knocks a tin can off a pedestal. The camera slowly orbits a quarter turn around the pedestal.',
  duration: DURATION,
  fps: 30,
  aspect: 16 / 9,
  build({ scene, camera, body, tag, onFrame }: any) {
    scene.background = new THREE.Color(0xd9d3c7);

    const sun = new THREE.DirectionalLight(0xfff1dc, 2.4);
    sun.position.set(3, 6, 4);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 0.5, far: 16 });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.bias = -0.0003;
    sun.shadow.normalBias = 0.02;
    scene.add(sun, new THREE.HemisphereLight(0xdfe8ff, 0x8a7560, 1.1));

    const material = (color: number, roughness = 0.7, metalness = 0) =>
      new THREE.MeshStandardMaterial({ color, roughness, metalness });
    const mesh = (name: string, geometry: THREE.BufferGeometry, mat: THREE.Material) => {
      const m = new THREE.Mesh(geometry, mat);
      m.name = name;
      m.castShadow = true;
      m.receiveShadow = true;
      return m;
    };

    const floor = mesh('floor', new THREE.BoxGeometry(30, 0.2, 30), material(0xa89a84, 0.95));
    floor.position.y = -0.1;
    scene.add(floor);
    body(floor, { type: 'fixed' });

    const pedestal = mesh('pedestal', new THREE.CylinderGeometry(0.28, 0.28, PEDESTAL_TOP, 48), material(0xece7dc, 0.6));
    pedestal.position.y = PEDESTAL_TOP / 2;
    scene.add(pedestal);
    body(pedestal, { type: 'fixed' });
    tag(pedestal, { subject: true });

    // The stand reaches in from behind, so it never blocks the orbiting camera.
    const wood = material(0x6b4a30, 0.8);
    const postZ = -1.3;
    const beamY = PIVOT.y + 0.06;
    const post = mesh('gallows post', new THREE.BoxGeometry(0.14, beamY + 0.06, 0.14), wood);
    post.position.set(PIVOT.x, (beamY + 0.06) / 2, postZ);
    const beam = mesh('gallows beam', new THREE.BoxGeometry(0.12, 0.12, -postZ + 0.02), wood);
    beam.position.set(PIVOT.x, beamY, (postZ + 0.02) / 2);
    const foot = mesh('gallows foot', new THREE.BoxGeometry(0.7, 0.1, 0.7), wood);
    foot.position.set(PIVOT.x, 0.05, postZ);
    scene.add(post, beam, foot);
    for (const part of [post, beam, foot]) {
      body(part, { type: 'fixed' });
      tag(part, { allow: ['floating'] });
    }

    const pendulum = new THREE.Group();
    pendulum.name = 'pendulum';
    pendulum.position.copy(PIVOT);
    const cord = mesh('pendulum cord', new THREE.CylinderGeometry(0.012, 0.012, LENGTH - BOB_R, 8), material(0x2b2b2b));
    cord.position.y = -(LENGTH - BOB_R) / 2;
    const bob = mesh('pendulum bob', new THREE.SphereGeometry(BOB_R, 40, 24), material(0xb08a3e, 0.3, 0.7));
    bob.position.y = -LENGTH;
    pendulum.add(cord, bob);
    scene.add(pendulum);
    tag(pendulum, { allow: ['floating'] });
    tag(bob, { subject: true, allow: ['floating'] });

    const tin = material(0xc4c9cc, 0.3, 0.75);
    const can = mesh('tin can', new THREE.CylinderGeometry(CAN_R - 0.004, CAN_R - 0.004, CAN_HALF * 2, 40), tin);
    const label = mesh(
      'can label',
      new THREE.CylinderGeometry(CAN_R - 0.002, CAN_R - 0.002, 0.14, 40, 1, true),
      material(0xc23b2e, 0.6),
    );
    const stripe = mesh(
      'can stripe',
      new THREE.CylinderGeometry(CAN_R - 0.001, CAN_R - 0.001, 0.035, 40, 1, true),
      material(0xf2e6c9, 0.6),
    );
    can.add(label, stripe);
    for (const side of [-1, 1]) {
      const rim = mesh('can rim', new THREE.TorusGeometry(CAN_R - 0.006, 0.006, 8, 40), tin);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = side * (CAN_HALF - 0.006);
      can.add(rim);
    }
    scene.add(can);
    tag(can, { subject: true, allow: ['floating'] });

    const up = new THREE.Vector3(0, 1, 0);
    const forward = new THREE.Vector3(0, 0, 1);
    const tumbleTurn = new THREE.Quaternion();

    camera.fov = 45;
    camera.updateProjectionMatrix();

    onFrame((time: number) => {
      pendulum.rotation.z = pendulumAngle(time);

      const state = canState(time);
      can.position.set(state.x, state.y, 0);
      can.quaternion.setFromAxisAngle(up, state.yaw);
      can.quaternion.multiply(tumbleTurn.setFromAxisAngle(forward, -state.tumble));

      const progress = THREE.MathUtils.smootherstep(time / DURATION, 0, 1) * 0.6 + (time / DURATION) * 0.4;
      const azimuth = THREE.MathUtils.degToRad(-25 + 90 * progress);
      camera.position.set(6.5 * Math.sin(azimuth), 2.3, 6.5 * Math.cos(azimuth));
      const follow = THREE.MathUtils.smoothstep(time, impactTime, impactTime + 1.2);
      camera.lookAt(THREE.MathUtils.lerp(-0.3, 0.8, follow), THREE.MathUtils.lerp(1.45, 1.1, follow), 0);
    });
  },
};
