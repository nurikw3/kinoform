import * as THREE from 'three';

const DRIVE_SPEED = 2; // m/s, truck and crate share this horizontal velocity
const G = 9.81;

const TRUCK_Y = 0.2; // flatbed centre: bottom on the ground, top at 0.4
const TRUCK_TOP = 0.4;
const CRATE_HALF = 0.3;
const CRATE_START_Y = 2.9;
const CRATE_START_VY = -0.5;
const CRATE_REST_Y = TRUCK_TOP + CRATE_HALF; // crate centre when resting on the flatbed

// Time the crate reaches the flatbed: y(t) = y0 + vy0 * t - G * t^2 / 2
const LAND_TIME =
  (CRATE_START_VY + Math.sqrt(CRATE_START_VY * CRATE_START_VY + 2 * G * (CRATE_START_Y - CRATE_REST_Y))) / G;
const HOOK_OFFSET = 0.65; // hook sits this far above the crate centre while lowering
const HOOK_RISE = 0.8; // m/s, hook lifts away after release
const BOOM_Y = 6;

// Crate height on its free fall, clamped to the flatbed
function crateHeight(time: number) {
  return Math.max(CRATE_REST_Y, CRATE_START_Y + CRATE_START_VY * time - 0.5 * G * time * time);
}

export default {
  id: 'crate-hook-truck',
  title: 'A hook lowers a crate onto a truck',
  prompt: 'A hook lowers a crate onto the back of a truck, and the truck drives away. The camera starts high above and comes down to eye level.',
  duration: 5,
  fps: 30,
  aspect: 16 / 9,
  build({ scene, camera, body, tag, onFrame }) {
    scene.background = new THREE.Color(0xdfe6ec);
    const sun = new THREE.DirectionalLight(0xffffff, 2.5);
    sun.position.set(6, 10, 6);
    sun.castShadow = true;
    // Cover the whole road the truck drives along
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -15;
    sun.shadow.camera.right = 15;
    sun.shadow.camera.top = 10;
    sun.shadow.camera.bottom = -10;
    sun.shadow.camera.far = 50;
    sun.shadow.camera.updateProjectionMatrix();
    scene.add(sun, new THREE.AmbientLight(0xffffff, 0.6));

    // Ground: long, slippery so the truck coasts away
    const ground = new THREE.Mesh(
      new THREE.BoxGeometry(80, 1, 20),
      new THREE.MeshStandardMaterial({ color: 0x9aa3a8 }),
    );
    ground.name = 'ground';
    ground.position.y = -0.5;
    ground.receiveShadow = true;
    scene.add(ground);
    body(ground, { type: 'fixed', friction: 0 });

    // Truck: flatbed as the physics body, cab as a solid child mesh
    const truck = new THREE.Mesh(
      new THREE.BoxGeometry(4, 0.4, 2),
      new THREE.MeshStandardMaterial({ color: 0x3f6b8c }),
    );
    truck.name = 'truck';
    truck.position.set(0, TRUCK_Y, 0);
    truck.castShadow = true;
    truck.receiveShadow = true;
    scene.add(truck);

    const cab = new THREE.Mesh(
      new THREE.BoxGeometry(1.2, 1.0, 2),
      new THREE.MeshStandardMaterial({ color: 0x2c4f69 }),
    );
    cab.name = 'truck-cab';
    cab.position.set(-1.4, 0.7, 0);
    cab.castShadow = true;
    cab.receiveShadow = true;
    truck.add(cab);

    body(truck, {
      type: 'dynamic',
      mass: 2000,
      friction: 0,
      restitution: 0,
      velocity: [-DRIVE_SPEED, 0, 0],
      angularDamping: 5,
    });
    tag(truck, { subject: true });

    // Crate: starts in the hook, moving with the truck horizontally
    const crate = new THREE.Mesh(
      new THREE.BoxGeometry(0.6, 0.6, 0.6),
      new THREE.MeshStandardMaterial({ color: 0xc98f4e }),
    );
    crate.name = 'crate';
    crate.position.set(0, CRATE_START_Y, 0);
    crate.castShadow = true;
    crate.receiveShadow = true;
    scene.add(crate);
    body(crate, {
      type: 'dynamic',
      mass: 150,
      friction: 0.9,
      restitution: 0,
      velocity: [-DRIVE_SPEED, CRATE_START_VY, 0],
    });
    tag(crate, { subject: true });

    // Gantry boom, cable and hook: visual only, so they are moved in onFrame and allowed to float
    const metal = new THREE.MeshStandardMaterial({ color: 0x6b6f73, metalness: 0.6, roughness: 0.4 });

    const boom = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.4, 0.6), metal);
    boom.name = 'crane-boom';
    boom.position.set(0, BOOM_Y, 0);
    boom.castShadow = true;
    scene.add(boom);
    tag(boom, { allow: ['floating'] });

    // Unit-height cylinder, stretched and rotated each frame to span boom to hook
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1, 8), metal);
    cable.name = 'hook-cable';
    cable.castShadow = true;
    scene.add(cable);
    tag(cable, { allow: ['floating'] });

    const hook = new THREE.Group();
    hook.name = 'hook';
    hook.position.set(0, CRATE_REST_Y + HOOK_OFFSET, 0);

    const hookHead = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.04, 8, 16, Math.PI * 1.5), metal);
    hookHead.name = 'hook-head';
    hookHead.position.y = -0.15;
    hook.add(hookHead);
    tag(hookHead, { allow: ['floating'] });

    scene.add(hook);
    tag(hook, { allow: ['floating'] });

    const cableTop = new THREE.Vector3();
    const cableEnd = new THREE.Vector3();
    const dir = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);

    onFrame((time) => {
      const truckX = -DRIVE_SPEED * time;

      // Gantry rides above the drop point, so the cable hangs down instead of slanting away
      boom.position.set(truckX, BOOM_Y, 0);
      cableTop.set(truckX, BOOM_Y - 0.2, 0);

      // Hook follows the crate down until release, then lifts away
      const hookY = time < LAND_TIME
        ? crateHeight(time) + HOOK_OFFSET
        : CRATE_REST_Y + HOOK_OFFSET + HOOK_RISE * (time - LAND_TIME);
      hook.position.set(truckX, hookY, 0);

      // Cable spans from the boom down to the hook
      cableEnd.copy(hook.position);
      dir.subVectors(cableEnd, cableTop);
      cable.position.addVectors(cableTop, cableEnd).multiplyScalar(0.5);
      cable.quaternion.setFromUnitVectors(up, dir.clone().normalize());
      cable.scale.set(1, dir.length(), 1);

      // Camera: starts high above, descends to eye level, follows the truck
      const k = THREE.MathUtils.smoothstep(time, 0, 4);
      camera.position.set(
        truckX + 5,
        THREE.MathUtils.lerp(9, 1.6, k),
        THREE.MathUtils.lerp(9, 7, k),
      );
      camera.lookAt(truckX, THREE.MathUtils.lerp(3.5, 1.0, k), 0);
    });
  },
};
