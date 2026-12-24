import * as THREE from 'three';

const DRIVE_SPEED = 2; // m/s, truck and crate share this horizontal velocity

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
    truck.position.set(0, 0.4, 0);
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

    // Crate: released above the flatbed, moving with the truck horizontally
    const crate = new THREE.Mesh(
      new THREE.BoxGeometry(0.6, 0.6, 0.6),
      new THREE.MeshStandardMaterial({ color: 0xc98f4e }),
    );
    crate.name = 'crate';
    crate.position.set(0, 2.9, 0);
    crate.castShadow = true;
    crate.receiveShadow = true;
    scene.add(crate);
    body(crate, {
      type: 'dynamic',
      mass: 150,
      friction: 0.9,
      restitution: 0,
      velocity: [-DRIVE_SPEED, -0.5, 0],
    });
    tag(crate, { subject: true });

    // Hook on its cable: visual only, so it is moved in onFrame and allowed to float
    const metal = new THREE.MeshStandardMaterial({ color: 0x6b6f73, metalness: 0.6, roughness: 0.4 });
    const hook = new THREE.Group();
    hook.name = 'hook';
    hook.position.set(0, 3.8, 0);

    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.2, 8), metal);
    cable.name = 'hook-cable';
    cable.position.y = 0.6;
    hook.add(cable);

    const hookHead = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.04, 8, 16, Math.PI * 1.5), metal);
    hookHead.name = 'hook-head';
    hookHead.position.y = -0.15;
    hook.add(hookHead);

    scene.add(hook);
    tag(hook, { allow: ['floating'] });

    onFrame((time) => {
      const truckX = -DRIVE_SPEED * time;

      // Hook tracks the crate's horizontal path and eases down a little
      hook.position.set(truckX, 3.8 - 0.2 * time, 0);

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
