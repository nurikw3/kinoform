import * as THREE from 'three';

const POLE_TOP = 7.3;
const FLAG_W = 1.8;
const FLAG_H = 1.14;
const HOIST_X = 0.11;
const START_Y = 2.35; // top edge of the flag; the bottom clip clears the cleat
const END_Y = 7.1;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const ease = (v: number) => {
  const x = clamp01(v);
  return x * x * x * (x * (x * 6 - 15) + 10);
};

export default {
  id: 'flag-raising',
  title: 'Raising the flag',
  prompt: 'A flag is raised up a pole. The camera starts low and rises with the flag.',
  duration: 8,
  fps: 30,
  aspect: 16 / 9,
  build({ scene, camera, body, tag, onFrame }) {
    scene.background = new THREE.Color(0x9fcbea);
    scene.fog = new THREE.Fog(0x9fcbea, 18, 60);

    const sun = new THREE.DirectionalLight(0xfff0d6, 2.4);
    sun.position.set(4, 10, 7);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 10, bottom: -6, near: 1, far: 30 });
    scene.add(sun, new THREE.HemisphereLight(0xcfe6ff, 0x5d7a3a, 1.3));

    const mat = (color: number, roughness = 0.85, metalness = 0) =>
      new THREE.MeshStandardMaterial({ color, roughness, metalness });

    const add = (
      name: string,
      geometry: THREE.BufferGeometry,
      material: THREE.Material,
      x: number,
      y: number,
      z: number,
      parent: THREE.Object3D = scene,
    ) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = name;
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    };

    const ground = add('ground', new THREE.BoxGeometry(120, 0.2, 120), mat(0x6f9a48), 0, -0.1, 0);
    body(ground, { type: 'fixed' });

    const step = add('lower plinth', new THREE.CylinderGeometry(0.75, 0.8, 0.18, 40), mat(0xaaa69c), 0, 0.09, 0);
    body(step, { type: 'fixed' });
    const plinth = add('upper plinth', new THREE.CylinderGeometry(0.48, 0.52, 0.18, 40), mat(0xc4c0b5), 0, 0.27, 0);
    body(plinth, { type: 'fixed' });

    const metal = mat(0xd5d9de, 0.35, 0.6);
    const brass = mat(0xe2b443, 0.3, 0.7);
    const poleLength = POLE_TOP - 0.36;
    const pole = add(
      'flagpole',
      new THREE.CylinderGeometry(0.045, 0.065, poleLength, 24),
      metal,
      0,
      0.36 + poleLength / 2,
      0,
    );
    body(pole, { type: 'fixed' });
    add('finial', new THREE.SphereGeometry(0.11, 24, 16), brass, 0, POLE_TOP + 0.09, 0);
    add('pulley arm', new THREE.BoxGeometry(0.22, 0.05, 0.05), brass, 0, POLE_TOP - 0.07, 0);

    const ropeMat = mat(0xf1ead8);
    const ropeLength = POLE_TOP - 0.07 - 1.15;
    for (const [name, x] of [['flag rope', HOIST_X - 0.015], ['return rope', -(HOIST_X - 0.015)]] as const) {
      add(name, new THREE.CylinderGeometry(0.008, 0.008, ropeLength, 8), ropeMat, x, 1.15 + ropeLength / 2, 0);
    }
    add('cleat', new THREE.BoxGeometry(0.24, 0.05, 0.08), brass, 0, 1.15, 0);
    const knot = add('rope knot', new THREE.SphereGeometry(0.035, 16, 12), mat(0xb9a57e), -(HOIST_X - 0.015), 6.5, 0);

    const flag = new THREE.Group();
    flag.name = 'flag';
    flag.position.set(HOIST_X, START_Y, 0);
    scene.add(flag);

    const stripes = [0x0f7c8c, 0xf6edd6, 0xe4573d].map((color, i) => {
      const geometry = new THREE.PlaneGeometry(FLAG_W, FLAG_H / 3, 48, 4);
      geometry.translate(FLAG_W / 2, -FLAG_H / 6 - (i * FLAG_H) / 3, 0);
      const material = new THREE.MeshStandardMaterial({ color, roughness: 0.8, side: THREE.DoubleSide });
      add(`flag stripe ${i + 1}`, geometry, material, 0, 0, 0, flag);
      return { geometry, rest: Float32Array.from(geometry.attributes.position.array) };
    });
    add('top clip', new THREE.BoxGeometry(0.05, 0.05, 0.03), brass, 0, -0.03, 0, flag);
    add('bottom clip', new THREE.BoxGeometry(0.05, 0.05, 0.03), brass, 0, -FLAG_H + 0.03, 0, flag);
    tag(flag, { subject: true });

    const bushGeometry = new THREE.IcosahedronGeometry(1, 2);
    const bushColors = [mat(0x4f7f3a), mat(0x3f6e38), mat(0x5d8c3f)];
    const bushes = [
      [-9, -10, 1.6], [-6.5, -12, 1.1], [-3, -15, 1.8], [3.5, -14, 1.3],
      [7, -11, 1.9], [10.5, -13, 1.4], [-13, -7, 2], [14, -8, 1.7],
    ];
    bushes.forEach(([x, z, r], i) => {
      const bush = add(`bush ${i + 1}`, bushGeometry, bushColors[i % 3], x, r * 0.75, z);
      bush.scale.setScalar(r);
    });

    camera.fov = 42;
    camera.updateProjectionMatrix();

    onFrame((time) => {
      const lift = ease((time - 0.6) / 6.2);
      const top = THREE.MathUtils.lerp(START_Y, END_Y, lift);
      flag.position.y = top;
      knot.position.y = 6.6 - (top - START_Y) * 0.92;

      // The wind picks up as the flag gets higher.
      const wind = 0.65 + 0.35 * lift;
      for (const { geometry, rest } of stripes) {
        const position = geometry.attributes.position;
        for (let i = 0; i < position.count; i++) {
          const u = rest[i * 3] / FLAG_W;
          const y = rest[i * 3 + 1];
          const phase = u * 8.5 - time * 7 + y * 1.6;
          position.setXYZ(
            i,
            rest[i * 3] * (0.94 + 0.04 * wind),
            y - u * u * 0.22 * (1.15 - wind) + u * 0.035 * Math.sin(phase * 0.7),
            u * wind * (0.16 * Math.sin(phase) + 0.04 * Math.sin(u * 15 - time * 11)),
          );
        }
        position.needsUpdate = true;
        geometry.computeVertexNormals();
        geometry.computeBoundingBox();
        geometry.computeBoundingSphere();
      }

      const rise = ease((time - 0.8) / 6.6);
      camera.position.set(
        THREE.MathUtils.lerp(2.3, 2.7, rise),
        THREE.MathUtils.lerp(0.55, 4.9, rise),
        THREE.MathUtils.lerp(5.8, 6.4, rise),
      );
      camera.lookAt(0.65, top - FLAG_H / 2 - 0.1 * lift, 0);
    });
  },
};
