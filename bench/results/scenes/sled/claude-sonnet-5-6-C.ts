import * as THREE from 'three';

export default {
  id: 'sled-vs-snowman',
  title: 'Sled meets snowman',
  prompt: 'A sled slides down a snowy slope and ploughs into a snowman, knocking it apart. The camera follows behind the sled.',
  duration: 6,
  fps: 30,
  aspect: 16 / 9,
  build({ scene, camera, body, tag, onFrame }: any) {
    scene.background = new THREE.Color(0xa9c6e2);
    scene.fog = new THREE.Fog(0xa9c6e2, 22, 55);

    const sun = new THREE.DirectionalLight(0xfff0d8, 2.2);
    sun.position.set(7, 12, 6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -18, right: 18, top: 18, bottom: -18, near: 1, far: 45 });
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.02;
    scene.add(sun, new THREE.HemisphereLight(0xdcecff, 0x8a93a8, 1.1));

    const mat = (color: number, roughness = 0.85) =>
      new THREE.MeshStandardMaterial({ color, roughness });
    const snow = mat(0xf1f5fb, 0.95);
    const wood = mat(0x9a5a2c, 0.7);
    const red = mat(0xc0282d, 0.5);
    const coal = mat(0x1d1d22, 0.8);
    const carrot = mat(0xf07b1d, 0.7);
    const pine = mat(0x2f5c45, 0.9);

    const mesh = (
      name: string,
      geometry: THREE.BufferGeometry,
      material: THREE.Material | THREE.Material[],
    ) => {
      const m = new THREE.Mesh(geometry, material);
      m.name = name;
      m.castShadow = true;
      m.receiveShadow = true;
      return m;
    };

    // Ground from the far end of the run-out uphill towards +z: [angle, run, friction].
    const slopeAngle = THREE.MathUtils.degToRad(18);
    const pieces: [number, number, number][] = [
      [0, 27, 0.6],
      [0, 3, 0.05],
      [slopeAngle * 0.2, 0.7, 0.08],
      [slopeAngle * 0.4, 0.7, 0.08],
      [slopeAngle * 0.6, 0.7, 0.08],
      [slopeAngle * 0.8, 0.7, 0.08],
      [slopeAngle, 16, 0.08],
    ];
    const profile: { z0: number; z1: number; y0: number; angle: number }[] = [];
    let z = -30;
    let y = 0;
    pieces.forEach(([angle, run, friction], i) => {
      const z0 = z;
      const z1 = z + run;
      profile.push({ z0, z1, y0: y, angle });

      const rise = Math.tan(angle) * run;
      const ground = mesh(
        `snow ground ${i}`,
        new THREE.BoxGeometry(24, 0.6, run / Math.cos(angle)),
        snow,
      );
      ground.castShadow = false;
      ground.rotation.x = -angle;
      ground.position.set(
        0,
        y + rise / 2 - 0.3 * Math.cos(angle),
        (z0 + z1) / 2 + 0.3 * Math.sin(angle),
      );
      scene.add(ground);
      body(ground, { type: 'fixed', friction });

      z = z1;
      y += rise;
    });

    const heightAt = (at: number) => {
      const p = profile.find((s) => at >= s.z0 && at <= s.z1) ?? profile[profile.length - 1];
      return p.y0 + Math.tan(p.angle) * (at - p.z0);
    };

    // Toboggan side profile as [forward, up]. It is convex, so the collider matches it.
    const outline: [number, number][] = [
      [-0.62, -0.17],
      [-0.55, -0.21],
      [0.45, -0.21],
      [0.66, -0.17],
      [0.82, -0.08],
      [0.9, 0.04],
      [0.82, 0.06],
      [-0.62, 0.03],
    ];
    const hull = new THREE.ExtrudeGeometry(
      new THREE.Shape(outline.map(([u, v]) => new THREE.Vector2(u, v))),
      { depth: 0.68, bevelEnabled: false },
    );
    hull.translate(0, 0, -0.34);
    hull.rotateY(Math.PI / 2); // forward becomes -z, downhill
    const sled = mesh('sled', hull, [red, wood]);

    const part = (
      name: string,
      size: [number, number, number],
      pos: [number, number, number],
      material: THREE.Material,
    ) => {
      const m = mesh(name, new THREE.BoxGeometry(...size), material);
      m.position.set(...pos);
      sled.add(m);
    };
    for (const side of [-1, 1]) {
      part(`side rail ${side}`, [0.06, 0.07, 1.15], [side * 0.3, 0.08, -0.05], red);
    }
    part('front bar', [0.66, 0.07, 0.07], [0, 0.09, -0.66], red);
    part('gift', [0.34, 0.28, 0.34], [0, 0.185, 0.2], mat(0x2e7d4f, 0.6));
    part('ribbon', [0.36, 0.29, 0.07], [0, 0.19, 0.2], mat(0xf2c14e, 0.4));

    const startZ = 9.8;
    const lift = 0.215;
    sled.position.set(
      0,
      heightAt(startZ) + lift * Math.cos(slopeAngle),
      startZ - lift * Math.sin(slopeAngle),
    );
    sled.rotation.x = -slopeAngle;
    scene.add(sled);
    body(sled, {
      type: 'dynamic',
      mass: 22,
      friction: 0.03,
      restitution: 0,
      velocity: [0, -Math.sin(slopeAngle), -Math.cos(slopeAngle)],
      angularDamping: 0.4,
    });
    tag(sled, { subject: true });

    // A sphere cut flat at top and bottom, with cap points only on the rim for a clean collider.
    const snowballGeometry = (r: number) => {
      const around = 20;
      const down = 12;
      const cut = Math.acos(0.88);
      const positions: number[] = [];
      const normals: number[] = [];
      const indices: number[] = [];
      const addRing = (theta: number, capNormal?: number) => {
        const first = positions.length / 3;
        for (let j = 0; j < around; j++) {
          const phi = (j / around) * Math.PI * 2;
          const nx = Math.sin(theta) * Math.cos(phi);
          const ny = Math.cos(theta);
          const nz = Math.sin(theta) * Math.sin(phi);
          positions.push(r * nx, r * ny, r * nz);
          if (capNormal === undefined) normals.push(nx, ny, nz);
          else normals.push(0, capNormal, 0);
        }
        return first;
      };

      for (let i = 0; i <= down; i++) addRing(cut + (i / down) * (Math.PI - 2 * cut));
      for (let i = 0; i < down; i++) {
        for (let j = 0; j < around; j++) {
          const a = i * around + j;
          const b = i * around + ((j + 1) % around);
          indices.push(a, b, a + around, b, b + around, a + around);
        }
      }
      const top = addRing(cut, 1);
      const bottom = addRing(Math.PI - cut, -1);
      for (let j = 1; j < around - 1; j++) {
        indices.push(top, top + j + 1, top + j);
        indices.push(bottom, bottom + j, bottom + j + 1);
      }

      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
      geometry.setIndex(indices);
      return geometry;
    };

    // Flat top and bottom let the stack stand still until hit.
    const snowball = (name: string, r: number, centerY: number, mass: number) => {
      const ball = mesh(name, snowballGeometry(r), snow);
      ball.position.set(0.08, centerY, -1.5);
      scene.add(ball);
      return { ball, mass };
    };
    const base = snowball('snowman base', 0.5, 0.441, 8);
    const torso = snowball('snowman torso', 0.36, 1.2, 5);
    const head = snowball('snowman head', 0.25, 1.74, 2.5);

    const dot = (parent: THREE.Mesh, name: string, x: number, yy: number, zz: number) => {
      const d = mesh(name, new THREE.SphereGeometry(0.035, 8, 6), coal);
      d.position.set(x, yy, zz);
      parent.add(d);
    };
    // The face looks uphill, towards the sled and camera.
    dot(head.ball, 'left eye', -0.09, 0.07, 0.22);
    dot(head.ball, 'right eye', 0.09, 0.07, 0.22);
    const nose = mesh('carrot nose', new THREE.ConeGeometry(0.045, 0.26, 10), carrot);
    nose.rotation.x = Math.PI / 2;
    nose.position.set(0, -0.01, 0.35);
    head.ball.add(nose);
    dot(torso.ball, 'top button', 0, 0.12, 0.33);
    dot(torso.ball, 'middle button', 0, -0.01, 0.35);
    dot(torso.ball, 'bottom button', 0, -0.14, 0.32);
    for (const side of [-1, 1]) {
      const arm = mesh(`stick arm ${side}`, new THREE.CylinderGeometry(0.04, 0.045, 0.4, 8), wood);
      arm.position.set(side * 0.5, 0.11, 0);
      arm.rotation.z = -side * 1.1;
      torso.ball.add(arm);
    }

    for (const { ball, mass } of [base, torso, head]) {
      body(ball, { type: 'dynamic', mass, friction: 0.5, restitution: 0, angularDamping: 0.8 });
      tag(ball, { subject: { from: 0, to: 4 } });
    }

    const hat = mesh('top hat', new THREE.CylinderGeometry(0.24, 0.24, 0.04, 20), coal);
    hat.position.set(0.08, 1.982, -1.5);
    const crown = mesh('hat crown', new THREE.CylinderGeometry(0.15, 0.16, 0.24, 20), coal);
    crown.position.y = 0.14;
    hat.add(crown);
    scene.add(hat);
    body(hat, { type: 'dynamic', mass: 0.4, friction: 0.6, angularDamping: 0.5 });

    // Pine trees along both sides of the run.
    for (let i = 0; i < 24; i++) {
      const side = i % 2 ? 1 : -1;
      const tz = 16 - Math.floor(i / 2) * 2.7 - (side > 0 ? 1.1 : 0);
      const tx = side * (4.6 + ((i * 7) % 5) * 0.6);
      const s = 0.8 + ((i * 3) % 4) * 0.18;
      const tree = new THREE.Group();
      tree.name = `pine tree ${i}`;
      const trunk = mesh(`trunk ${i}`, new THREE.CylinderGeometry(0.12, 0.16, 0.8, 8), wood);
      trunk.position.y = 0.3;
      tree.add(trunk);
      for (let k = 0; k < 3; k++) {
        const cone = mesh(`boughs ${i}-${k}`, new THREE.ConeGeometry(0.9 - k * 0.2, 1, 10), pine);
        cone.position.y = 1 + k * 0.55;
        tree.add(cone);
      }
      tree.scale.setScalar(s);
      tree.position.set(tx, heightAt(tz), tz);
      scene.add(tree);
    }

    camera.fov = 50;
    camera.updateProjectionMatrix();

    onFrame(() => {
      const s = sled.position;
      let cz = s.z + 4.3;
      // Ease to a stop after the hit so the scattering pieces stay in view.
      const ease = 3.2;
      if (cz < ease) cz = ease - 1.8 * (1 - Math.exp(-(ease - cz) / 1.8));
      const cy = Math.max(s.y + 2.1, heightAt(cz) + 1.9);
      camera.position.set(s.x * 0.5 + 0.35, cy, cz);
      camera.lookAt(s.x * 0.6, s.y + 0.35, Math.max(s.z - 2.2, -7));
    });
  },
};
