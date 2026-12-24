import * as THREE from 'three';

export default {
  id: 'statue-unveiling',
  title: 'The golden statue is unveiled',
  prompt: 'A curtain drops to the floor and uncovers a golden statue. The camera starts close and pulls back to reveal the whole stage.',
  duration: 8,
  fps: 30,
  aspect: 16 / 9,
  build({ scene, camera, tag, onFrame }) {
    scene.background = new THREE.Color(0x0d0a12);
    camera.fov = 40;
    camera.updateProjectionMatrix();

    const mat = (color: number, roughness = 0.8, metalness = 0) =>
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

    // Stage and auditorium
    const woods = [mat(0x7a4a28, 0.6), mat(0x6b3f22, 0.6), mat(0x85532e, 0.6)];
    for (let i = 0; i < 25; i++) {
      add(`plank ${i}`, new THREE.BoxGeometry(0.438, 0.12, 5.8), woods[i % 3], -5.28 + i * 0.44, -0.06, -0.1);
    }
    add('stage base', new THREE.BoxGeometry(11, 0.88, 5.8), mat(0x2a1710), 0, -0.56, -0.1);
    const gilt = mat(0xb98a2e, 0.35, 0.6);
    add('stage trim', new THREE.BoxGeometry(11, 0.08, 0.06), gilt, 0, -0.14, 2.83);
    add('house floor', new THREE.BoxGeometry(24, 0.1, 14), mat(0x1c1016), 0, -1.05, 5);
    add('back wall', new THREE.BoxGeometry(11.4, 6.6, 0.2), mat(0x182247), 0, 2.3, -3.1);

    // Side drapes, valance and proscenium arch
    const velvet = mat(0x5e0d1c, 0.95);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 7; i++) {
        add(`side drape ${side} ${i}`, new THREE.CylinderGeometry(0.17, 0.21, 5.2, 12), velvet,
          side * (3.5 + i * 0.25), 2.6, -2.55 + (i % 2) * 0.14);
      }
      add(`column ${side}`, new THREE.BoxGeometry(0.55, 6.4, 0.55), mat(0x3b2418), side * 5.55, 2.2, 2.55);
      add(`column band ${side}`, new THREE.BoxGeometry(0.66, 0.2, 0.66), gilt, side * 5.55, 4.9, 2.55);
    }
    add('arch beam', new THREE.BoxGeometry(11.65, 0.45, 0.6), mat(0x3b2418), 0, 5.6, 2.55);
    for (let i = 0; i < 22; i++) {
      add(`valance ${i}`, new THREE.SphereGeometry(0.29, 16, 12), velvet, -5.04 + i * 0.48, 5.3, 2.5)
        .scale.set(1, 1.15, 0.45);
    }

    const bulb = new THREE.MeshBasicMaterial({ color: 0xffd58a });
    for (let i = 0; i < 13; i++) {
      add(`footlight ${i}`, new THREE.SphereGeometry(0.06, 12, 8), bulb, -4.8 + i * 0.8, 0.05, 2.65);
    }

    const seat = mat(0x3a0c14, 0.9);
    for (let row = 0; row < 3; row++) {
      for (let i = 0; i < 12; i++) {
        const x = -4.95 + i * 0.9;
        add(`seat ${row} ${i}`, new THREE.BoxGeometry(0.7, 0.7, 0.18), seat, x, -0.65, 4.2 + row * 1.2);
      }
    }

    // Statue
    const statue = new THREE.Group();
    statue.name = 'golden statue';
    scene.add(statue);
    const gold = new THREE.MeshStandardMaterial({
      color: 0xffc43d, metalness: 0.65, roughness: 0.28, emissive: 0x4a2c00,
    });
    const marble = mat(0xd9d3c7, 0.4);

    add('plinth', new THREE.CylinderGeometry(0.66, 0.72, 0.2, 40), marble, 0, 0.1, 0, statue);
    add('pedestal', new THREE.CylinderGeometry(0.46, 0.52, 0.6, 40), marble, 0, 0.5, 0, statue);
    add('pedestal cap', new THREE.CylinderGeometry(0.58, 0.54, 0.12, 40), marble, 0, 0.86, 0, statue);

    const gown = [[0, 0], [0.42, 0], [0.36, 0.2], [0.24, 0.6], [0.16, 0.94], [0.14, 1.02], [0, 1.02]]
      .map(([r, y]) => new THREE.Vector2(r, y));
    add('gown', new THREE.LatheGeometry(gown, 40), gold, 0, 0.92, 0, statue);
    add('torso', new THREE.CylinderGeometry(0.22, 0.14, 0.46, 24), gold, 0, 2.14, 0, statue).scale.z = 0.7;
    add('shoulders', new THREE.SphereGeometry(0.22, 24, 16), gold, 0, 2.36, 0, statue).scale.set(1, 0.5, 0.7);
    add('neck', new THREE.CylinderGeometry(0.06, 0.07, 0.16, 16), gold, 0, 2.5, 0, statue);
    add('head', new THREE.SphereGeometry(0.15, 32, 24), gold, 0, 2.69, 0, statue).scale.y = 1.15;
    add('hair bun', new THREE.SphereGeometry(0.09, 20, 14), gold, 0, 2.76, -0.14, statue);

    const up = new THREE.Vector3(0, 1, 0);
    const limb = (name: string, a: number[], b: number[]) => {
      const start = new THREE.Vector3(...a);
      const dir = new THREE.Vector3(...b).sub(start);
      const mid = start.clone().addScaledVector(dir, 0.5);
      add(name, new THREE.CapsuleGeometry(0.055, dir.length(), 6, 14), gold, mid.x, mid.y, mid.z, statue)
        .quaternion.setFromUnitVectors(up, dir.normalize());
    };
    limb('raised upper arm', [0.2, 2.34, 0], [0.45, 2.55, 0.03]);
    limb('raised forearm', [0.45, 2.55, 0.03], [0.46, 2.94, 0.08]);
    limb('lowered upper arm', [-0.2, 2.34, 0], [-0.37, 2.02, 0.02]);
    limb('lowered forearm', [-0.37, 2.02, 0.02], [-0.34, 1.73, 0.18]);
    add('laurel wreath', new THREE.TorusGeometry(0.17, 0.035, 12, 40), gold, 0.46, 3.11, 0.08, statue);

    // The opening close-up crops the pedestal on purpose
    tag(statue, { subject: { from: 4.5, to: 8 } });

    // Curtain rail, hung from the flies
    const CZ = 0.95;
    const H = 3.4;
    const rail = add('curtain rail', new THREE.CylinderGeometry(0.045, 0.045, 3.1, 16), gilt, 0, H + 0.04, CZ);
    rail.rotation.z = Math.PI / 2;
    tag(rail, { allow: ['floating'] });
    for (const side of [-1, 1]) {
      const wire = add(`rail wire ${side}`, new THREE.CylinderGeometry(0.012, 0.012, 2.0, 8), gilt,
        side * 1.5, H + 1.04, CZ);
      tag(wire, { allow: ['floating'] });
    }

    // Curtain
    const geometry = new THREE.PlaneGeometry(2.8, H, 100, 140);
    const pos = geometry.attributes.position;
    const rest = Float32Array.from(pos.array);
    const colors = new Float32Array(pos.count * 3);
    const red = new THREE.Color(0x9e1228);
    const hem = new THREE.Color(0xd9a536);
    for (let i = 0; i < pos.count; i++) {
      const h = rest[i * 3 + 1] + H / 2;
      (h < 0.12 || h > H - 0.09 ? hem : red).toArray(colors, i * 3);
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const curtain = add('falling curtain', geometry,
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }),
      0, 0, CZ);
    tag(curtain, { subject: { from: 0, to: 1.4 } });

    const poseCurtain = (time: number) => {
      for (let i = 0; i < pos.count; i++) {
        const x = rest[i * 3];
        const h = rest[i * 3 + 1] + H / 2;
        // The middle lets go first, the edges follow
        const tau = Math.max(0, time - 1.2 - 0.09 * Math.abs(x));
        const drop = 3.6 * tau * tau;
        const floor = 0.02 + 0.2 * (h / H) + 0.035 * (1 + Math.cos(h * 11 + x * 3));
        const landed = THREE.MathUtils.smoothstep(drop - (h - floor), -0.15, 0.35)
          * THREE.MathUtils.smoothstep(tau, 0, 0.3);
        const falling = Math.min(1, tau * 2) * (1 - landed);

        const y = Math.max(h - drop, THREE.MathUtils.lerp(Math.min(h, floor), floor, landed));
        const pleat = 0.075 * Math.sin(x * 15) * (1 - 0.6 * landed);
        const billow = 0.22 * falling * Math.sin((Math.PI * h) / H) * (1 + 0.4 * Math.sin(x * 4 + time * 9));
        const fold = landed * (0.12 + 0.3 * Math.sin(h * 8.5 + 0.8 * Math.sin(x * 2.3)));

        pos.setXYZ(i, x * (1 + 0.1 * landed * (h / H)), y, pleat + billow + fold);
      }
      pos.needsUpdate = true;
      geometry.computeVertexNormals();
      geometry.computeBoundingSphere();
      geometry.computeBoundingBox();
    };
    poseCurtain(0);

    // Lights
    scene.add(new THREE.HemisphereLight(0xbfc8ff, 0x3a2418, 0.7));
    const key = new THREE.DirectionalLight(0xfff0dc, 1.6);
    key.position.set(3, 7, 8);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 25 });
    scene.add(key);

    const spot = new THREE.SpotLight(0xffe2a8, 40, 14, 0.36, 0.55, 2);
    spot.position.set(0, 5.3, 2.2);
    spot.target.position.set(0, 1.6, 0);
    scene.add(spot, spot.target);

    const glint = new THREE.PointLight(0xffb45a, 6, 6, 2);
    glint.position.set(-1.3, 2.6, 0.6);
    scene.add(glint);

    const from = new THREE.Vector3(0.45, 2.15, 3.7);
    const to = new THREE.Vector3(0, 2.7, 13.2);
    const lookFrom = new THREE.Vector3(0, 2.1, 0.4);
    const lookTo = new THREE.Vector3(0, 1.93, 0);
    const look = new THREE.Vector3();

    onFrame((time) => {
      poseCurtain(time);
      spot.intensity = 40 + 45 * THREE.MathUtils.smoothstep(time, 1.6, 3);
      const k = THREE.MathUtils.smootherstep(time, 2.6, 7.2);
      camera.position.lerpVectors(from, to, k);
      look.lerpVectors(lookFrom, lookTo, k);
      camera.lookAt(look);
    });
  },
};
