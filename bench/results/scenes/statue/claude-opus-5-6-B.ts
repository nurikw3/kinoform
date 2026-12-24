import * as THREE from 'three';

const DURATION = 7.5;
const DROP = 1.7; // the moment the curtain is released
const REVEALED = 2.8; // the curtain is on the floor, the statue is in the clear

const CURTAIN_HALF_WIDTH = 1.9;
const CURTAIN_HEIGHT = 3.8;
const CURTAIN_Z = 1.4;
const FALL = 4.4; // half of gravity, slightly reduced by air drag

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (a: number, b: number, x: number) => {
  const k = clamp01((x - a) / (b - a));
  return k * k * (3 - 2 * k);
};
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** A small procedural studio panorama, so that the gold has something to reflect. */
function makeEnvironment(): THREE.DataTexture {
  const w = 128;
  const h = 64;
  const data = new Uint16Array(w * h * 4);
  const panel = (u: number, v: number, cu: number, cv: number, ru: number, rv: number) =>
    (1 - smooth(ru * 0.7, ru, Math.abs(u - cu))) * (1 - smooth(rv * 0.7, rv, Math.abs(v - cv)));
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const u = (i + 0.5) / w;
      const v = (j + 0.5) / h;
      const glow =
        panel(u, v, 0.15, 0.66, 0.07, 0.17) * 5 +
        panel(u, v, 0.4, 0.62, 0.05, 0.2) * 4 +
        panel(u, v, 0.66, 0.68, 0.06, 0.16) * 5 +
        panel(u, v, 0.9, 0.6, 0.04, 0.2) * 3;
      const base = mix(0.12, 0.5, v);
      const k = (j * w + i) * 4;
      data[k] = THREE.DataUtils.toHalfFloat(base * 1.1 + glow);
      data[k + 1] = THREE.DataUtils.toHalfFloat(base * 0.95 + glow * 0.92);
      data[k + 2] = THREE.DataUtils.toHalfFloat(base * 0.9 + glow * 0.78);
      data[k + 3] = THREE.DataUtils.toHalfFloat(1);
    }
  }
  const texture = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.HalfFloatType);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** A winged figure holding up a star. The root mesh is its round base. */
function makeStatue(gold: THREE.Material): THREE.Mesh {
  const statue = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.52, 0.1, 48), gold);
  statue.name = 'golden statue';

  const add = (name: string, geometry: THREE.BufferGeometry, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(geometry, gold);
    mesh.name = `statue ${name}`;
    mesh.position.set(x, y, z);
    statue.add(mesh);
    return mesh;
  };

  // Gown and torso, with flutes that fade out towards the waist.
  const profile = [
    [0.001, 0.04],
    [0.42, 0.04],
    [0.39, 0.15],
    [0.31, 0.5],
    [0.25, 0.85],
    [0.25, 1.0],
    [0.17, 1.22],
    [0.21, 1.38],
    [0.22, 1.48],
    [0.18, 1.58],
    [0.08, 1.65],
    [0.065, 1.78],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const gown = new THREE.LatheGeometry(profile, 112, Math.PI);
  const p = gown.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const flute = 1 + 0.07 * Math.sin(Math.atan2(x, z) * 14) * (1 - smooth(0.5, 1.15, y));
    p.setXYZ(i, x * flute, y, z * flute * 0.82);
  }
  gown.computeVertexNormals();
  add('gown', gown, 0, 0, 0);

  add('belt', new THREE.TorusGeometry(0.17, 0.022, 12, 48), 0, 1.22, 0).rotation.x = Math.PI / 2;
  statue.children[statue.children.length - 1].scale.y = 0.85;

  add('head', new THREE.SphereGeometry(0.13, 32, 24), 0, 1.87, 0.01).scale.set(0.88, 1.15, 0.98);
  add('nose', new THREE.ConeGeometry(0.018, 0.06, 12), 0, 1.865, 0.138);
  add('hair', new THREE.SphereGeometry(0.075, 24, 16), 0, 1.93, -0.13);
  add('wreath', new THREE.TorusGeometry(0.122, 0.02, 10, 40), 0, 1.94, 0).rotation.x =
    Math.PI / 2 - 0.2;

  const limb = (name: string, a: number[], b: number[], radius: number) => {
    const from = new THREE.Vector3(a[0], a[1], a[2]);
    const to = new THREE.Vector3(b[0], b[1], b[2]);
    const direction = to.clone().sub(from);
    const middle = from.clone().add(to).multiplyScalar(0.5);
    const mesh = add(
      name,
      new THREE.CapsuleGeometry(radius, direction.length(), 8, 20),
      middle.x,
      middle.y,
      middle.z,
    );
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
  };
  limb('right upper arm', [0.19, 1.52, 0], [0.42, 1.78, 0.05], 0.052);
  limb('right forearm', [0.42, 1.78, 0.05], [0.36, 2.12, 0.1], 0.042);
  limb('left upper arm', [-0.19, 1.52, 0], [-0.44, 1.28, 0.04], 0.052);
  limb('left forearm', [-0.44, 1.28, 0.04], [-0.24, 1.06, 0.14], 0.042);

  const starShape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 0.2 : 0.085;
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    if (i === 0) starShape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else starShape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  starShape.closePath();
  const star = new THREE.ExtrudeGeometry(starShape, {
    depth: 0.03,
    bevelEnabled: true,
    bevelSize: 0.012,
    bevelThickness: 0.02,
    bevelSegments: 2,
  });
  // Low enough that the hand grips the notch between the two lower points.
  add('star', star, 0.355, 2.235, 0.085);

  for (const side of [-1, 1]) {
    for (let i = 0; i < 7; i++) {
      const angle = 0.45 + i * 0.24;
      const length = 1.15 - i * 0.09;
      const feather = add(
        `${side < 0 ? 'left' : 'right'} feather ${i + 1}`,
        new THREE.SphereGeometry(1, 20, 20),
        side * (0.08 + (Math.sin(angle) * length) / 2),
        1.42 + (Math.cos(angle) * length) / 2,
        -0.17 - i * 0.008,
      );
      feather.scale.set(0.085, length / 2, 0.028);
      feather.rotation.z = -side * angle;
    }
  }

  statue.traverse((object) => {
    object.castShadow = true;
    object.receiveShadow = true;
  });
  return statue;
}

