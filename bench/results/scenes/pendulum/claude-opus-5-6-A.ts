import * as THREE from 'three';

const DURATION = 6;

// Pendulum
const PIVOT_Y = 2.75;
const ROD_LENGTH = 1.7;
const BOB_RADIUS = 0.13;
const AXLE_RADIUS = 0.025;
const START_ANGLE = THREE.MathUtils.degToRad(40);

// Pedestal and can
const PEDESTAL_TOP = 0.9;
const CAN_HEIGHT = 0.28;

// Camera orbit
const ORBIT_RADIUS = 6;
const ORBIT_START = -Math.PI / 4;

export default {
  id: 'pendulum-tin-can',
  title: 'A pendulum knocks a tin can off a pedestal',
  prompt:
    'A pendulum swings and knocks a tin can off a pedestal. The camera slowly orbits a quarter turn around the pedestal.',
  duration: DURATION,
  fps: 30,
  aspect: 16 / 9,
  build({ scene, camera, body, tag, onFrame }) {
    const backdrop = new THREE.Color(0xe9dfd0);
    scene.background = backdrop;
    scene.fog = new THREE.Fog(backdrop, 10, 22);

    // ---------- Lights ----------
    const sun = new THREE.DirectionalLight(0xfff1dc, 2.8);
    sun.name = 'sun';
    sun.position.set(2.5, 6, 4.5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -4.5;
    sun.shadow.camera.right = 4.5;
    sun.shadow.camera.top = 4.5;
    sun.shadow.camera.bottom = -4.5;
    sun.shadow.camera.near = 0.5;
    sun.shadow.camera.far = 18;
    sun.shadow.bias = -0.0003;
    sun.shadow.normalBias = 0.02;
    const sky = new THREE.HemisphereLight(0xffffff, 0xb89f86, 1.3);
    sky.name = 'sky';
    scene.add(sun, sky);

    // ---------- Materials ----------
    const floorMaterial = new THREE.MeshStandardMaterial({ color: 0xd9c8b0, roughness: 0.95 });
    const stoneMaterial = new THREE.MeshStandardMaterial({ color: 0xf6f1e8, roughness: 0.8 });
    const standMaterial = new THREE.MeshStandardMaterial({ color: 0x2f4550, roughness: 0.55 });
    const brassMaterial = new THREE.MeshStandardMaterial({
      color: 0xd9a441,
      roughness: 0.35,
      metalness: 0.4,
    });
    const steelMaterial = new THREE.MeshStandardMaterial({
      color: 0xc3c9cd,
      roughness: 0.35,
      metalness: 0.45,
    });
    const labelMaterial = new THREE.MeshStandardMaterial({ color: 0xc8352b, roughness: 0.6 });
    const stripeMaterial = new THREE.MeshStandardMaterial({ color: 0xfff3dc, roughness: 0.6 });

    const part = (
      name: string,
      geometry: THREE.BufferGeometry,
      material: THREE.Material,
      parent?: THREE.Object3D,
    ) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = name;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      if (parent) parent.add(mesh);
      return mesh;
    };

    // ---------- Floor ----------
    const floor = part('floor', new THREE.BoxGeometry(50, 0.2, 50), floorMaterial);
    floor.castShadow = false;
    floor.position.y = -0.1;
    scene.add(floor);
    body(floor, { type: 'fixed', friction: 0.8 });

    // ---------- Pedestal ----------
    const columnHeight = PEDESTAL_TOP - 0.18;
    const columnY = 0.1 + columnHeight / 2;
    const pedestal = part(
      'pedestal',
      new THREE.BoxGeometry(0.32, columnHeight, 0.32),
      stoneMaterial,
    );
    pedestal.position.y = columnY;
    const pedestalBase = part(
      'pedestal-base',
      new THREE.BoxGeometry(0.5, 0.1, 0.5),
      stoneMaterial,
      pedestal,
    );
    pedestalBase.position.y = 0.05 - columnY;
    const pedestalCap = part(
      'pedestal-cap',
      new THREE.BoxGeometry(0.42, 0.08, 0.42),
      stoneMaterial,
      pedestal,
    );
    pedestalCap.position.y = PEDESTAL_TOP - 0.04 - columnY;
    scene.add(pedestal);
    body(pedestal, { type: 'fixed', friction: 0.5 });

    // ---------- Stand: one post behind the pedestal, an arm and two V cradles ----------
    const postHeight = PIVOT_Y + 0.22;
    const postY = postHeight / 2;
    const postZ = -0.9;
    const stand = part('stand', new THREE.BoxGeometry(0.1, postHeight, 0.1), standMaterial);
    stand.position.set(0, postY, postZ);

    // Places a part of the stand using world coordinates.
    const addToStand = (
      name: string,
      size: [number, number, number],
      position: [number, number, number],
      angle = 0,
    ) => {
      const mesh = part(name, new THREE.BoxGeometry(...size), standMaterial, stand);
      mesh.position.set(position[0], position[1] - postY, position[2] - postZ);
      mesh.rotation.z = angle;
    };

    addToStand('stand-foot', [0.7, 0.06, 0.6], [0, 0.03, postZ]);
    addToStand('stand-arm', [0.1, 0.1, 1.07], [0, PIVOT_Y + 0.17, -0.315]);

    // The axle lies in the V, which holds it for any swing below 60 degrees.
    const cradleSlope = Math.PI / 3;
    const plateThickness = 0.03;
    const plateOffset = AXLE_RADIUS + plateThickness / 2 + 0.0005;
    for (const side of [-1, 1]) {
      const end = side < 0 ? 'back' : 'front';
      addToStand(`hanger-${end}`, [0.16, 0.24, 0.03], [0, PIVOT_Y + 0.02, side * 0.2]);
      for (const lean of [-1, 1]) {
        addToStand(
          `cradle-${end}-${lean < 0 ? 'left' : 'right'}`,
          [0.09, plateThickness, 0.125],
          [
            lean * plateOffset * Math.sin(cradleSlope),
            PIVOT_Y - plateOffset * Math.cos(cradleSlope),
            side * 0.1225,
          ],
          lean * cradleSlope,
        );
      }
    }
    scene.add(stand);
    body(stand, { type: 'fixed', friction: 0, restitution: 0 });

    // ---------- Pendulum: bob, rod and axle are one rigid body ----------
    const pendulum = part(
      'pendulum',
      new THREE.SphereGeometry(BOB_RADIUS, 48, 32),
      brassMaterial,
    );
    const rod = part(
      'pendulum-rod',
      new THREE.CylinderGeometry(0.014, 0.014, ROD_LENGTH, 16),
      steelMaterial,
      pendulum,
    );
    rod.position.y = ROD_LENGTH / 2;
    const axle = part(
      'pendulum-axle',
      new THREE.CylinderGeometry(AXLE_RADIUS, AXLE_RADIUS, 0.36, 32),
      steelMaterial,
      pendulum,
    );
    axle.position.y = ROD_LENGTH;
    axle.rotation.x = Math.PI / 2;

    // Pulled back to the left, released from rest at time 0.
    pendulum.rotation.z = -START_ANGLE;
    pendulum.position.set(
      -ROD_LENGTH * Math.sin(START_ANGLE),
      PIVOT_Y - ROD_LENGTH * Math.cos(START_ANGLE),
      0,
    );
    scene.add(pendulum);
    body(pendulum, {
      type: 'dynamic',
      mass: 4,
      friction: 0,
      restitution: 0,
      angularDamping: 0,
    });
    tag(pendulum, { subject: true });

    // ---------- Tin can ----------
    const can = part(
      'tin-can',
      new THREE.CylinderGeometry(0.082, 0.082, CAN_HEIGHT - 0.01, 48),
      steelMaterial,
    );
    for (const side of [-1, 1]) {
      const end = side < 0 ? 'bottom' : 'top';
      const rim = part(
        `can-rim-${end}`,
        new THREE.CylinderGeometry(0.085, 0.085, 0.012, 48),
        steelMaterial,
        can,
      );
      rim.position.y = side * (CAN_HEIGHT / 2 - 0.006);
    }
    part('can-label', new THREE.CylinderGeometry(0.083, 0.083, 0.2, 48), labelMaterial, can);
    part('can-stripe', new THREE.CylinderGeometry(0.084, 0.084, 0.06, 48), stripeMaterial, can);
    can.position.set(0, PEDESTAL_TOP + CAN_HEIGHT / 2, 0);
    scene.add(can);
    body(can, {
      type: 'dynamic',
      mass: 0.2,
      friction: 0.6,
      restitution: 0.2,
      angularDamping: 1.8,
    });
    tag(can, { subject: true });

    // ---------- Camera: a quarter turn around the pedestal ----------
    camera.fov = 42;
    camera.updateProjectionMatrix();

    onFrame((time) => {
      const progress = THREE.MathUtils.clamp(time / DURATION, 0, 1);
      const angle = ORBIT_START + (progress * Math.PI) / 2;
      camera.position.set(ORBIT_RADIUS * Math.sin(angle), 1.9, ORBIT_RADIUS * Math.cos(angle));
      camera.lookAt(0, 1.25, 0);
    });
  },
};
