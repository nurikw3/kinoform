import * as THREE from 'three';

// Lane runs along -Z. The ball starts near z = 0, the head pin stands at HEAD_Z.
const BALL_R = 0.109;
const PIN_H = 0.38;
const LANE_W = 1.06;
const HEAD_Z = -12;
const PIN_SPACING = 0.305;
const ROW_DEPTH = PIN_SPACING * Math.sqrt(3) / 2;

function mat(color: number, roughness = 0.5, metalness = 0, emissive = 0, emissiveIntensity = 1) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, emissive, emissiveIntensity });
}

export default {
  id: 'bowling-after',
  title: 'Bowling strike',
  prompt: 'Bowling: a ball rolls down the lane and knocks over ten pins, a strike. The camera flies behind the ball.',
  duration: 7,
  fps: 30,
  aspect: 16 / 9,
  build({ scene, camera, body, tag, onFrame }: any) {
    scene.background = new THREE.Color(0x0b0a18);
    scene.fog = new THREE.Fog(0x0b0a18, 12, 30);

    const addBox = (
      name: string, w: number, h: number, d: number, x: number, y: number, z: number,
      material: THREE.Material, physics = false,
    ) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
      mesh.name = name;
      mesh.position.set(x, y, z);
      mesh.receiveShadow = true;
      scene.add(mesh);
      if (physics) body(mesh, { type: 'fixed', friction: 0.3, restitution: 0.2 });
      return mesh;
    };

    // ---- Lane: a solid fixed slab with decorative boards on top ----
    addBox('lane', LANE_W, 0.1, 15.2, 0, -0.05, -6.1, mat(0xc98f4e, 0.22), true);
    const woods = [0xd9a35f, 0xc78c4b, 0xe0ad6a, 0xbd8243];
    const boards = 13;
    const bw = LANE_W / boards;
    for (let i = 0; i < boards; i++) {
      addBox(`board-${i}`, bw - 0.004, 0.002, 15.2, -LANE_W / 2 + bw * (i + 0.5), 0.0002, -6.1,
        mat(woods[(i * 3) % woods.length]!, 0.2));
    }
    addBox('foul-line', LANE_W, 0.002, 0.04, 0, 0.0016, -0.7, mat(0x3a1d12, 0.4));
    // Aiming arrows
    for (let i = -3; i <= 3; i++) {
      const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.16, 3), mat(0x5a2a14, 0.4));
      arrow.name = `arrow-${i + 3}`;
      arrow.rotation.x = -Math.PI / 2;
      arrow.scale.z = 0.06;
      arrow.position.set(i * 0.13, 0.003, -4.3 + Math.abs(i) * 0.25);
      scene.add(arrow);
    }

    // ---- Gutters, rails and neon strips ----
    for (const s of [-1, 1]) {
      const side = s < 0 ? 'left' : 'right';
      addBox(`gutter-${side}`, 0.24, 0.04, 15.2, s * (LANE_W / 2 + 0.12), -0.11, -6.1, mat(0x1a1a24, 0.35, 0.6), true);
      addBox(`rail-${side}`, 0.1, 0.16, 15.2, s * (LANE_W / 2 + 0.29), -0.02, -6.1, mat(0x25233a, 0.4, 0.5), true);
      const neon = s < 0 ? 0x22e0ff : 0xff3da5;
      addBox(`neon-${side}`, 0.025, 0.015, 15.2, s * (LANE_W / 2 + 0.29), 0.068, -6.1, mat(0x000000, 1, 0, neon, 2.2));
      // Neighbouring lanes for depth
      addBox(`side-lane-${side}`, 1.06, 0.05, 15.2, s * 1.56, -0.09, -6.1, mat(0x6e4a2c, 0.3));
      for (let k = 0; k < 6; k++) {
        const post = addBox(`post-${side}-${k}`, 0.05, 0.5, 0.05, s * 2.25, 0.15, -1 - k * 2.4,
          mat(0x000000, 1, 0, neon, 1.4));
        post.receiveShadow = false;
      }
    }

    // ---- Approach and pit ----
    addBox('floor', 8, 0.1, 18, 0, -0.22, -6, mat(0x15121f, 0.8), true);
    addBox('pit-back', 2.2, 0.9, 0.1, 0, 0.25, -14.0, mat(0x07060c, 0.9), true);
    for (const s of [-1, 1]) {
      addBox(`pit-side-${s < 0 ? 'l' : 'r'}`, 0.1, 0.5, 1.6, s * 0.92, 0.1, -13.2, mat(0x17142a, 0.7), true);
    }
    // Masking unit above the pins
    addBox('masking', 3.8, 0.7, 0.12, 0, 1.3, -13.7, mat(0x1d1640, 0.6));
    addBox('masking-glow', 3.8, 0.035, 0.02, 0, 0.93, -13.62, mat(0x000000, 1, 0, 0xffb020, 2.5));
    for (let i = 0; i < 11; i++) {
      const star = new THREE.Mesh(new THREE.OctahedronGeometry(i % 2 ? 0.07 : 0.11),
        mat(0x000000, 1, 0, i % 2 ? 0x22e0ff : 0xff3da5, 1.8));
      star.name = `star-${i}`;
      star.position.set(-1.6 + i * 0.32, 1.32 + (i % 2 ? 0.12 : -0.05), -13.6);
      star.scale.z = 0.2;
      scene.add(star);
    }

    // ---- Pins: a convex lathe profile, so the hull matches the silhouette closely ----
    const profile = [
      [0, 0], [0.032, 0], [0.052, 0.06], [0.061, 0.115], [0.054, 0.17],
      [0.033, 0.235], [0.025, 0.275], [0.032, 0.32], [0.031, 0.355], [0.018, 0.376], [0, PIN_H],
    ].map(([r = 0, y = 0]) => new THREE.Vector2(r, y - PIN_H * 0.4));
    const pinGeo = new THREE.LatheGeometry(profile, 24);
    const pinMat = mat(0xf7f3ea, 0.25);
    const stripeMat = mat(0xd81f2a, 0.3);

    const pins: THREE.Mesh[] = [];
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col <= row; col++) {
        const pin = new THREE.Mesh(pinGeo, pinMat);
        pin.name = `pin-${pins.length + 1}`;
        pin.position.set((col - row / 2) * PIN_SPACING, PIN_H * 0.4 + 0.002, HEAD_Z - row * ROW_DEPTH);
        pin.castShadow = true;
        pin.receiveShadow = true;
        for (const [h = 0, r = 0] of [[0.258, 0.0285], [0.29, 0.0285]]) {
          const stripe = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.014, 24, 1, true), stripeMat);
          stripe.name = `${pin.name}-stripe-${h}`;
          stripe.position.y = h - PIN_H * 0.4;
          pin.add(stripe);
        }
        scene.add(pin);
        body(pin, { type: 'dynamic', mass: 1.3, friction: 0.35, restitution: 0.6 });
        tag(pin, { subject: true });
        pins.push(pin);
      }
    }

    // ---- Ball: heavy, aimed at the 1-3 pocket ----
    const ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 48, 32), mat(0x5b1fd1, 0.12, 0.35, 0x14053a));
    ball.name = 'ball';
    const startX = 0.3;
    const startZ = -0.4;
    const pocketX = 0.07;
    ball.position.set(startX, BALL_R + 0.002, startZ);
    ball.castShadow = true;
    // Finger holes and swirl bands make the rolling visible
    const holeMat = mat(0x05030a, 0.9);
    [[0, 1, 0.1], [0.3, 0.93, -0.1], [0.08, 0.92, -0.36]].forEach(([x = 0, y = 0, z = 0], i) => {
      const hole = new THREE.Mesh(new THREE.SphereGeometry(0.017, 16, 10), holeMat);
      hole.name = `finger-hole-${i}`;
      hole.position.set(x, y, z).normalize().multiplyScalar(BALL_R - 0.006);
      ball.add(hole);
    });
    for (let i = 0; i < 2; i++) {
      const band = new THREE.Mesh(new THREE.TorusGeometry(BALL_R * 0.999, 0.0035, 8, 64),
        mat(0x000000, 1, 0, i ? 0xff3da5 : 0x22e0ff, 0.9));
      band.name = `ball-band-${i}`;
      band.rotation.set(i * 1.2 + 0.4, i * 1.3 + 0.5, 0);
      ball.add(band);
    }
    scene.add(ball);
    const speed = 5.6;
    const vx = ((pocketX - startX) / (startZ - HEAD_Z)) * speed;
    body(ball, { type: 'dynamic', mass: 7.2, friction: 0.08, restitution: 0.3, velocity: [vx, 0, -speed] });
    tag(ball, { subject: true });

    // ---- Lighting ----
    scene.add(new THREE.HemisphereLight(0x9fb4ff, 0x2a1a10, 0.9));
    const key = new THREE.DirectionalLight(0xfff0dd, 1.6);
    key.position.set(2, 6, -5);
    key.target.position.set(0, 0, -7);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    const sc = key.shadow.camera;
    sc.left = -8; sc.right = 8; sc.top = 8; sc.bottom = -8; sc.near = 0.5; sc.far = 20;
    key.shadow.bias = -0.0004;
    scene.add(key, key.target);
    const deck = new THREE.SpotLight(0xffffff, 18, 7, 0.6, 0.6, 1.5);
    deck.position.set(0, 2.6, HEAD_Z + 0.8);
    deck.target.position.set(0, 0, HEAD_Z - 0.45);
    scene.add(deck, deck.target);
    for (const [x = 0, z = 0, c = 0] of [[-1.2, -3, 0x22e0ff], [1.2, -7, 0xff3da5], [-1.2, -10.5, 0x8a5cff]]) {
      const p = new THREE.PointLight(c, 3, 5);
      p.position.set(x, 0.7, z);
      scene.add(p);
    }

    // ---- Camera: a pure function of time, following the planned ball path ----
    camera.fov = 45;
    camera.near = 0.05;
    camera.far = 60;
    camera.updateProjectionMatrix();

    // The ball skids, slows to 5/7 of its launch speed as it starts rolling, then keeps that speed.
    const skidDecel = 0.19 * 9.81; // mean of ball and lane friction
    const skidTime = (speed * 2 / 7) / skidDecel;
    const skidDist = speed * skidTime - skidDecel * skidTime ** 2 / 2;
    const travelled = (t: number) => t < skidTime
      ? speed * t - skidDecel * t ** 2 / 2
      : skidDist + speed * 5 / 7 * (t - skidTime);
    const hitTime = skidTime + (startZ - HEAD_Z - 0.2 - skidDist) / (speed * 5 / 7); // about 2.7 s
    const smooth = (a: number, b: number, t: number) => THREE.MathUtils.smoothstep(t, a, b);
    const pos = new THREE.Vector3();
    const look = new THREE.Vector3();
    const finalPos = new THREE.Vector3(1.15, 1.3, HEAD_Z + 2.05);
    const finalLook = new THREE.Vector3(0, 0.08, HEAD_Z - 0.6);

    onFrame((time: number) => {
      // Stop following short of the pins so the whole rack stays in view.
      const bz = startZ - travelled(Math.min(time, hitTime));
      const followZ = Math.max(bz + 1.55, HEAD_Z + 2.5);
      const x = THREE.MathUtils.lerp(startX, pocketX, Math.min(travelled(time) / (startZ - HEAD_Z), 1));
      pos.set(x * 0.6, 0.62 + 0.25 * smooth(0.8, hitTime, time), followZ);
      look.set(x * 0.4, 0.12, Math.max(bz - 2.2, HEAD_Z - 0.45));

      // After impact, swing up and to the side to show the fallen pins.
      const k = smooth(hitTime - 0.1, hitTime + 2.4, time);
      pos.lerp(finalPos, k);
      look.lerp(finalLook, k);
      camera.position.copy(pos);
      camera.lookAt(look);
    });
  },
};