/** Writes the shape of the falling curtain at `time` into its geometry. */
function shapeCurtain(geometry: THREE.BufferGeometry, time: number) {
  const position = geometry.getAttribute('position');
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < position.count; i++) {
    const u = uv.getX(i) * 2 - 1; // -1 left, 1 right
    const v = uv.getY(i); // 0 hem, 1 top

    // The clips in the middle open a moment before the outer ones.
    const t = Math.max(0, time - DROP - 0.07 * u * u);

    // Hanging: vertical folds and a slight breath of air.
    const folds = Math.sin(u * 26) * 0.07 + Math.sin(u * 11 + 1) * 0.03;
    const hangX = u * CURTAIN_HALF_WIDTH;
    const hangY = 0.04 + v * CURTAIN_HEIGHT;
    const hangZ =
      CURTAIN_Z + folds * (1 - 0.4 * v) + 0.02 * Math.sin(time * 1.5 + u * 3) * (1 - v);

    // Lying: the cloth has stacked up in loose zigzag layers.
    const pileX = u * 1.8 + 0.05 * Math.sin(v * 13 + u * 5);
    const pileY = 0.03 + v * (0.2 + 0.06 * Math.sin(u * 7 + v * 5) + 0.03 * Math.sin(u * 19));
    const pileZ =
      CURTAIN_Z +
      0.08 +
      0.3 * (1 - 0.35 * v) * Math.sin(v * 22 + u * 2) +
      0.06 * Math.sin(u * 9 + v * 4);

    // Every point falls freely until it reaches its place in the pile.
    const landing = Math.sqrt(Math.max(0, hangY - pileY) / FALL);
    const landed = smooth(landing, landing + 0.3, t);
    const puff = 0.12 * v * Math.sin(Math.PI * clamp01((t - landing) / 0.5));
    const billow = 0.16 * Math.sin(v * 5 - t * 6 + u * 2) * clamp01(t * 2) * (1 - landed);

    position.setXYZ(
      i,
      mix(hangX, pileX, landed),
      Math.max(hangY - FALL * t * t, pileY) + puff,
      mix(hangZ, pileZ, landed) + billow,
    );
  }
  position.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
}

