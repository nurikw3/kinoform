import * as THREE from 'three';

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const ease = (t: number, from: number, to: number) => {
  const u = clamp((t - from) / (to - from));
  return u * u * (3 - 2 * u);
};

export default {
  id: 'crane-loads-truck',
  title: 'A hook loads a crate onto a truck',
  prompt:
    'A hook lowers a crate onto the back of a truck, and the truck drives away. The camera starts high above and comes down to eye level.',
  duration: 10,
  fps: 30,
  aspect: 16 / 9,
  build({ scene, camera, body, tag, onFrame }) {
    scene.background = new THREE.Color(0xbfd6e6);
    scene.fog = new THREE.Fog(0xbfd6e6, 30, 75);

    const hemi = new THREE.HemisphereLight(0xdcecff, 0x6b6258, 1.3);
    const sun = new THREE.DirectionalLight(0xfff1d6, 2.4);
    sun.position.set(2, 14, 9);
    sun.target.position.set(5, 0, 0);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -14, right: 16, top: 12, bottom: -12, near: 1, far: 40 });
    sun.shadow.bias = -0.0005;
    scene.add(hemi, sun, sun.target);

    const mat = (color: number, roughness = 0.7, metalness = 0) =>
      new THREE.MeshStandardMaterial({ color, roughness, metalness });
    const red = mat(0xc0392b, 0.45, 0.2);
    const dark = mat(0x2b2d31, 0.6, 0.4);
    const rubber = mat(0x17181a, 0.95);
    const steel = mat(0x9aa2aa, 0.35, 0.8);
    const yellow = mat(0xe8b21e, 0.5, 0.2);
    const wood = mat(0xb9813f, 0.85);
    const trim = mat(0x7d5025, 0.85);
    const glass = mat(0x8fc4de, 0.1, 0.5);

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

    // Yard and road
    const ground = add(scene, 'ground', box(90, 0.2, 40), mat(0x8d8a83, 1), 10, -0.1, 0);
    body(ground, { type: 'fixed' });
    for (const z of [-1.7, 1.7]) {
      add(scene, `lane line ${z}`, box(60, 0.01, 0.12), mat(0xe9e4d4, 1), 14, 0.005, z);
    }

    // Crane, behind the truck
    const crane = new THREE.Group();
    crane.name = 'crane';
    scene.add(crane);
    add(crane, 'crane base', box(1.6, 0.4, 1.6), dark, 0, 0.2, -3.2);
    add(crane, 'crane mast', box(0.45, 6.8, 0.45), yellow, 0, 3.8, -3.2);
    add(crane, 'crane jib', box(0.35, 0.35, 5), yellow, 0, 7.15, -2.1);
    add(crane, 'counterweight', box(0.9, 0.7, 0.9), dark, 0, 6.75, -4.15);
    add(crane, 'trolley', box(0.5, 0.2, 0.5), dark, 0, 6.875, 0);
    const brace = add(crane, 'jib brace', box(0.12, 2.4, 0.12), yellow, 0, 6.15, -2.3);
    brace.rotation.x = Math.PI / 4;

    // Truck: the origin is under the middle of the bed, the cab faces +x
    const truck = new THREE.Group();
    truck.name = 'truck';
    scene.add(truck);
    add(truck, 'chassis', box(4.3, 0.22, 1.3), dark, 0.7, 0.72, 0);
    add(truck, 'bed deck', box(2.8, 0.22, 2.1), mat(0x5b5f66, 0.8, 0.3), 0, 0.94, 0);
    for (const z of [-1.01, 1.01]) {
      add(truck, `side rail ${z}`, box(2.8, 0.18, 0.08), red, 0, 1.14, z);
    }
    add(truck, 'tail board', box(0.08, 0.18, 1.94), red, -1.36, 1.14, 0);
    add(truck, 'headboard', box(0.1, 0.8, 2.1), dark, 1.45, 1.23, 0);
    add(truck, 'cab', box(1.35, 1.55, 2.1), red, 2.175, 1.605, 0);
    add(truck, 'windscreen', box(0.04, 0.6, 1.8), glass, 2.87, 1.95, 0);
    for (const z of [-1.06, 1.06]) {
      add(truck, `side window ${z}`, box(0.8, 0.55, 0.03), glass, 2.3, 1.95, z);
    }
    add(truck, 'bumper', box(0.18, 0.25, 2.15), steel, 2.93, 0.85, 0);
    for (const z of [-0.75, 0.75]) {
      add(truck, `headlight ${z}`, box(0.05, 0.16, 0.28), mat(0xfff3b0, 0.3), 2.87, 1.15, z);
      add(truck, `tail light ${z}`, box(0.05, 0.12, 0.22), mat(0xff3322, 0.4), -1.47, 0.8, z);
    }

    const wheels: THREE.Group[] = [];
    for (const x of [-0.75, 2.2]) {
      for (const z of [-0.93, 0.93]) {
        const wheel = new THREE.Group();
        wheel.name = `wheel ${x} ${z}`;
        wheel.position.set(x, 0.42, z);
        truck.add(wheel);
        const tyre = add(wheel, `tyre ${x} ${z}`, new THREE.CylinderGeometry(0.42, 0.42, 0.34, 28), rubber, 0, 0, 0);
        tyre.rotation.x = Math.PI / 2;
        add(wheel, `hub ${x} ${z}`, box(0.34, 0.1, 0.37), steel, 0, 0, 0);
        wheels.push(wheel);
      }
    }

    // Crate
    const crate = new THREE.Group();
    crate.name = 'crate';
    scene.add(crate);
    add(crate, 'crate box', box(1.2, 1.2, 1.2), wood, 0, 0, 0);
    for (const x of [-0.56, 0.56]) {
      for (const z of [-0.595, 0.595]) {
        add(crate, `crate post ${x} ${z}`, box(0.1, 1.19, 0.03), trim, x, 0, z);
      }
    }
    for (const z of [-0.6, 0.6]) {
      const diagonal = add(crate, `crate diagonal ${z}`, box(0.1, 1.45, 0.025), trim, 0, 0, z);
      diagonal.rotation.z = Math.PI / 4;
    }

    // Hook and slings: the origin is where the slings meet the crate top
    const rig = new THREE.Group();
    rig.name = 'hook rig';
    scene.add(rig);
    const apex = new THREE.Vector3(0, 0.75, 0);
    for (const x of [-0.54, 0.54]) {
      for (const z of [-0.54, 0.54]) {
        const foot = new THREE.Vector3(x, 0.01, z);
        const span = apex.clone().sub(foot);
        const sling = add(rig, `sling ${x} ${z}`, new THREE.CylinderGeometry(0.015, 0.015, span.length(), 8), dark, 0, 0, 0);
        sling.position.copy(foot).addScaledVector(span, 0.5);
        sling.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), span.normalize());
      }
    }
    const hook = add(rig, 'hook', new THREE.TorusGeometry(0.13, 0.04, 10, 24, Math.PI * 1.5), steel, 0, 0.86, 0);
    hook.rotation.z = Math.PI;
    add(rig, 'hook block', box(0.3, 0.3, 0.22), yellow, 0, 1.13, 0);
    const cable = add(scene, 'cable', new THREE.CylinderGeometry(0.025, 0.025, 1, 8), dark, 0, 5, 0);

    tag(crate, { subject: true, allow: [{ rule: 'floating', from: 0, to: 4.3 }] });
    tag(truck, { subject: true });
    tag(rig, { allow: ['floating'] });
    tag(cable, { allow: ['floating'] });

    onFrame((time) => {
      const drive = Math.max(0, time - 6);
      const travel = 0.7 * drive * drive;
      truck.position.x = travel;
      for (const wheel of wheels) wheel.rotation.z = -travel / 0.42;

      // Bed top is at 1.05, so the crate comes to rest with its centre at 1.65
      const lower = ease(time, 0.3, 4.3);
      const crateY = THREE.MathUtils.lerp(4.4, 1.652, lower);
      crate.position.set(travel, crateY, 0);

      const lift = ease(time, 4.7, 6.3);
      const rigY = crateY + 0.6 + 2.8 * lift;
      rig.position.set(0, time < 4.7 ? crateY + 0.6 : rigY, 0);

      const cableBottom = rig.position.y + 1.28;
      const cableTop = 6.775;
      cable.scale.y = cableTop - cableBottom;
      cable.position.y = (cableTop + cableBottom) / 2;

      const descend = ease(time, 0.5, 7);
      camera.fov = 45;
      camera.updateProjectionMatrix();
      camera.position.set(
        THREE.MathUtils.lerp(-3, -0.5, descend) + 0.3 * travel,
        THREE.MathUtils.lerp(14, 1.7, descend),
        THREE.MathUtils.lerp(7, 11.5, descend),
      );
      const follow = ease(time, 5.8, 7.2);
      camera.lookAt(
        THREE.MathUtils.lerp(0.5, travel + 0.7, follow),
        THREE.MathUtils.lerp(THREE.MathUtils.lerp(2.4, 2.2, descend), 1.6, follow),
        0,
      );
    });
  },
};
