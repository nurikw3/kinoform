import * as THREE from 'three';

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (from: number, to: number, t: number) => {
  const k = clamp01((t - from) / (to - from));
  return k * k * k * (k * (k * 6 - 15) + 10);
};
const lerp = THREE.MathUtils.lerp;

// Timeline, in seconds
const LAND = 4.0;
const DEPART = 6.0;

// Heights, in metres
const BED_TOP = 1.15;
const CRATE_START = 4.6; // underside of the crate at t = 0
const PIVOT_Y = 8.7; // underside of the trolley, where the ropes start
const HOOK_ABOVE_CRATE = 2.305; // hook bowl centre above the crate underside when carrying
const BLOCK_TOP = 0.95; // rope attachment above the hook bowl centre
const HOOK_PARKED = 6.6;
const WHEEL_R = 0.48;

// Distance driven: acceleration ramps up during the first second, then stays constant
const driven = (time: number) => {
  const t = Math.max(0, time - DEPART);
  const a = 1.3;
  if (t < 1) return (a * t * t * t) / 6;
  const u = t - 1;
  return a * (1 / 6 + u / 2 + (u * u) / 2);
};

export default {
  id: 'crate-onto-truck',
  title: 'A crane loads a truck, and the truck drives away',
  prompt:
    'A hook lowers a crate onto the back of a truck, and the truck drives away. The camera starts high above and comes down to eye level.',
  duration: 11,
  fps: 30,
  aspect: 16 / 9,
  build({ scene, camera, body, tag, onFrame }: any) {
    const sky = new THREE.Color(0xc9dde8);
    scene.background = sky;
    scene.fog = new THREE.Fog(sky, 45, 130);

    camera.fov = 42;
    camera.near = 0.1;
    camera.far = 300;
    camera.updateProjectionMatrix();

    // ---------- Light ----------
    const sun = new THREE.DirectionalLight(0xfff0d8, 3);
    sun.name = 'sun';
    sun.position.set(-9, 24, 15);
    sun.target.position.set(5, 0, 0);
    sun.castShadow = true;
    sun.shadow.mapSize.set(4096, 4096);
    sun.shadow.camera.left = -24;
    sun.shadow.camera.right = 24;
    sun.shadow.camera.top = 24;
    sun.shadow.camera.bottom = -24;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 70;
    sun.shadow.bias = -0.0003;
    sun.shadow.normalBias = 0.03;
    scene.add(sun, sun.target, new THREE.HemisphereLight(0xdcecf5, 0x8a8172, 1.3));

    // ---------- Helpers ----------
    const mat = (color: number, roughness = 0.75, metalness = 0) =>
      new THREE.MeshStandardMaterial({ color, roughness, metalness });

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

    const steel = mat(0x6d747a, 0.4, 0.6);
    const darkSteel = mat(0x2b2f33, 0.6, 0.3);
    const craneYellow = mat(0xe9b021, 0.55, 0.1);
    const white = mat(0xf0eee6, 0.8);

    // ---------- Yard ----------
    const ground = add(scene, 'ground', box(300, 0.2, 300), mat(0x9b9a94, 0.95), 0, -0.1, 0);
    ground.castShadow = false;
    body(ground, { type: 'fixed' });

    const lane = add(scene, 'lane', box(140, 0.01, 5.2), mat(0x74767a, 0.95), 50, 0, 0);
    lane.castShadow = false;
    for (const side of [-1, 1]) {
      const line = add(scene, `lane-line-${side}`, box(140, 0.02, 0.14), white, 50, 0, side * 2.6);
      line.castShadow = false;
    }

    const containerColors = [0x2f6f8f, 0xb5482f, 0x4f7d55, 0xd08a35, 0x59637a];
    const addContainer = (index: number, x: number, y: number, z: number) => {
      const material = mat(containerColors[index % containerColors.length], 0.7, 0.1);
      const container = new THREE.Group();
      container.name = `container-${index}`;
      container.position.set(x, y, z);
      scene.add(container);
      add(container, `container-${index}-shell`, box(6, 2.5, 2.4), material, 0, 1.25, 0);
      for (let i = 0; i < 14; i++) {
        for (const side of [-1, 1]) {
          add(
            container,
            `container-${index}-rib-${i}-${side}`,
            box(0.16, 2.2, 0.06),
            material,
            -2.73 + i * 0.42,
            1.25,
            side * 1.22,
          );
        }
      }
    };
    [
      [4, 0, -10.5],
      [10.6, 0, -10.5],
      [17.2, 0, -10.5],
      [7.2, 2.5, -10.5],
      [14, 2.5, -10.5],
      [26, 0, -11.5],
      [15, 0, 11],
      [21.6, 0, 11],
      [18.2, 2.5, 11],
      [32, 0, 12],
    ].forEach(([x, y, z], i) => addContainer(i, x, y, z));

    add(scene, 'warehouse', box(14, 9, 34), mat(0xb9b4a8, 0.9), 78, 4.5, -30);
    add(scene, 'warehouse-roof', box(15, 0.6, 35), mat(0x7b5648, 0.9), 78, 9.3, -30);
    add(scene, 'far-shed', box(12, 6, 26), mat(0xa7afb1, 0.9), 74, 3, 30);

    // ---------- Gantry crane: spans the lane, so the truck drives through it ----------
    const gantry = new THREE.Group();
    gantry.name = 'gantry';
    scene.add(gantry);
    for (const x of [-0.45, 0.45]) {
      add(gantry, `girder-${x}`, box(0.3, 0.6, 11), craneYellow, x, 9.3, 0);
    }
    for (const z of [-4.8, 4.8]) {
      add(gantry, `foot-beam-${z}`, box(4.2, 0.3, 0.5), darkSteel, 0, 0.15, z);
      add(gantry, `cross-beam-${z}`, box(2.2, 0.2, 0.2), craneYellow, 0, 4.2, z);
      for (const side of [-1, 1]) {
        const leg = add(
          gantry,
          `leg-${side}-${z}`,
          box(0.28, 8.78, 0.32),
          craneYellow,
          side * 1.025,
          4.65,
          z,
        );
        leg.rotation.z = side * Math.atan2(1.15, 8.7);
      }
    }

    const trolley = new THREE.Group();
    trolley.name = 'trolley';
    scene.add(trolley);
    add(trolley, 'trolley-frame', box(1.3, 0.3, 0.9), darkSteel, 0, 8.85, 0);

    // The hoist pivots at the underside of the trolley
    const hoist = new THREE.Group();
    hoist.name = 'hoist';
    scene.add(hoist);

    const ropes = [-0.12, 0.12].map((x, i) =>
      add(hoist, `rope-${i}`, new THREE.CylinderGeometry(0.018, 0.018, 1, 8), darkSteel, x, -0.5, 0),
    );

    // Origin of the hook is the centre of its bowl
    const hook = new THREE.Group();
    hook.name = 'hook';
    hook.rotation.y = -Math.PI / 2; // open side towards +z
    hoist.add(hook);
    const bowlRadius = 0.24;
    const bowlArc = THREE.MathUtils.degToRad(250);
    const bowl = add(
      hook,
      'hook-bowl',
      new THREE.TorusGeometry(bowlRadius, 0.045, 14, 48, bowlArc),
      steel,
      0,
      0,
      0,
    );
    bowl.rotation.z = Math.PI / 2;
    const tipAngle = THREE.MathUtils.degToRad(-20);
    add(
      hook,
      'hook-tip',
      new THREE.SphereGeometry(0.045, 14, 10),
      steel,
      bowlRadius * Math.cos(tipAngle),
      bowlRadius * Math.sin(tipAngle),
      0,
    );
    add(hook, 'hook-shank', new THREE.CylinderGeometry(0.05, 0.05, 0.3, 14), steel, 0, 0.35, 0);
    add(hook, 'hook-block', box(0.26, 0.45, 0.44), craneYellow, 0, 0.725, 0);
    const sheave = add(
      hook,
      'hook-sheave',
      new THREE.CylinderGeometry(0.17, 0.17, 0.3, 24),
      darkSteel,
      0,
      0.74,
      0,
    );
    sheave.rotation.z = Math.PI / 2;

    // ---------- Crate: origin at the centre of its underside ----------
    const crate = new THREE.Group();
    crate.name = 'crate';
    scene.add(crate);
    const wood = mat(0xc08a4c, 0.85);
    const paleWood = mat(0xdba965, 0.85);
    add(crate, 'crate-core', box(1.42, 1.42, 1.42), wood, 0, 0.75, 0);
    for (const a of [-1, 1]) {
      for (const b of [-1, 1]) {
        const id = `${a}-${b}`;
        add(crate, `crate-post-${id}`, box(0.12, 1.5, 0.12), paleWood, a * 0.69, 0.75, b * 0.69);
        add(crate, `crate-rail-x-${id}`, box(1.26, 0.12, 0.12), paleWood, 0, 0.75 + a * 0.69, b * 0.69);
        add(crate, `crate-rail-z-${id}`, box(0.12, 0.12, 1.26), paleWood, a * 0.69, 0.75 + b * 0.69, 0);
      }
      const braceX = add(crate, `crate-brace-x-${a}`, box(0.035, 1.66, 0.12), paleWood, a * 0.7275, 0.75, 0);
      braceX.rotation.x = Math.PI / 4;
      const braceZ = add(crate, `crate-brace-z-${a}`, box(0.12, 1.66, 0.035), paleWood, 0, 0.75, a * 0.7275);
      braceZ.rotation.z = Math.PI / 4;
    }
    add(crate, 'crate-top-beam', box(1.26, 0.09, 0.3), paleWood, 0, 1.465, 0);
    add(crate, 'crate-lifting-plate', box(0.5, 0.05, 0.24), steel, 0, 1.525, 0);
    add(crate, 'crate-ring', new THREE.TorusGeometry(0.295, 0.035, 14, 40), steel, 0, 1.85, 0);

    // ---------- Truck: faces +x, the bed is centred under the crane ----------
    const truck = new THREE.Group();
    truck.name = 'truck';
    scene.add(truck);
    const truckBody = new THREE.Group(); // everything resting on the suspension
    truckBody.name = 'truck-body';
    truck.add(truckBody);

    const paint = mat(0xc23b2e, 0.4, 0.15);
    const bedPaint = mat(0x3f5563, 0.65, 0.15);
    const glass = mat(0x1d2c36, 0.15, 0.3);
    const rubber = mat(0x1c1c1e, 0.95);

    for (const z of [-0.4, 0.4]) {
      add(truckBody, `chassis-rail-${z}`, box(6.2, 0.3, 0.16), darkSteel, 0.8, 0.85, z);
    }
    add(truckBody, 'bed-floor', box(4.4, 0.15, 2.3), mat(0x8a6a48, 0.9), -0.2, BED_TOP - 0.075, 0);
    for (const side of [-1, 1]) {
      add(truckBody, `bed-side-${side}`, box(4.4, 0.42, 0.07), bedPaint, -0.2, 1.21, side * 1.185);
    }
    add(truckBody, 'tailgate', box(0.07, 0.42, 2.44), bedPaint, -2.435, 1.21, 0);
    add(truckBody, 'headboard', box(0.08, 1.0, 2.3), bedPaint, 1.96, 1.65, 0);

    const cabProfile = new THREE.Shape();
    cabProfile.moveTo(2.15, 1.0);
    cabProfile.lineTo(4.0, 1.0);
    cabProfile.lineTo(4.0, 1.75);
    cabProfile.lineTo(3.65, 2.75);
    cabProfile.lineTo(2.15, 2.75);
    cabProfile.closePath();
    add(
      truckBody,
      'cab',
      new THREE.ExtrudeGeometry(cabProfile, { depth: 2.2, bevelEnabled: false }),
      paint,
      0,
      0,
      -1.1,
    );

    const windowProfile = new THREE.Shape();
    windowProfile.moveTo(2.5, 1.8);
    windowProfile.lineTo(3.8, 1.8);
    windowProfile.lineTo(3.53, 2.58);
    windowProfile.lineTo(2.5, 2.58);
    windowProfile.closePath();
    add(
      truckBody,
      'side-windows',
      new THREE.ExtrudeGeometry(windowProfile, { depth: 2.24, bevelEnabled: false }),
      glass,
      0,
      0,
      -1.12,
    );
    const windscreen = add(truckBody, 'windscreen', box(0.04, 0.84, 1.9), glass, 3.83, 2.25, 0);
    windscreen.rotation.z = Math.atan2(0.35, 1);
    add(truckBody, 'rear-window', box(0.04, 0.45, 1.3), glass, 2.14, 2.42, 0);

    for (const side of [-1, 1]) {
      add(truckBody, `cab-step-${side}`, box(0.33, 0.45, 0.3), darkSteel, 2.33, 0.78, side * 0.94);
      add(truckBody, `mirror-${side}`, box(0.08, 0.42, 0.2), darkSteel, 3.65, 2.1, side * 1.25);
      add(truckBody, `mirror-arm-${side}`, box(0.05, 0.05, 0.2), darkSteel, 3.65, 2.1, side * 1.12);
    }
    add(truckBody, 'front-bumper', box(0.4, 0.45, 2.2), darkSteel, 3.86, 0.78, 0);
    add(truckBody, 'rear-bumper', box(0.12, 0.2, 2.2), darkSteel, -2.36, 0.88, 0);
    add(truckBody, 'number-plate', box(0.02, 0.13, 0.5), white, -2.43, 0.88, 0);

    const headlight = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xfff1cc,
      emissiveIntensity: 0.8,
    });
    const tailLight = new THREE.MeshStandardMaterial({
      color: 0x8f1512,
      emissive: 0xff2212,
      emissiveIntensity: 1.6,
    });
    for (const side of [-1, 1]) {
      add(truckBody, `headlight-${side}`, box(0.04, 0.18, 0.34), headlight, 4.07, 0.85, side * 0.8);
      add(truckBody, `tail-light-${side}`, box(0.04, 0.14, 0.32), tailLight, -2.435, 0.88, side * 0.85);
    }

    const wheels: THREE.Group[] = [];
    for (const x of [3.05, -0.55, -1.6]) {
      const axle = add(
        truck,
        `axle-${x}`,
        new THREE.CylinderGeometry(0.07, 0.07, 1.7, 12),
        darkSteel,
        x,
        WHEEL_R,
        0,
      );
      axle.rotation.x = Math.PI / 2;
      for (const side of [-1, 1]) {
        const wheel = new THREE.Group();
        wheel.name = `wheel-${x}-${side}`;
        wheel.position.set(x, WHEEL_R, side * 0.95);
        truck.add(wheel);
        const tyre = add(
          wheel,
          `tyre-${x}-${side}`,
          new THREE.CylinderGeometry(WHEEL_R, WHEEL_R, 0.3, 36),
          rubber,
          0,
          0,
          0,
        );
        tyre.rotation.x = Math.PI / 2;
        const rim = add(
          wheel,
          `rim-${x}-${side}`,
          new THREE.CylinderGeometry(0.27, 0.27, 0.32, 24),
          steel,
          0,
          0,
          0,
        );
        rim.rotation.x = Math.PI / 2;
        for (let i = 0; i < 5; i++) {
          const angle = (i / 5) * Math.PI * 2;
          add(
            wheel,
            `wheel-nut-${x}-${side}-${i}`,
            box(0.07, 0.07, 0.34),
            darkSteel,
            Math.cos(angle) * 0.17,
            Math.sin(angle) * 0.17,
            0,
          );
        }
        wheels.push(wheel);
      }
    }

    // ---------- Intent for the linter ----------
    tag(crate, { subject: true, allow: [{ rule: 'floating', from: 0, to: LAND + 0.1 }] });
    tag(truck, { subject: true });
    tag(hoist, { allow: ['floating'] });
    tag(trolley, { allow: ['floating'] });

    // ---------- Motion ----------
    onFrame((time: number) => {
      // The truck settles on its suspension as it takes the weight, then leaves
      const dip = 0.03 * smooth(LAND, LAND + 0.4, time);
      const truckX = driven(time);
      truck.position.x = truckX;
      truckBody.position.y = -dip;
      for (const wheel of wheels) wheel.rotation.z = -truckX / WHEEL_R;
      tailLight.emissiveIntensity = lerp(1.6, 0.25, smooth(DEPART - 0.4, DEPART - 0.1, time));

      // The load sways a little and is steady before it touches down
      const sway = 0.03 * Math.sin(2 * time) * (1 - smooth(0, 3.4, time));
      const crateBase = lerp(CRATE_START, BED_TOP, smooth(0.2, LAND, time)) - dip;
      const ropeToCrate = PIVOT_Y - crateBase;
      crate.position.set(
        truckX,
        PIVOT_Y - ropeToCrate * Math.cos(sway),
        -ropeToCrate * Math.sin(sway),
      );
      crate.rotation.x = sway;

      // The hook drops inside the ring, slides out sideways and goes back up
      const slack = 0.21 * smooth(LAND + 0.2, LAND + 0.7, time);
      const slide = -0.8 * smooth(4.7, 5.4, time);
      const hookY = lerp(
        crateBase + HOOK_ABOVE_CRATE - slack,
        HOOK_PARKED,
        smooth(5.2, 7.6, time),
      );
      trolley.position.z = slide;
      hoist.position.set(0, PIVOT_Y, slide);
      hoist.rotation.x = sway;
      hook.position.y = hookY - PIVOT_Y;
      const ropeLength = PIVOT_Y - hookY - BLOCK_TOP;
      for (const rope of ropes) {
        rope.scale.y = ropeLength;
        rope.position.y = -ropeLength / 2;
      }

      // The camera comes down from high above to eye level, then watches the truck go
      const down = smooth(0.3, 7.6, time);
      camera.position.set(
        lerp(-8.5, -7.5, down) + truckX * 0.18,
        lerp(15, 1.65, down),
        lerp(9, 4.2, down),
      );
      camera.lookAt(truckX + 0.5, lerp(3.4, 1.75, down), 0);
    });
  },
};