export default {
  id: 'golden-statue-reveal',
  title: 'The golden statue is unveiled',
  prompt:
    'A curtain drops to the floor and uncovers a golden statue. The camera starts close and pulls back to reveal the whole stage.',
  duration: DURATION,
  fps: 30,
  aspect: 16 / 9,
  build({ scene, camera, body, tag, onFrame }) {
    scene.background = new THREE.Color(0x17121a);
    scene.environment = makeEnvironment();

    const matte = (color: number, roughness = 0.85) =>
      new THREE.MeshStandardMaterial({ color, roughness, envMapIntensity: 0.35 });
    const gold = new THREE.MeshStandardMaterial({
      color: 0xffc04a,
      metalness: 1,
      roughness: 0.24,
    });
    const brass = new THREE.MeshStandardMaterial({
      color: 0xc99a4c,
      metalness: 0.9,
      roughness: 0.38,
    });
    const plaster = matte(0x6d3540);

    const box = (
      name: string,
      size: [number, number, number],
      at: [number, number, number],
      material: THREE.Material,
    ) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
      mesh.name = name;
      mesh.position.set(...at);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      scene.add(mesh);
      return mesh;
    };

    // --- Theatre: the stage floor is at y = 0, the auditorium floor at y = -0.6 ---
    const ground = box('auditorium floor', [40, 0.2, 40], [0, -0.7, 5], matte(0x3a1c26));
    body(ground, { type: 'fixed' });
    const stage = box('stage floor', [10.36, 0.6, 6.6], [0, -0.3, 0.3], matte(0x9a6238, 0.55));
    body(stage, { type: 'fixed' });
    const seamMaterial = matte(0x4c2c18);
    for (let i = -12; i <= 12; i++) {
      const seam = box(`plank seam ${i + 13}`, [0.014, 0.004, 6.58], [i * 0.41, 0.001, 0.3], seamMaterial);
      seam.castShadow = false;
    }
    box('stage front trim', [10.36, 0.09, 0.05], [0, -0.07, 3.626], brass);

    box('backdrop', [20, 7.6, 0.2], [0, 3.2, -3.2], matte(0x24566a));
    box('left stage wall', [0.2, 6, 5.4], [-5.32, 2.4, -0.3], matte(0x1d3f50));
    box('right stage wall', [0.2, 6, 5.4], [5.32, 2.4, -0.3], matte(0x1d3f50));
    box('left proscenium', [8, 6, 0.4], [-9.2, 2.4, 2.7], plaster);
    box('right proscenium', [8, 6, 0.4], [9.2, 2.4, 2.7], plaster);
    box('proscenium header', [26.4, 5, 0.4], [0, 7.9, 2.7], plaster);
    box('left gilded pilaster', [0.36, 6, 0.16], [-5.4, 2.4, 2.98], brass);
    box('right gilded pilaster', [0.36, 6, 0.16], [5.4, 2.4, 2.98], brass);
    box('gilded lintel', [11.6, 0.36, 0.2], [0, 5.58, 3.0], brass);

    const bulb = new THREE.MeshStandardMaterial({
      color: 0xfff0cc,
      emissive: 0xffc877,
      emissiveIntensity: 1.6,
    });
    for (let i = 0; i < 11; i++) {
      const footlight = new THREE.Mesh(
        new THREE.SphereGeometry(0.08, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2),
        bulb,
      );
      footlight.name = `footlight ${i + 1}`;
      footlight.position.set((i - 5) * 0.92, 0, 3.4);
      scene.add(footlight);
    }

    // Side drapes that stay in place and frame the stage.
    const drapeMaterial = new THREE.MeshStandardMaterial({
      color: 0x8c1626,
      roughness: 0.8,
      side: THREE.DoubleSide,
      envMapIntensity: 0.35,
    });
    for (const side of [-1, 1]) {
      const geometry = new THREE.PlaneGeometry(1.2, 5.6, 72, 20);
      const p = geometry.getAttribute('position');
      for (let i = 0; i < p.count; i++) {
        p.setZ(i, 0.09 * Math.sin(p.getX(i) * 32) + 0.02 * Math.sin(p.getY(i) * 2));
      }
      geometry.computeVertexNormals();
      const drape = new THREE.Mesh(geometry, drapeMaterial);
      drape.name = side < 0 ? 'left side drape' : 'right side drape';
      drape.position.set(side * 4.58, 2.81, 2.2);
      drape.castShadow = true;
      drape.receiveShadow = true;
      scene.add(drape);
      tag(drape, { allow: ['floating'] }); // hangs from behind the header
    }

    // --- Statue on its plinth ---
    const plinth = box('plinth', [1.4, 0.7, 1.2], [0, 0.35, 0], matte(0xe6ded0, 0.5));
    body(plinth, { type: 'fixed' });
    box('plinth plaque', [0.6, 0.2, 0.02], [0, 0.36, 0.61], brass);

    const statue = makeStatue(gold);
    statue.position.set(0, 0.75, 0);
    scene.add(statue);
    body(statue, { type: 'fixed' });
    tag(statue, { subject: { from: REVEALED, to: DURATION } });

    // --- Free-standing frame that carries the curtain ---
    for (const side of [-1, 1]) {
      const label = side < 0 ? 'left' : 'right';
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 3.885, 20), brass);
      post.name = `${label} frame post`;
      post.position.set(side * 2.12, 1.9425, CURTAIN_Z);
      post.castShadow = true;
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.05, 32), brass);
      foot.name = `${label} frame foot`;
      foot.position.y = -1.9175;
      foot.castShadow = true;
      post.add(foot);
      scene.add(post);
      body(post, { type: 'fixed' });
    }
    const bar = box('frame bar', [4.4, 0.09, 0.09], [0, 3.93, CURTAIN_Z], brass);
    for (let i = 0; i < 11; i++) {
      const clip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.07, 0.06), brass);
      clip.name = `curtain clip ${i + 1}`;
      clip.position.set((i - 5) * 0.37, -0.07, 0);
      bar.add(clip);
    }
    body(bar, { type: 'fixed' });

    // --- The curtain, shaped as a function of time ---
    const curtainGeometry = new THREE.PlaneGeometry(
      CURTAIN_HALF_WIDTH * 2,
      CURTAIN_HEIGHT,
      160,
      88,
    );
    const uv = curtainGeometry.getAttribute('uv');
    const colors = new Float32Array(uv.count * 3);
    const crimson = new THREE.Color(0xb3142c);
    const hem = new THREE.Color(0xe0a63c);
    for (let i = 0; i < uv.count; i++) {
      const v = uv.getY(i);
      (v < 0.035 || v > 0.975 ? hem : crimson).toArray(colors, i * 3);
    }
    curtainGeometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const curtain = new THREE.Mesh(
      curtainGeometry,
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.65,
        side: THREE.DoubleSide,
        envMapIntensity: 0.4,
      }),
    );
    curtain.name = 'curtain';
    curtain.castShadow = true;
    curtain.receiveShadow = true;
    curtain.frustumCulled = false;
    shapeCurtain(curtainGeometry, 0);
    scene.add(curtain);
    tag(curtain, { subject: { from: 0, to: DROP }, allow: ['floating'] });

    // --- Light ---
    scene.add(new THREE.HemisphereLight(0xffeedd, 0x4a2c2c, 0.7));

    const fill = new THREE.DirectionalLight(0xffe2c4, 0.7);
    fill.position.set(-5, 4, 10);
    scene.add(fill);

    const spot = (
      color: number,
      from: [number, number, number],
      to: [number, number, number],
      angle: number,
    ) => {
      const light = new THREE.SpotLight(color, 0, 0, angle, 0.6, 2);
      light.position.set(...from);
      light.target.position.set(...to);
      scene.add(light, light.target);
      return light;
    };
    const key = spot(0xfff0d8, [3, 6.5, 10], [0, 1.8, 0], 0.36);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.near = 2;
    key.shadow.camera.far = 25;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
    const rimLeft = spot(0xffc98a, [-3.8, 4.9, -2.2], [0, 2, 0], 0.5);
    const rimRight = spot(0x9fd4ff, [3.8, 4.9, -2.2], [0, 2, 0], 0.5);

    const halo = new THREE.PointLight(0xffb765, 0, 0, 2);
    halo.position.set(0, 2.2, -1.9);
    scene.add(halo);

    onFrame((time) => {
      shapeCurtain(curtainGeometry, time);

      // The lights swell as the statue appears.
      const reveal = smooth(DROP, DROP + 1.6, time);
      key.intensity = mix(360, 580, reveal);
      rimLeft.intensity = mix(20, 90, reveal);
      rimRight.intensity = mix(15, 60, reveal);
      halo.intensity = mix(3, 16, reveal);

      // Close on the folds first, then back until the whole stage is in view.
      const pull = smooth(0.3, 5.9, time);
      camera.fov = 40;
      camera.near = 0.1;
      camera.far = 80;
      camera.position.set(mix(0.5, 0, pull), mix(1.9, 2.6, pull), mix(5.2, 14.8, pull));
      camera.lookAt(0, mix(1.9, 2.35, pull), mix(CURTAIN_Z, 0, pull));
      camera.updateProjectionMatrix();
    });
  },
};
