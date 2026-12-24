import * as THREE from 'three';

// The API has no joints, so the pendulum bob is a fixed body whose pose is
// set in onFrame from the pendulum equation of motion.
const PIVOT = new THREE.Vector3(-0.9, 3.4, 0);
const ROD_LENGTH = 2;
const SWING = 0.6; // release angle in radians
const OMEGA = Math.sqrt(9.81 / ROD_LENGTH);
const ORBIT_RADIUS = 4.5;
const ORBIT_HEIGHT = 2;
const DURATION = 4;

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
      new THREE.BoxGeometry(0.8, 1, 0.8),
      new THREE.MeshStandardMaterial({ color: 0x8c8f96 }),
    );
    pedestal.name = 'pedestal';
    pedestal.position.y = 0.5;
    pedestal.castShadow = true;
    pedestal.receiveShadow = true;
    scene.add(pedestal);
    body(pedestal, { type: 'fixed' });

    const can = new THREE.Mesh(
      new THREE.CylinderGeometry(0.1, 0.1, 0.4, 24),
      new THREE.MeshStandardMaterial({ color: 0xb8c0c8, metalness: 0.8, roughness: 0.3 }),
    );
    can.name = 'can';
    can.position.set(0, 1.2, 0);
    can.castShadow = true;
    scene.add(can);
    body(can, { type: 'dynamic', mass: 0.4, friction: 0.5 });
    tag(can, { subject: true });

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
      new THREE.SphereGeometry(0.22, 32, 24),
      new THREE.MeshStandardMaterial({ color: 0xa8432f }),
    );
    bob.name = 'pendulum-bob';
    bob.castShadow = true;
    scene.add(bob);

    const up = new THREE.Vector3(0, 1, 0);
    const dir = new THREE.Vector3();
    const place = (time: number) => {
      const theta = -SWING * Math.cos(OMEGA * time);
      dir.set(Math.sin(theta), -Math.cos(theta), 0);
      bob.position.copy(PIVOT).addScaledVector(dir, ROD_LENGTH);
      rod.position.copy(PIVOT).addScaledVector(dir, ROD_LENGTH / 2);
      rod.quaternion.setFromUnitVectors(up, dir);
    };

    place(0);
    body(bob, { type: 'fixed' });
    tag(bob, { allow: ['floating'] });

    const target = new THREE.Vector3(0, 1, 0);
    onFrame((time) => {
      place(time);

      const t = THREE.MathUtils.clamp(time / DURATION, 0, 1);
      const angle = -Math.PI / 4 + (Math.PI / 2) * t;
      camera.position.set(
        ORBIT_RADIUS * Math.sin(angle),
        ORBIT_HEIGHT,
        ORBIT_RADIUS * Math.cos(angle),
      );
      camera.lookAt(target);
    });
  },
};
