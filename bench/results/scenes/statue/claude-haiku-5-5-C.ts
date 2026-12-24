import * as THREE from 'three';

const DURATION = 6;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};

export default {
  id: 'golden-reveal',
  title: 'Curtain drops, golden statue revealed',
  prompt:
    'A curtain drops to the floor and uncovers a golden statue. The camera starts close and pulls back to reveal the whole stage.',
  duration: DURATION,
  fps: 30,
  aspect: 16 / 9,
  build({ scene, camera, body, tag, onFrame }) {
    scene.background = new THREE.Color(0x1a1410);

    // Warm key light from the front-top, soft fill so the gold reads
    const key = new THREE.DirectionalLight(0xffe2a0, 2.5);
    key.position.set(2, 6, 5);
    key.castShadow = true;
    const fill = new THREE.AmbientLight(0xffffff, 0.5);
    scene.add(key, fill);

    // Stage floor
    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(14, 0.2, 9),
      new THREE.MeshStandardMaterial({ color: 0x3b2c22, roughness: 0.8 }),
    );
    floor.name = 'stage-floor';
    floor.position.y = -0.1;
    floor.receiveShadow = true;
    scene.add(floor);
    body(floor, { type: 'fixed' });

    // Pedestal under the statue
    const pedestal = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 1.2, 1.1),
      new THREE.MeshStandardMaterial({ color: 0x2a2a2e, roughness: 0.6 }),
    );
    pedestal.name = 'pedestal';
    pedestal.position.set(0, 0.6, 0);
    pedestal.castShadow = true;
    pedestal.receiveShadow = true;
    scene.add(pedestal);
    body(pedestal, { type: 'fixed' });

    // Golden statue: a lathed figure standing on the pedestal
    const statueProfile = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.35, 0.0),
      new THREE.Vector2(0.35, 0.1),
      new THREE.Vector2(0.22, 0.2),
      new THREE.Vector2(0.18, 0.6),
      new THREE.Vector2(0.26, 0.9),
      new THREE.Vector2(0.2, 1.0),
      new THREE.Vector2(0.12, 1.15),
      new THREE.Vector2(0.0, 1.25),
    ];
    const statue = new THREE.Mesh(
      new THREE.LatheGeometry(statueProfile, 48),
      new THREE.MeshStandardMaterial({
        color: 0xd4a52a,
        metalness: 0.5,
        roughness: 0.35,
        emissive: 0x3a2a05,
        emissiveIntensity: 0.3,
      }),
    );
    statue.name = 'golden-statue';
    statue.position.set(0, 1.2, 0);
    statue.castShadow = true;
    statue.receiveShadow = true;
    scene.add(statue);
    body(statue, { type: 'fixed' });
    tag(statue, { subject: true });
    tag(statue, { allow: [{ rule: 'occluded', from: 0, to: 2.4 }] });

    // Curtain: origin at its bottom edge so scaling Y collapses it onto the floor
    const curtainGeometry = new THREE.BoxGeometry(6, 4, 0.05);
    curtainGeometry.translate(0, 2, 0);
    const curtain = new THREE.Mesh(
      curtainGeometry,
      new THREE.MeshStandardMaterial({ color: 0x6b1020, roughness: 0.9 }),
    );
    curtain.name = 'curtain';
    curtain.position.set(0, 0, 1.8);
    curtain.castShadow = true;
    scene.add(curtain);

    onFrame((time) => {
      // Curtain falls to a pile on the floor between 0.6s and 2.4s
      const drop = smooth((time - 0.6) / 1.8);
      curtain.scale.y = 1 - 0.95 * drop;

      // Camera starts close and pulls back to show the whole stage
      const pull = smooth(time / DURATION);
      camera.position.set(0, 1.5 + 1.8 * pull, 3.4 + 8.6 * pull);
      camera.lookAt(0, 1.3, 0);
    });
  },
};
