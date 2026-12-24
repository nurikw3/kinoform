import * as THREE from 'three';

const mat = (color: number, rough = 0.6, metal = 0) =>
  new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, side: THREE.DoubleSide });

// deterministic pseudo-random in [0, 1)
const rnd = (i: number) => {
  const s = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

export default {
  id: 'laptop-mug-ball',
  title: 'A small ball knocks the mug off its coaster',
  prompt: 'A small ball rolls in and knocks the mug over.',
  duration: 3,
  fps: 30,
  aspect: 1.501,
  build({ scene, camera, body, tag }) {
    scene.background = new THREE.Color(0xf3f1ee);
    scene.add(new THREE.AmbientLight(0xffffff, 1.5));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(-1, 3, 3);
    sun.castShadow = true;
    scene.add(sun);

    // camera from photo-camera.ts, held for the whole shot
    camera.fov = 25.8;
    camera.position.set(0.02, 0.892, 0.859);
    camera.rotation.set(-0.01, -0.016, 0.002, 'YXZ');
    camera.updateProjectionMatrix();

    // table: grey top, far edge at z = -0.387
    const table = new THREE.Mesh(new THREE.BoxGeometry(3, 0.05, 1.4), mat(0xa39e97, 0.5));
    table.name = 'table';
    table.position.set(0, 0.725, 0.313);
    table.receiveShadow = true;
    scene.add(table);
    body(table, { type: 'fixed', friction: 0.6 });

    // wall behind, nearly white
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(8, 4), new THREE.MeshBasicMaterial({ color: 0xf6f4f1 }));
    wall.position.set(0, 1.2, -1.3);
    scene.add(wall);

    // blurred shelf behind on the right
    const shelf = new THREE.Group();
    shelf.name = 'shelf';
    const wood = mat(0xd6cbbb, 0.9);
    for (const x of [0.15, 0.41]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.64, 0.03), wood);
      post.position.set(x, 1.0, -1.2);
      shelf.add(post);
    }
    for (const y of [1.3, 1.22, 1.05, 0.9]) {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.012, 0.12), wood);
      plank.position.set(0.28, y, -1.2);
      shelf.add(plank);
    }
    const bookColors = [0x9fb2c4, 0xc7d3d9, 0x8c9a9a, 0xd8d2c4, 0x7f95ad];
    bookColors.forEach((c, i) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.09, 0.08), mat(c, 0.9));
      b.position.set(0.2 + i * 0.045, 1.35, -1.2);
      shelf.add(b);
    });
    scene.add(shelf);

    // desk lamp on the left: base, jointed arms, ball head
    const lamp = new THREE.Group();
    lamp.name = 'lamp';
    const steel = mat(0x8a8d90, 0.3, 0.6);
    const stick = (a: THREE.Vector3, b: THREE.Vector3, r = 0.004) => {
      const len = a.distanceTo(b);
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 8), steel);
      m.position.copy(a).add(b).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
      lamp.add(m);
    };
    const pts = [
      new THREE.Vector3(-0.52, 0.75, -1.2),
      new THREE.Vector3(-0.6, 0.92, -1.2),
      new THREE.Vector3(-0.46, 1.13, -1.2),
    ];
    for (let i = 0; i < pts.length - 1; i++) stick(pts[i], pts[i + 1]);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.042, 20, 14), mat(0x6c6f73, 0.3, 0.7));
    head.position.set(-0.45, 1.16, -1.2);
    lamp.add(head);
    scene.add(lamp);

    // laptop base (fixed)
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.018, 0.25), mat(0xdcdcde, 0.35, 0.4));
    base.name = 'laptop-base';
    base.position.set(0, 0.759, 0);
    base.castShadow = true;
    scene.add(base);
    body(base, { type: 'fixed', friction: 0.6 });
    // keys: 5 rows of 15, flat on top of the base
    const keyMat = mat(0x2b3550, 0.6);
    for (let r = 0; r < 5; r++) {
      for (let k = 0; k < 15; k++) {
        const key = new THREE.Mesh(new THREE.BoxGeometry(0.019, 0.002, 0.014), keyMat);
        key.position.set(-0.147 + k * 0.021, 0.0095, -0.105 + r * 0.019);
        base.add(key);
      }
    }
    const pad = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.001, 0.07), mat(0xcfcfd2, 0.5));
    pad.position.set(0, 0.0095, 0.075);
    base.add(pad);

    // laptop lid with the screen, tilted a little back from the hinge
    const lid = new THREE.Group();
    lid.name = 'laptop-lid';
    lid.position.set(0, 0.768, -0.125);
    lid.rotation.x = -0.18;
    const shell = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.2, 0.008), mat(0xd6d6d8, 0.35, 0.4));
    shell.position.y = 0.1;
    lid.add(shell);
    const sw = 0.325;
    const sh = 0.168;
    const sy = 0.098;
    const sz = 0.0045;
    const flat = (w: number, h: number, x: number, y: number, c: number, dz = 0) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.0006), new THREE.MeshBasicMaterial({ color: c }));
      m.position.set(x, y, sz + dz);
      lid.add(m);
    };
    flat(sw, sh, 0, sy, 0xfdfdfd); // white screen
    flat(sw, 0.006, 0, sy + sh / 2 - 0.003, 0x3a3d45, 0.0002); // menu bar
    flat(0.075, sh - 0.012, 0.125, sy - 0.006, 0xf1f1f4, 0.0002); // file tree panel
    flat(0.075, 0.004, 0.125, sy - 0.04, 0xbfc4cc, 0.0004); // selected row
    flat(0.2, 0.005, -0.045, sy + 0.058, 0xc9ced4, 0.0002); // highlighted code line
    // code lines on the left, file tree rows on the right
    const hues = [0x6b7cc4, 0x9b6bb0, 0x4c4f5c, 0x5e9a7a, 0xb0605a];
    for (let i = 0; i < 31; i++) {
      const indent = Math.floor(rnd(i) * 4) * 0.014;
      const w = 0.03 + rnd(i + 50) * 0.12;
      if (rnd(i + 90) < 0.12) continue;
      flat(w, 0.0022, -0.145 + indent + w / 2, sy + 0.064 - i * 0.0049, hues[Math.floor(rnd(i + 20) * 5)], 0.0003);
      flat(0.018, 0.0022, -0.145 + indent - 0.004, sy + 0.064 - i * 0.0049, 0x9a9da8, 0.0003);
    }
    for (let i = 0; i < 25; i++) {
      const w = 0.015 + rnd(i + 200) * 0.03;
      flat(w, 0.0022, 0.1 + w / 2 + (i % 3) * 0.006, sy + 0.064 - i * 0.0049, i % 4 ? 0x5e6b8a : 0xc0584a, 0.0003);
    }
    scene.add(lid);
    body(lid, { type: 'fixed', friction: 0.6 });

    // coaster (flat, fixed)
    const coaster = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.004, 0.085), mat(0x2d2d30, 0.6));
    coaster.name = 'coaster';
    coaster.position.set(0.268, 0.752, -0.145);
    coaster.rotation.y = 0.012;
    scene.add(coaster);
    body(coaster, { type: 'fixed', friction: 0.8 });

    // mug: hollow lathe, 0.096 high, rim 0.086 wide
    const profile = [
      [0.0, 0.0], [0.028, 0.0], [0.031, 0.004], [0.038, 0.05], [0.043, 0.096], [0.0405, 0.096],
      [0.0355, 0.05], [0.028, 0.008], [0.0, 0.007],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    const mug = new THREE.Mesh(new THREE.LatheGeometry(profile, 32), mat(0xb4553a, 0.3));
    mug.name = 'mug';
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.0055, 10, 20), mat(0xb4553a, 0.3));
    handle.position.set(0.047, 0.066, 0);
    mug.add(handle);
    mug.position.set(0.268, 0.754, -0.145);
    mug.castShadow = true;
    scene.add(mug);
    body(mug, { type: 'dynamic', mass: 0.2, friction: 0.9, restitution: 0.05 });
    tag(mug, { subject: true });

    // small ball: 4 cm across, steel, thrown in from the right (outside the frame at t = 0)
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.02, 20, 14), mat(0x9ea3a8, 0.2, 0.8));
    ball.name = 'ball';
    ball.castShadow = true;
    const T = 0.3;
    const speed = 3;
    const target = new THREE.Vector3(0.268, 0.754 + 0.075, -0.145);
    const start = target.clone().addScaledVector(new THREE.Vector3(-0.5, 0, 0.866), -speed * T);
    start.y = 0.87;
    const v = target.clone().sub(start).divideScalar(T);
    const vy = (target.y - start.y + 4.905 * T * T) / T;
    ball.position.copy(start);
    scene.add(ball);
    body(ball, { type: 'dynamic', mass: 0.15, friction: 0.4, restitution: 0.2, angularDamping: 3, velocity: [v.x, vy, v.z] });
    tag(ball, { subject: { from: 0.3, to: 0.6 } });
  },
};
