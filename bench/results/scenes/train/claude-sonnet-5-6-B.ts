import * as THREE from 'three';

export default {
  id: 'toy-train-wall-crash',
  title: 'Toy train crashes through a block wall',
  prompt: 'A toy train drives along a straight track and crashes through a wall of blocks. The camera travels alongside the train.',
  duration: 6,
  fps: 30,
  aspect: 16 / 9,
  build({ scene, camera, body, tag, onFrame }) {
    scene.background = new THREE.Color(0xcfe3ee);

    const mat = (color: number, roughness = 0.6) =>
      new THREE.MeshStandardMaterial({ color, roughness });

    const add = (
      parent: THREE.Object3D,
      name: string,
      geometry: THREE.BufferGeometry,
      material: THREE.Material,
      x: number,
      y: number,
      z: number,
    ) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = name;
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    };
    const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
    const cylinder = (r: number, h: number) => new THREE.CylinderGeometry(r, r, h, 28);

    // Lights
    const sun = new THREE.DirectionalLight(0xfff2dd, 2.4);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -6;
    sun.shadow.camera.right = 6;
    sun.shadow.camera.top = 6;
    sun.shadow.camera.bottom = -6;
    sun.shadow.camera.far = 30;
    sun.shadow.bias = -0.0005;
    scene.add(sun, sun.target, new THREE.HemisphereLight(0xffffff, 0x8a7a60, 1.1));

    // Ground: its top is at y = 0
    const floor = add(scene, 'floor', box(40, 0.2, 16), mat(0x8fb573, 0.95), 2, -0.1, 0);
    floor.castShadow = false;
    body(floor, { type: 'fixed', friction: 0 });

    // Track (visual only, so the wall and train rest on one flat surface)
    for (let i = 0; i < 80; i++) {
      add(scene, `sleeper-${i}`, box(0.14, 0.008, 0.82), mat(0x7a5635, 0.9), -10 + i * 0.3, 0.004, 0);
    }
    for (const side of [-1, 1]) {
      add(scene, `rail-${side}`, box(24, 0.008, 0.05), mat(0x777d85, 0.35), 2, 0.008, side * 0.25);
    }

    // Scenery behind the track, to show the travel
    for (let i = 0; i < 16; i++) {
      const x = -9 + i * 1.5;
      const z = -2.4 - (i % 3) * 0.7;
      add(scene, `trunk-${i}`, cylinder(0.07, 0.4), mat(0x80572f), x, 0.2, z);
      add(scene, `crown-${i}`, new THREE.ConeGeometry(0.34, 0.8 + (i % 2) * 0.25, 16), mat(0x3f7d4a), x, 0.75, z);
    }

    // Train: one rigid body, engine first, travelling towards +x
    const red = mat(0xc9362f, 0.4);
    const blue = mat(0x2d5f9e, 0.4);
    const yellow = mat(0xf0b72f, 0.4);
    const green = mat(0x2f8a5b, 0.4);
    const dark = mat(0x2b2d33, 0.5);

    const train = add(scene, 'train', box(1.0, 0.1, 0.42), dark, -5, 0.241, 0);

    const boiler = add(train, 'boiler', cylinder(0.19, 0.62), red, 0.16, 0.24, 0);
    boiler.rotation.z = Math.PI / 2;
    add(train, 'cab', box(0.36, 0.5, 0.44), blue, -0.32, 0.3, 0);
    add(train, 'cab-roof', box(0.46, 0.07, 0.54), yellow, -0.32, 0.585, 0);
    add(train, 'chimney', cylinder(0.07, 0.22), dark, 0.34, 0.53, 0);
    add(train, 'chimney-cap', cylinder(0.1, 0.05), yellow, 0.34, 0.665, 0);
    add(train, 'dome', cylinder(0.08, 0.1), yellow, 0.08, 0.46, 0);
    add(train, 'bumper', box(0.1, 0.14, 0.52), yellow, 0.55, 0, 0);
    // Low plow, so fallen blocks are pushed aside instead of wedging under the engine
    add(train, 'plow', box(0.08, 0.12, 0.52), red, 0.55, -0.13, 0);
    for (const side of [-1, 1]) {
      add(train, `window-${side}`, box(0.2, 0.18, 0.012), mat(0xbfe6ff, 0.2), -0.32, 0.38, side * 0.224);
    }

    const wheels: THREE.Mesh[] = [];
    const addWheels = (x: number) => {
      for (const side of [-1, 1]) {
        const n = wheels.length;
        const wheel = add(train, `wheel-${n}`, cylinder(0.14, 0.07), dark, x, -0.101, side * 0.25);
        wheel.rotation.x = Math.PI / 2;
        add(wheel, `spoke-${n}`, box(0.2, 0.012, 0.035), yellow, 0, side * 0.035, 0);
        wheels.push(wheel);
      }
    };
    addWheels(-0.32);
    addWheels(0.3);

    [
      { x: -1.04, paint: green, cargo: yellow },
      { x: -1.98, paint: yellow, cargo: red },
    ].forEach(({ x, paint, cargo }, i) => {
      add(train, `coupler-${i}`, box(0.16, 0.05, 0.07), dark, x + 0.47, 0, 0);
      add(train, `wagon-bed-${i}`, box(0.8, 0.1, 0.42), dark, x, 0, 0);
      add(train, `wagon-body-${i}`, box(0.76, 0.22, 0.44), paint, x, 0.16, 0);
      add(train, `cargo-a-${i}`, box(0.24, 0.2, 0.26), cargo, x - 0.18, 0.37, 0);
      add(train, `cargo-b-${i}`, cylinder(0.13, 0.2), blue, x + 0.19, 0.37, 0);
      addWheels(x - 0.24);
      addWheels(x + 0.24);
    });

    body(train, { type: 'dynamic', mass: 30, friction: 0, restitution: 0.05, velocity: [2.6, 0, 0] });
    tag(train, { subject: true, allow: [{ rule: 'occluded', from: 1.4, to: 3.5 }] });

    // Wall of toy blocks across the track, laid in a running bond
    const colors = [0xe4572e, 0x2e86ab, 0xf3a712, 0x6a994e, 0x9b5de5];
    const width = 0.4;
    for (let row = 0; row < 6; row++) {
      const widths = row % 2 === 0
        ? [width, width, width, width, width]
        : [width / 2, width, width, width, width, width / 2];
      let edge = -1;
      widths.forEach((w, i) => {
        const block = add(
          scene,
          `block-${row}-${i}`,
          box(0.26, 0.24, w - 0.004),
          mat(colors[(row * 2 + i) % colors.length]),
          0,
          0.12 + row * 0.24,
          edge + w / 2,
        );
        edge += w;
        body(block, { type: 'dynamic', mass: (0.15 * w) / width, friction: 0.6, restitution: 0.1 });
      });
    }

    camera.fov = 40;
    camera.updateProjectionMatrix();

    onFrame((time) => {
      const x = train.position.x;
      // Look ahead on the approach so the wall is seen early, then settle on the train
      const lead = 0.9 * (1 - THREE.MathUtils.smoothstep(time, 1.2, 2.8));
      camera.position.set(x - 1.5 + lead * 0.5, 1.75, 5.0);
      camera.lookAt(x - 0.3 + lead, 0.45, 0);

      sun.position.set(x + 1, 6, 4);
      sun.target.position.set(x, 0, 0);

      const angle = -(x + 5) / 0.14;
      for (const wheel of wheels) wheel.rotation.y = angle;
    });
  },
};
