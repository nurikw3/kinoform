import * as THREE from 'three';

export default {
  id: 'apple-fall',
  title: 'An apple falls and rolls to a stop',
  prompt: 'An apple falls from a tree branch, bounces on the grass and rolls to a stop. A fixed camera watches.',
  duration: 4,
  fps: 30,
  aspect: 16 / 9,
  build({ scene, camera, body, tag }) {
    scene.background = new THREE.Color(0xbfe3f2);

    const sun = new THREE.DirectionalLight(0xfff4e0, 2.5);
    sun.position.set(3, 5, 3);
    sun.castShadow = true;
    scene.add(sun, new THREE.AmbientLight(0xffffff, 0.5));

    // Grass: a thick fixed slab whose top surface sits at y = 0
    const grass = new THREE.Mesh(
      new THREE.BoxGeometry(8, 0.4, 4),
      new THREE.MeshStandardMaterial({ color: 0x5a9e3a }),
    );
    grass.name = 'grass';
    grass.position.set(1, -0.2, 0);
    grass.receiveShadow = true;
    scene.add(grass);
    body(grass, { type: 'fixed', friction: 0.8 });
    tag(grass);

    // Trunk: fixed cylinder standing on the grass, top at y = 1.8
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.15, 0.18, 1.8, 24),
      new THREE.MeshStandardMaterial({ color: 0x6b4a2b }),
    );
    trunk.name = 'trunk';
    trunk.position.set(-0.5, 0.9, 0);
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    scene.add(trunk);
    body(trunk, { type: 'fixed' });
    tag(trunk);

    // Branch: fixed box growing out of the trunk's side, tip at x = 1.0
    // Its root sits inside the trunk so the collider overlaps and reads as attached
    // Underside at y = 1.665
    const branch = new THREE.Mesh(
      new THREE.BoxGeometry(1.4, 0.07, 0.07),
      new THREE.MeshStandardMaterial({ color: 0x5c3d20 }),
    );
    branch.name = 'branch';
    branch.position.set(0.3, 1.7, 0);
    branch.castShadow = true;
    branch.receiveShadow = true;
    scene.add(branch);
    body(branch, { type: 'fixed' });
    tag(branch);

    // Apple: hangs just under the branch tip so it visibly drops from the branch,
    // then falls with a small sideways push and bounces on the grass
    const apple = new THREE.Mesh(
      new THREE.SphereGeometry(0.08, 32, 16),
      new THREE.MeshStandardMaterial({ color: 0xc62828, roughness: 0.4 }),
    );
    apple.name = 'apple';
    apple.position.set(0.9, 1.565, 0);
    apple.castShadow = true;
    apple.receiveShadow = true;
    scene.add(apple);
    body(apple, {
      type: 'dynamic',
      mass: 0.2,
      friction: 0.6,
      restitution: 0.45,
      angularDamping: 0.8,
      velocity: [0.5, 0, 0],
    });
    tag(apple, { subject: true, allow: ['floating'] });

    // Fixed camera, framed on the apple's path from fall to stop
    camera.position.set(0.8, 1.0, 4.5);
    camera.lookAt(0.8, 0.6, 0);
  },
};
