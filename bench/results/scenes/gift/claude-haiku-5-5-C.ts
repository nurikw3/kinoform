import * as THREE from 'three';

export default {
  id: 'gift-box-pop',
  title: 'A gift box opens',
  prompt: 'A gift box opens: the lid flies off and a ball pops out. The camera circles around the box.',
  duration: 4,
  fps: 30,
  aspect: 16 / 9,
  build({ scene, camera, body, tag, onFrame }) {
    scene.background = new THREE.Color(0xf3efe6);
    const sun = new THREE.DirectionalLight(0xffffff, 2.5);
    sun.position.set(3, 6, 4);
    sun.castShadow = true;
    scene.add(sun, new THREE.AmbientLight(0xffffff, 0.6));

    const part = (name: string, geometry: THREE.BufferGeometry, color: number, position: THREE.Vector3) => {
      const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color }));
      mesh.name = name;
      mesh.position.copy(position);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      scene.add(mesh);
      return mesh;
    };

    // Floor, top surface at y = 0
    const floor = part('floor', new THREE.BoxGeometry(10, 0.2, 10), 0xd9cbb3, new THREE.Vector3(0, -0.1, 0));
    body(floor, { type: 'fixed' });

    // Open gift box: base plus four walls
    const base = part('box-base', new THREE.BoxGeometry(1, 0.1, 1), 0xb22234, new THREE.Vector3(0, 0.05, 0));
    body(base, { type: 'fixed' });

    const walls = [
      part('box-wall-left', new THREE.BoxGeometry(0.05, 0.7, 1), 0xb22234, new THREE.Vector3(-0.475, 0.45, 0)),
      part('box-wall-right', new THREE.BoxGeometry(0.05, 0.7, 1), 0xb22234, new THREE.Vector3(0.475, 0.45, 0)),
      part('box-wall-front', new THREE.BoxGeometry(0.9, 0.7, 0.05), 0xb22234, new THREE.Vector3(0, 0.45, 0.475)),
      part('box-wall-back', new THREE.BoxGeometry(0.9, 0.7, 0.05), 0xb22234, new THREE.Vector3(0, 0.45, -0.475)),
    ];
    walls.forEach((wall) => body(wall, { type: 'fixed' }));

    // Lid rests just above the walls, then is launched off
    const lid = part('box-lid', new THREE.BoxGeometry(1.06, 0.08, 1.06), 0xe0b040, new THREE.Vector3(0, 0.85, 0));
    body(lid, { type: 'dynamic', mass: 0.4, restitution: 0.3, velocity: [1.2, 6, -0.8] });

    // Ball starts inside the box and is launched up and sideways, so it clears the
    // wall top and lands outside the box instead of falling back in
    const ball = part('ball', new THREE.SphereGeometry(0.15, 32, 16), 0x2f7de1, new THREE.Vector3(0, 0.25, 0));
    body(ball, {
      type: 'dynamic',
      mass: 0.2,
      friction: 0.5,
      restitution: 0.6,
      angularDamping: 0.8,
      velocity: [1.3, 4.5, 0.5],
    });

    tag(ball, { subject: true });
    // The ball is inside the closed-in box for the first moments, so walls hide it by design
    tag(ball, { allow: [{ rule: 'occluded', from: 0, to: 0.25 }] });
    tag(base, { subject: true });

    onFrame((time) => {
      const angle = 0.3 + time * 0.7;
      camera.position.set(Math.sin(angle) * 4.5, 3.0, Math.cos(angle) * 4.5);
      camera.lookAt(0, 0.5, 0);
    });
  },
};
