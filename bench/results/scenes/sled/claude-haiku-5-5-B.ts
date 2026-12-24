import * as THREE from 'three';

const angle = THREE.MathUtils.degToRad(25);
// `along` points down the slope, `up` is the slope's normal
const along = new THREE.Vector3(Math.cos(angle), -Math.sin(angle), 0);
const up = new THREE.Vector3(Math.sin(angle), Math.cos(angle), 0);
// Height of the slope's lower end, so the flat run-out meets it without a step
const runOutTop = -15 * Math.sin(angle) + 0.25 * Math.cos(angle);

export default {
  id: 'sled-snowman',
  title: 'A sled ploughs into a snowman',
  prompt: 'A sled slides down a snowy slope and ploughs into a snowman, knocking it apart. The camera follows behind the sled.',
  duration: 6,
  fps: 30,
  aspect: 16 / 9,
  build({ scene, camera, body, tag, onFrame }) {
    scene.background = new THREE.Color(0xbcd3e6);
    scene.fog = new THREE.Fog(0xbcd3e6, 40, 90);

    const sun = new THREE.DirectionalLight(0xfff4e0, 2.6);
    sun.position.set(-6, 12, 8);
    sun.castShadow = true;
    // Widen the shadow frustum so the whole run (about 60 m) is covered
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -40;
    sun.shadow.camera.right = 40;
    sun.shadow.camera.top = 40;
    sun.shadow.camera.bottom = -40;
    sun.shadow.camera.updateProjectionMatrix();
    scene.add(sun, new THREE.AmbientLight(0xffffff, 0.7));

    const snowMat = new THREE.MeshStandardMaterial({ color: 0xf5f9fc, roughness: 0.9 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x8a5a2b });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0xb8c4cc, metalness: 0.6, roughness: 0.3 });

    // Slope: 30 m long at 25 degrees, falling towards +x
    const slope = new THREE.Mesh(new THREE.BoxGeometry(30, 0.5, 10), snowMat);
    slope.name = 'slope';
    slope.rotation.z = -angle;
    slope.receiveShadow = true;
    scene.add(slope);
    body(slope, { type: 'fixed', friction: 0.05, restitution: 0 });

    // Flat run-out at the bottom, top flush with the end of the slope
    const ground = new THREE.Mesh(new THREE.BoxGeometry(44, 1, 12), snowMat);
    ground.name = 'ground';
    ground.position.set(35, runOutTop - 0.5, 0);
    ground.receiveShadow = true;
    scene.add(ground);
    body(ground, { type: 'fixed', friction: 0.05, restitution: 0 });

    // Sled: wooden board, two metal runners, backrest at the uphill end
    const sled = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.08, 0.5), woodMat);
    sled.name = 'sled';
    // Rest the runners on the slope: 0.25 is half the slope's thickness, 0.09 is the runner underside
    sled.position.copy(along).multiplyScalar(-13).addScaledVector(up, 0.34);
    sled.rotation.z = -angle;
    sled.castShadow = true;
    for (const z of [-0.22, 0.22]) {
      const runner = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.05, 0.04), metalMat);
      runner.name = z < 0 ? 'sled-runner-left' : 'sled-runner-right';
      runner.position.set(0, -0.065, z);
      runner.castShadow = true;
      sled.add(runner);
    }
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.4, 0.5), woodMat);
    back.name = 'sled-back';
    back.position.set(-0.56, 0.24, 0);
    back.castShadow = true;
    sled.add(back);
    scene.add(sled);
    body(sled, { type: 'dynamic', mass: 18, friction: 0.05, restitution: 0.05 });

    // Snowman: three touching spheres standing on the run-out
    const parts = [
      { name: 'snowman-base', r: 0.6, mass: 6 },
      { name: 'snowman-middle', r: 0.45, mass: 3 },
      { name: 'snowman-head', r: 0.3, mass: 1 },
    ];
    let top = runOutTop;
    for (const part of parts) {
      const ball = new THREE.Mesh(new THREE.SphereGeometry(part.r, 24, 16), snowMat);
      ball.name = part.name;
      ball.position.set(22, top + part.r, 0);
      ball.castShadow = true;
      ball.receiveShadow = true;
      scene.add(ball);
      body(ball, { type: 'dynamic', mass: part.mass, friction: 0.3, restitution: 0.1 });
      top += part.r * 2;
    }

    tag(sled, { subject: true });

    // Camera trails the sled from uphill, offset along and across the slope so it never sinks into the snow
    onFrame(() => {
      const p = sled.position;
      camera.position.copy(p).addScaledVector(along, -4.5).addScaledVector(up, 1.8);
      camera.lookAt(p.x + 3, p.y - 0.2, p.z);
    });
  },
};
