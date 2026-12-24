import * as THREE from 'three';

export default {
  id: 'seesaw-launch',
  title: 'A stone launches a cube',
  prompt: 'A heavy stone drops onto one end of a seesaw and launches a small cube into the air. The camera stays still.',
  duration: 4,
  fps: 30,
  aspect: 16 / 9,
  build({ scene, camera, body, tag }) {
    scene.background = new THREE.Color(0xefe8dc);
    const sun = new THREE.DirectionalLight(0xffffff, 2.5);
    sun.position.set(3, 5, 4);
    sun.castShadow = true;
    scene.add(sun, new THREE.AmbientLight(0xffffff, 0.6));

    // Floor: top surface at y = 0
    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(20, 0.1, 10),
      new THREE.MeshStandardMaterial({ color: 0xbfb6a6 }),
    );
    floor.name = 'floor';
    floor.position.y = -0.05;
    floor.receiveShadow = true;
    scene.add(floor);
    body(floor, { type: 'fixed' });

    // Triangular wedge fulcrum: a sharp ridge at y = 0.5 lets the plank tip
    // instead of balancing on a flat cylinder top
    const wedgeShape = new THREE.Shape();
    wedgeShape.moveTo(-0.15, 0);
    wedgeShape.lineTo(0.15, 0);
    wedgeShape.lineTo(0, 0.5);
    wedgeShape.closePath();
    const wedgeGeometry = new THREE.ExtrudeGeometry(wedgeShape, { depth: 0.5, bevelEnabled: false });
    wedgeGeometry.translate(0, 0, -0.25);
    const fulcrum = new THREE.Mesh(
      wedgeGeometry,
      new THREE.MeshStandardMaterial({ color: 0x6b5a4a }),
    );
    fulcrum.name = 'fulcrum';
    fulcrum.castShadow = true;
    fulcrum.receiveShadow = true;
    scene.add(fulcrum);
    body(fulcrum, { type: 'fixed' });

    // Seesaw plank: resting on the ridge (bottom at y = 0.5), top at y = 0.6.
    // Its ends reach the floor when tipped about 0.34 rad, which stops the
    // plank abruptly and flings the far end upward.
    const plank = new THREE.Mesh(
      new THREE.BoxGeometry(3, 0.1, 0.5),
      new THREE.MeshStandardMaterial({ color: 0xa8432f }),
    );
    plank.name = 'seesaw';
    plank.position.set(0, 0.55, 0);
    plank.castShadow = true;
    plank.receiveShadow = true;
    scene.add(plank);
    body(plank, { type: 'dynamic', mass: 8, friction: 0.8 });
    tag(plank, { subject: true });

    // Small cube resting on the right end of the plank (bottom at y = 0.6)
    const cube = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.22, 0.22),
      new THREE.MeshStandardMaterial({ color: 0x3f7fbf }),
    );
    cube.name = 'cube';
    cube.position.set(1.2, 0.71, 0);
    cube.castShadow = true;
    scene.add(cube);
    body(cube, { type: 'dynamic', mass: 0.5, friction: 0.8 });
    tag(cube, { subject: true });

    // Heavy stone dropping onto the left end of the plank. Moved in from the
    // plank's end so its whole base sits on the plank, not on the edge.
    const stone = new THREE.Mesh(
      new THREE.BoxGeometry(0.6, 0.6, 0.6),
      new THREE.MeshStandardMaterial({ color: 0x7d7d7d }),
    );
    stone.name = 'stone';
    stone.position.set(-1.0, 2.2, 0);
    stone.castShadow = true;
    scene.add(stone);
    body(stone, { type: 'dynamic', mass: 60, friction: 0.8 });
    // The stone starts in mid-air on purpose and falls onto the plank
    tag(stone, { subject: true, allow: ['floating'] });

    // Static camera
    camera.position.set(0, 1.3, 6.5);
    camera.lookAt(0, 1.0, 0);
  },
};
