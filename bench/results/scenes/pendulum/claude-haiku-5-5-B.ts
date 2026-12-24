import * as THREE from 'three';

// The API has no joints, and onFrame should not drive physics bodies, so the
// pendulum and the can are scripted from `time` alone. The bob has no collider.
// The can is launched at the moment the bob's surface reaches it.
const G = 9.81;
const PIVOT = new THREE.Vector3(-1.2, 3.1, 0);
const ROD_LENGTH = 2;
const BOB_RADIUS = 0.22;
const SWING = 0.6; // release angle in radians
const OMEGA = Math.sqrt(G / ROD_LENGTH);

const PEDESTAL_TOP = 1;
const CAN_RADIUS = 0.1;
const CAN_HEIGHT = 0.4;
const CAN_X = 0;
const CAN_REST_Y = PEDESTAL_TOP + CAN_HEIGHT / 2;
const CAN_LAND_Y = CAN_HEIGHT / 2; // the floor top is at y = 0

// Bob angle at which its surface first touches the can. The bob swings towards +x.
const CONTACT_ANGLE = Math.asin((CAN_X - CAN_RADIUS - BOB_RADIUS - PIVOT.x) / ROD_LENGTH);
const T_HIT = Math.acos(-CONTACT_ANGLE / SWING) / OMEGA;

// The can leaves at the bob's horizontal speed at contact, so it never passes through the bob.
// The vertical launch is hand-picked: it clears the pedestal edge, then lands on the floor.
const BOB_SPEED_X = 2 * Math.cos(CONTACT_ANGLE) * SWING * OMEGA * Math.sin(OMEGA * T_HIT);
const LAUNCH_VX = BOB_SPEED_X;
const LAUNCH_VY = 2.6;
const T_LAND = (LAUNCH_VY + Math.sqrt(LAUNCH_VY ** 2 + 2 * G * (CAN_REST_Y - CAN_LAND_Y))) / G;
const SLIDE_DECEL = 3.9; // floor friction, m/s^2
const SLIDE_TIME = LAUNCH_VX / SLIDE_DECEL;

const DURATION = 4;
const ORBIT_RADIUS = 4.5;
const ORBIT_HEIGHT = 2.4;
const TARGET = new THREE.Vector3(-0.4, 1.6, 0);

export default {
  id: 'pendulum-can',
  title: 'Pendulum knocks a can off a pedestal',
  prompt: 'A pendulum swings and knocks a tin can off a pedestal. The camera slowly orbits a quarter turn around the pedestal.',
  duration: DURATION,
  fps: 30,
  aspect: 16 / 9,
  build({ scene, camera, body, tag, onFrame }) {
    scene.background = new THREE.Color(0xe9eef2);
    const sun = new THREE.DirectionalLight(0xffffff, 2.5);
    sun.position.set(3, 6, 4);
    sun.castShadow = true;
    scene.add(sun, new THREE.AmbientLight(0xffffff, 0.6));

    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(10, 0.2, 10),
      new THREE.MeshStandardMaterial({ color: 0xd9d4c7 }),
    );
    floor.name = 'floor';
    floor.position.y = -0.1;
    floor.receiveShadow = true;
    scene.add(floor);
    body(floor, { type: 'fixed' });

    const pedestal = new THREE.Mesh(
      new THREE.BoxGeometry(0.8, PEDESTAL_TOP, 0.8),
      new THREE.MeshStandardMaterial({ color: 0x8c8f96 }),
    );
    pedestal.name = 'pedestal';
    pedestal.position.y = PEDESTAL_TOP / 2;
    pedestal.castShadow = true;
    pedestal.receiveShadow = true;
    scene.add(pedestal);
    body(pedestal, { type: 'fixed' });

    // The can is scripted, so it has no body. It rests on the pedestal until the bob hits it.
    // Both tags go in one call so the second does not replace the first.
    const can = new THREE.Mesh(
      new THREE.CylinderGeometry(CAN_RADIUS, CAN_RADIUS, CAN_HEIGHT, 24),
      new THREE.MeshStandardMaterial({ color: 0xb8c0c8, metalness: 0.8, roughness: 0.3 }),
    );
    can.name = 'can';
    can.castShadow = true;
    scene.add(can);
    tag(can, { subject: true, allow: ['floating'] });

    const pivot = new THREE.Mesh(
      new THREE.SphereGeometry(0.06, 16, 12),
      new THREE.MeshStandardMaterial({ color: 0x333333 }),
    );
    pivot.name = 'pendulum-pivot';
    pivot.position.copy(PIVOT);
    scene.add(pivot);
    tag(pivot, { allow: ['floating'] });

    const rod = new THREE.Mesh(
      new THREE.CylinderGeometry(0.015, 0.015, ROD_LENGTH, 8),
      new THREE.MeshStandardMaterial({ color: 0x333333 }),
    );
    rod.name = 'pendulum-rod';
    rod.castShadow = true;
    scene.add(rod);
    tag(rod, { allow: ['floating'] });

    const bob = new THREE.Mesh(
      new THREE.SphereGeometry(BOB_RADIUS, 32, 24),
      new THREE.MeshStandardMaterial({ color: 0xa8432f }),
    );
    bob.name = 'pendulum-bob';
    bob.castShadow = true;
    scene.add(bob);
    tag(bob, { allow: ['floating'] });

    const up = new THREE.Vector3(0, 1, 0);
    const dir = new THREE.Vector3();
    const place = (time: number) => {
      const theta = -SWING * Math.cos(OMEGA * time);
      dir.set(Math.sin(theta), -Math.cos(theta), 0);
      bob.position.copy(PIVOT).addScaledVector(dir, ROD_LENGTH);
      rod.position.copy(PIVOT).addScaledVector(dir, ROD_LENGTH / 2);
      rod.quaternion.setFromUnitVectors(up, dir);
    };

    // Rest on the pedestal, then fly after the hit, then slide to a stop on the floor.
    const canPosition = (time: number, out: THREE.Vector3) => {
      const s = time - T_HIT;
      if (s <= 0) return out.set(CAN_X, CAN_REST_Y, 0);
      if (s < T_LAND) {
        return out.set(
          CAN_X + LAUNCH_VX * s,
          CAN_REST_Y + LAUNCH_VY * s - 0.5 * G * s * s,
          0,
        );
      }
      const slide = THREE.MathUtils.clamp(s - T_LAND, 0, SLIDE_TIME);
      const dist = LAUNCH_VX * slide - 0.5 * SLIDE_DECEL * slide * slide;
      return out.set(CAN_X + LAUNCH_VX * T_LAND + dist, CAN_LAND_Y, 0);
    };

    place(0);
    canPosition(0, can.position);

    onFrame((time) => {
      place(time);
      canPosition(time, can.position);

      const t = THREE.MathUtils.clamp(time / DURATION, 0, 1);
      const angle = -Math.PI / 4 + (Math.PI / 2) * t;
      camera.position.set(
        ORBIT_RADIUS * Math.sin(angle),
        ORBIT_HEIGHT,
        ORBIT_RADIUS * Math.cos(angle),
      );
      camera.lookAt(TARGET);
    });
  },
};
