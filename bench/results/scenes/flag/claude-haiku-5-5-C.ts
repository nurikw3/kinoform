import * as THREE from 'three';

const ease = (t: number) => t * t * (3 - 2 * t);

export default {
  id: 'flag-raise',
  title: 'A flag is raised up a pole',
  prompt: 'A flag is raised up a pole. The camera starts low and rises with the flag.',
  duration: 6,
  fps: 30,
  aspect: 16 / 9,
  build({ scene, camera, body, tag, onFrame }) {
    scene.background = new THREE.Color(0xbfd8ea);
    const sun = new THREE.DirectionalLight(0xffffff, 2.5);
    sun.position.set(4, 6, 3);
    sun.castShadow = true;
    scene.add(sun, new THREE.AmbientLight(0xffffff, 0.5));

    const ground = new THREE.Mesh(
      new THREE.BoxGeometry(20, 0.2, 20),
      new THREE.MeshStandardMaterial({ color: 0x6b8f47 }),
    );
    ground.name = 'ground';
    ground.position.y = -0.1;
    ground.receiveShadow = true;
    scene.add(ground);
    body(ground, { type: 'fixed' });

    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.05, 4, 16),
      new THREE.MeshStandardMaterial({ color: 0xdddddd }),
    );
    pole.name = 'pole';
    pole.position.set(0, 2, 0);
    pole.castShadow = true;
    pole.receiveShadow = true;
    scene.add(pole);
    body(pole, { type: 'fixed' });

    // Flag hangs from the pole's right side; its left edge sits at x = 0.
    const flagGeo = new THREE.PlaneGeometry(1.2, 0.8, 24, 8);
    flagGeo.translate(0.6, 0, 0);
    const flagPos = flagGeo.attributes.position;
    const basePos = (flagPos.array as Float32Array).slice();

    const flagStartY = 0.5; // bottom edge (0.5 - 0.4 = 0.1) clears the ground
    const flagEndY = 3.2; // top edge (3.2 + 0.4 = 3.6) stays below the pole top at 4

    const flag = new THREE.Mesh(
      flagGeo,
      new THREE.MeshStandardMaterial({ color: 0xd62828, side: THREE.DoubleSide }),
    );
    flag.name = 'flag';
    flag.position.set(0.05, flagStartY, 0);
    flag.castShadow = true;
    scene.add(flag);
    tag(flag, { subject: true });

    onFrame((time) => {
      const p = ease(THREE.MathUtils.clamp(time / 4.5, 0, 1));

      // Raise the flag up the pole.
      flag.position.y = THREE.MathUtils.lerp(flagStartY, flagEndY, p);

      // Gentle wave, stronger toward the free edge. Rebuilt from the base
      // positions each frame so the result depends only on `time`.
      for (let i = 0; i < flagPos.count; i++) {
        const x = basePos[i * 3];
        const y = basePos[i * 3 + 1];
        const z = Math.sin(x * 6 - time * 8) * 0.06 * (x / 1.2);
        flagPos.setXYZ(i, x, y, z);
      }
      flagPos.needsUpdate = true;

      // Camera starts low and rises with the flag, looking at it the whole time.
      camera.position.set(2.5, THREE.MathUtils.lerp(0.4, 2.7, p), 4);
      camera.lookAt(0, flag.position.y, 0);
    });
  },
};
