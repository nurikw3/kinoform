import * as THREE from 'three';

const DURATION = 6;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (t: number) => t * t * (3 - 2 * t);

export default {
  id: 'yellow-submarine-rock',
  title: 'A yellow submarine glides out from behind a rock',
  prompt:
    'A yellow submarine glides out from behind a large rock. The camera holds on the rock, then pans to follow the submarine.',
  duration: DURATION,
  fps: 30,
  aspect: 16 / 9,
  build({ scene, camera, body, tag, onFrame }) {
    scene.background = new THREE.Color(0x7fb6d9);
    scene.fog = new THREE.Fog(0x7fb6d9, 14, 30);

    const sun = new THREE.DirectionalLight(0xffffff, 2.5);
    sun.position.set(4, 8, 5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0005;
    // Widen the shadow frustum so the rock and the whole glide path are covered
    const shadowCam = sun.shadow.camera;
    shadowCam.left = -9;
    shadowCam.right = 9;
    shadowCam.top = 9;
    shadowCam.bottom = -9;
    shadowCam.updateProjectionMatrix();
    scene.add(sun, new THREE.AmbientLight(0xffffff, 0.5));

    // Seabed (visual only, so the submarine is allowed to float above it)
    const seabed = new THREE.Mesh(
      new THREE.BoxGeometry(60, 0.2, 30),
      new THREE.MeshStandardMaterial({ color: 0xc2a77a }),
    );
    seabed.name = 'seabed';
    seabed.position.set(0, -0.1, 0);
    seabed.receiveShadow = true;
    scene.add(seabed);

    // Large rock: a jittered icosahedron, stretched and sitting on the seabed
    const rockGeo = new THREE.IcosahedronGeometry(1.6, 2);
    const pos = rockGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const n =
        1 +
        0.12 * Math.sin(3 * x + 1.7) * Math.cos(2.3 * y - 0.4) +
        0.08 * Math.sin(5 * z + x);
      pos.setXYZ(i, x * n, y * n, z * n);
    }
    rockGeo.computeVertexNormals();

    const rock = new THREE.Mesh(
      rockGeo,
      new THREE.MeshStandardMaterial({ color: 0x6e6a65, roughness: 0.95 }),
    );
    rock.name = 'rock';
    rock.scale.set(1.2, 0.8, 1);
    rock.position.set(0, 1.28, 0);
    rock.castShadow = true;
    rock.receiveShadow = true;
    scene.add(rock);
    body(rock, { type: 'fixed' });
    tag(rock, { subject: { from: 0, to: 3 } });

    // Yellow submarine, built from a capsule hull, a conning tower and a propeller
    const sub = new THREE.Group();
    sub.name = 'submarine';

    const yellow = new THREE.MeshStandardMaterial({
      color: 0xffd21f,
      metalness: 0.2,
      roughness: 0.5,
    });
    const dark = new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.7 });

    const hull = new THREE.Mesh(new THREE.CapsuleGeometry(0.35, 1.3, 8, 16), yellow);
    hull.name = 'hull';
    hull.rotation.z = Math.PI / 2;
    hull.castShadow = true;
    sub.add(hull);

    const tower = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.3, 0.32), yellow);
    tower.name = 'tower';
    tower.position.set(0.05, 0.4, 0);
    tower.castShadow = true;
    sub.add(tower);

    const periscope = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.25, 8), dark);
    periscope.name = 'periscope';
    periscope.position.set(0.1, 0.65, 0);
    periscope.castShadow = true;
    sub.add(periscope);

    // Upright tail fin sitting on top of the tail, not hanging off its side
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.03), yellow);
    fin.name = 'tailFin';
    fin.position.set(-0.95, 0.42, 0);
    fin.castShadow = true;
    sub.add(fin);

    const propeller = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.4, 0.06), dark);
    propeller.name = 'propeller';
    propeller.position.set(-1.1, 0, 0);
    propeller.castShadow = true;
    sub.add(propeller);

    sub.position.set(-1.2, 0.5, -2);
    scene.add(sub);
    // The submarine is hidden behind the rock at the start. Its tail only clears
    // the rock's right edge at about 3.6 s, so the occlusion allowance runs to 3.8 s.
    tag(sub, {
      subject: { from: 3, to: DURATION },
      allow: ['floating', { rule: 'occluded', from: 0, to: 3.8 }],
    });

    const rockTarget = new THREE.Vector3(0, 1.2, 0);
    const subTarget = new THREE.Vector3();
    const look = new THREE.Vector3();

    onFrame((time) => {
      // Submarine glides left to right, starting hidden behind the rock
      const p = clamp01(time / DURATION);
      const x = -1.2 + (6 - -1.2) * p;
      const bob = Math.sin(time * 2) * 0.04;
      sub.position.set(x, 0.5 + bob, -2);
      sub.rotation.z = Math.sin(time * 1.3) * 0.03;
      propeller.rotation.x = time * 20;

      // Camera holds on the rock, then pans to follow the submarine
      const k = smooth(clamp01((time - 1.5) / 3));
      subTarget.set(x, 0.5 + bob, -2);
      look.lerpVectors(rockTarget, subTarget, k);

      const camX = 0.5 + (Math.max(0.5, x * 0.6) - 0.5) * k;
      camera.position.set(camX, 2.0, 7);
      camera.lookAt(look);
    });
  },
};
