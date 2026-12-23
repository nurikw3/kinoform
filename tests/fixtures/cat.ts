import * as THREE from 'three';

// Everything is a pure function of time: the cat is hand animated, and the pot
// follows a scripted path (slide, tip over the edge, ballistic fall, rock to rest).
const SILL_Y = 1.0;
const EDGE_Z = 0.28;
const RUG_Y = 0.04;
const POT_X = 0.75;
const CAT_Z = -0.13;
const CAT_START = -1.15;
const CAT_STOP = 0.47;
const G = 9.81;

const PUSH_START = 5.0;
const TIP_START = 5.7;
const RELEASE = 6.15;
const FALL = 0.37;
const IMPACT = RELEASE + FALL;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const span = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));
const smooth = (t: number, a: number, b: number) => {
  const u = span(t, a, b);
  return u * u * (3 - 2 * u);
};
const lerp = THREE.MathUtils.lerp;

// Height of the pot's centre above the surface it rests on, when tilted by angle a.
const CORNERS = [[0.1, 0.1], [0.055, 0.1], [-0.1, 0.085]];
const support = (a: number) =>
  Math.max(
    ...CORNERS.flatMap(([y, z]) => [
      -(Math.cos(a) * y - Math.sin(a) * z),
      -(Math.cos(a) * y + Math.sin(a) * z),
    ]),
  );

function potPose(t: number) {
  let y = SILL_Y;
  let z = 0.06;
  let tilt = 0;
  let yaw = 0;
  if (t < TIP_START) {
    z = 0.06 + 0.07 * smooth(t, 3.2, 3.42);
    z += (EDGE_Z + 0.005 - 0.13) * Math.pow(span(t, PUSH_START, TIP_START), 1.6);
    if (t > 3.22) {
      const s = t - 3.22;
      tilt = 0.16 * Math.exp(-4 * s) * Math.sin(17 * s);
    }
    y = SILL_Y + support(tilt);
  } else if (t < RELEASE) {
    tilt = 1.2 * Math.pow(span(t, TIP_START, RELEASE), 2);
    y = SILL_Y + 0.1 * Math.cos(tilt) - 0.005 * Math.sin(tilt);
    z = EDGE_Z + 0.1 * Math.sin(tilt) + 0.005 * Math.cos(tilt);
  } else if (t < IMPACT) {
    const s = t - RELEASE;
    tilt = 1.2 + 0.8 * (s / FALL);
    y = 1.031 - 0.5 * s - (G / 2) * s * s;
    z = 0.375 + 0.55 * s;
  } else {
    const s = t - IMPACT;
    const rest = 1.496;
    tilt = rest + (2.0 - rest) * Math.exp(-4.5 * s) * Math.cos(11 * s);
    const hop = s < 0.2 ? (G / 2) * s * (0.2 - s) : 0;
    y = RUG_Y + support(tilt) + hop;
    z = 0.578 + 0.12 * (1 - Math.exp(-3.5 * s));
    yaw = 0.45 * (1 - Math.exp(-2.2 * s));
  }
  return { position: new THREE.Vector3(POT_X, y, z), tilt, yaw };
}

const catX = (t: number) => {
  const u = span(t, 0, 2.8);
  // constant pace that eases into the stop
  const e = u < 0.7 ? u / 0.85 : 1 - ((1 - u) * (1 - u)) / (0.3 * 1.7);
  return lerp(CAT_START, CAT_STOP, e);
};

export default {
  id: 'cat-vs-flowerpot',
  title: 'The cat and the flower pot',
  prompt:
    'A blocky cat walks along a windowsill and pushes a flower pot off with its paw. The pot falls onto the carpet. The camera follows the cat, then the pot.',
  duration: 9.5,
  fps: 30,
  aspect: 16 / 9,
  build({ scene, camera, tag, onFrame }: any) {
    scene.background = new THREE.Color(0xf2d9bd);

    const mats = new Map<number, THREE.MeshStandardMaterial>();
    const mat = (color: number) => {
      let m = mats.get(color);
      if (!m) {
        m = new THREE.MeshStandardMaterial({ color, roughness: 0.85 });
        mats.set(color, m);
      }
      return m;
    };
    const box = (
      parent: THREE.Object3D,
      name: string,
      size: [number, number, number],
      pos: [number, number, number],
      color: number,
      shadow = true,
    ) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(...size), mat(color));
      m.name = name;
      m.position.set(...pos);
      m.castShadow = shadow;
      m.receiveShadow = true;
      parent.add(m);
      return m;
    };
    const group = (parent: THREE.Object3D, name: string) => {
      const g = new THREE.Group();
      g.name = name;
      parent.add(g);
      return g;
    };

    // ---------- light ----------
    const sun = new THREE.DirectionalLight(0xffe2b8, 2.4);
    sun.position.set(-1.8, 3.6, 2.8);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = -2.8;
    sc.right = 2.8;
    sc.top = 2.6;
    sc.bottom = -2.2;
    sc.near = 0.5;
    sc.far = 10;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.012;
    sun.target.position.set(0, 0.8, 0);
    scene.add(sun, sun.target, new THREE.HemisphereLight(0xdfeaff, 0x8a6248, 1.25));

    // ---------- room ----------
    const room = group(scene, 'room');
    const WALL = 0x8fb3a6;
    box(room, 'wall-under', [6, 0.94, 0.12], [0, 0.47, -0.34], WALL);
    box(room, 'wall-left', [1.7, 1.66, 0.12], [-2.15, 1.77, -0.34], WALL);
    box(room, 'wall-right', [1.75, 1.66, 0.12], [2.125, 1.77, -0.34], WALL);
    box(room, 'wall-top', [2.55, 0.5, 0.12], [-0.025, 2.35, -0.34], WALL);
    box(room, 'baseboard', [6, 0.1, 0.03], [0, 0.05, -0.265], 0xf4ecdd);
    box(room, 'sill', [3.5, 0.06, 0.68], [-0.15, 0.97, -0.06], 0xf6efe2);
    box(room, 'sill-apron', [3.3, 0.07, 0.04], [-0.15, 0.905, -0.26], 0xe4d9c6);

    const FRAME = 0xfaf6ee;
    box(room, 'frame-top', [2.55, 0.07, 0.08], [-0.025, 2.065, -0.3], FRAME);
    box(room, 'frame-left', [0.07, 1.03, 0.08], [-1.265, 1.515, -0.3], FRAME);
    box(room, 'frame-right', [0.07, 1.03, 0.08], [1.215, 1.515, -0.3], FRAME);
    box(room, 'mullion', [0.05, 1.03, 0.04], [-0.025, 1.515, -0.36], FRAME);
    box(room, 'transom', [2.45, 0.045, 0.04], [-0.025, 1.68, -0.36], FRAME);

    const view = group(scene, 'view');
    box(view, 'sky', [2.8, 1.4, 0.02], [-0.025, 1.6, -0.46], 0xa9d6f2, false);
    const hills: [number, number, number][] = [[-0.95, 0.75, 0.34], [-0.2, 0.9, 0.22], [0.75, 1.0, 0.42]];
    hills.forEach(([x, w, h], i) =>
      box(view, `hill-${i}`, [w, h, 0.01], [x, 1.0 + h / 2, -0.44 + i * 0.003], [0x7fae6a, 0x93bf74, 0x6d9c60][i], false),
    );
    const clouds = group(view, 'clouds');
    const puffs: [number, number, number, number][] = [
      [-0.8, 1.9, 0.34, 0.09], [-0.72, 1.96, 0.18, 0.08], [0.55, 1.82, 0.4, 0.08], [0.62, 1.88, 0.2, 0.08],
    ];
    puffs.forEach(([x, y, w, h], i) => box(clouds, `cloud-${i}`, [w, h, 0.01], [x, y, -0.43], 0xffffff, false));
    tag(view, { allow: ['floating'] });

    const curtain = group(room, 'curtains');
    box(curtain, 'rod', [3.3, 0.035, 0.035], [-0.025, 2.19, -0.23], 0x6b4a35);
    for (let i = 0; i < 4; i++) {
      const d = i % 2 ? 0.025 : 0;
      box(curtain, `curtain-l${i}`, [0.1, 1.15, 0.03], [-1.62 + i * 0.095, 1.6, -0.25 + d], 0xd9694c);
      box(curtain, `curtain-r${i}`, [0.1, 1.15, 0.03], [1.29 + i * 0.095, 1.6, -0.25 + d], 0xd9694c);
    }

    for (let i = 0; i < 12; i++) {
      box(room, `plank-${i}`, [6, 0.08, 0.27], [0, -0.04, -0.145 + i * 0.275], i % 2 ? 0xa9764c : 0xb78357);
    }

    const rug = group(scene, 'carpet');
    box(rug, 'carpet-edge', [2.0, 0.034, 1.35], [0.6, 0.017, 0.87], 0x8e2f3c);
    box(rug, 'carpet-band', [1.82, 0.038, 1.17], [0.6, 0.019, 0.87], 0xf0d9a8);
    box(rug, 'carpet-field', [1.68, 0.04, 1.03], [0.6, 0.02, 0.87], 0xb8434a);
    for (let i = 0; i < 17; i++) {
      for (const side of [-1, 1]) {
        box(rug, `tassel-${i}-${side}`, [0.09, 0.012, 0.025], [0.6 + side * 1.04, 0.008, 0.25 + i * 0.078], 0xf0d9a8);
      }
    }

    // ---------- cat ----------
    const ORANGE = 0xe8913a;
    const DARK = 0xb9621f;
    const CREAM = 0xfff0d8;
    const cat = group(scene, 'cat');
    const torso = group(cat, 'torso');
    box(torso, 'body', [0.46, 0.21, 0.2], [0, 0.275, 0], ORANGE);
    box(torso, 'belly', [0.36, 0.03, 0.17], [0.01, 0.17, 0], CREAM);
    box(torso, 'chest', [0.03, 0.13, 0.14], [0.232, 0.25, 0], CREAM);
    [-0.13, -0.03, 0.07].forEach((x, i) => box(torso, `stripe-${i}`, [0.045, 0.1, 0.208], [x, 0.335, 0], DARK));

    const head = group(cat, 'head');
    head.rotation.order = 'YZX';
    box(head, 'skull', [0.2, 0.19, 0.23], [0, 0, 0], ORANGE);
    box(head, 'muzzle', [0.04, 0.075, 0.12], [0.11, -0.047, 0], CREAM);
    box(head, 'nose', [0.016, 0.022, 0.034], [0.136, -0.022, 0], 0xe8798a);
    box(head, 'forehead-stripe', [0.012, 0.06, 0.03], [0.1, 0.065, 0], DARK);
    const eyes: THREE.Object3D[] = [];
    for (const s of [-1, 1]) {
      const eye = group(head, `eye-${s}`);
      eye.position.set(0.103, 0.022, s * 0.062);
      box(eye, `iris-${s}`, [0.012, 0.048, 0.048], [0, 0, 0], 0xb9e05a);
      box(eye, `pupil-${s}`, [0.008, 0.042, 0.016], [0.007, 0, 0], 0x17120e);
      eyes.push(eye);
      box(head, `ear-${s}`, [0.05, 0.07, 0.07], [-0.02, 0.125, s * 0.075], ORANGE);
      box(head, `ear-inner-${s}`, [0.012, 0.045, 0.04], [0.008, 0.118, s * 0.075], 0xf2a0a8);
      box(head, `ear-tip-${s}`, [0.035, 0.03, 0.035], [-0.02, 0.172, s * 0.09], DARK);
      for (const h of [-0.04, -0.065]) {
        box(head, `whisker-${s}-${h}`, [0.006, 0.006, 0.1], [0.122, h, s * 0.11], 0xffffff, false);
      }
    }

    const legDefs = [
      { name: 'front-right', x: 0.17, z: 0.065, phase: 0 },
      { name: 'front-left', x: 0.17, z: -0.065, phase: 0.5 },
      { name: 'hind-right', x: -0.17, z: 0.065, phase: 0.5 },
      { name: 'hind-left', x: -0.17, z: -0.065, phase: 0 },
    ];
    const legs = legDefs.map((d) => ({
      ...d,
      limb: box(cat, `leg-${d.name}`, [0.072, 1, 0.072], [d.x, 0.1, d.z], ORANGE),
      paw: box(cat, `paw-${d.name}`, [0.1, 0.05, 0.08], [d.x, 0.025, d.z], CREAM),
    }));

    const tail = Array.from({ length: 8 }, (_, i) =>
      box(cat, `tail-${i}`, [0.075, 0.062, 0.062], [0, 0, 0], i === 7 ? CREAM : i % 2 ? DARK : ORANGE),
    );

    // ---------- flower pot ----------
    const CLAY = 0xc8643c;
    const RIM = 0xdb7a4c;
    const pot = group(scene, 'flower-pot');
    pot.rotation.order = 'YXZ';
    box(pot, 'pot-base', [0.15, 0.04, 0.15], [0, -0.08, 0], CLAY);
    box(pot, 'pot-body', [0.17, 0.115, 0.17], [0, -0.003, 0], CLAY);
    box(pot, 'rim-front', [0.2, 0.045, 0.03], [0, 0.0775, 0.085], RIM);
    box(pot, 'rim-back', [0.2, 0.045, 0.03], [0, 0.0775, -0.085], RIM);
    box(pot, 'rim-left', [0.03, 0.045, 0.14], [-0.085, 0.0775, 0], RIM);
    const rimBreak = box(pot, 'rim-right', [0.03, 0.045, 0.14], [0.085, 0.0775, 0], RIM);
    box(pot, 'soil', [0.14, 0.025, 0.14], [0, 0.07, 0], 0x4a3022);
    const flower = group(pot, 'flower');
    flower.position.y = 0.08;
    box(flower, 'stem', [0.018, 0.17, 0.018], [0, 0.085, 0], 0x4f8a3c);
    box(flower, 'leaf-a', [0.07, 0.014, 0.038], [0.04, 0.065, 0], 0x66a84a).rotation.z = 0.5;
    box(flower, 'leaf-b', [0.07, 0.014, 0.038], [-0.04, 0.1, 0], 0x66a84a).rotation.z = -0.5;
    box(flower, 'flower-heart', [0.048, 0.048, 0.048], [0, 0.19, 0], 0xffd23f);
    const petals: [number, number, number][] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]];
    petals.forEach(([x, y], i) =>
      box(flower, `petal-${i}`, [0.046, 0.046, 0.032], [x * 0.047, 0.19 + y * 0.047, 0], 0xf4679a),
    );

    // ---------- debris from the impact ----------
    const impactPose = potPose(IMPACT);
    const mouth = new THREE.Vector3(
      POT_X,
      impactPose.position.y + 0.09 * Math.cos(impactPose.tilt),
      impactPose.position.z + 0.09 * Math.sin(impactPose.tilt),
    );
    const debris = group(scene, 'spilled-soil');
    const clods = Array.from({ length: 34 }, (_, i) => {
      // fixed pseudo-random numbers, so every replay is identical
      const r = (k: number) => {
        const v = Math.sin((i + 1) * 12.9898 + k * 78.233) * 43758.5453;
        return v - Math.floor(v);
      };
      const size = 0.018 + 0.026 * r(1);
      const mesh = box(debris, `clod-${i}`, [size, size, size], [0, 0, 0], i % 3 ? 0x4a3022 : 0x5d3d29);
      const angle = (r(2) - 0.5) * 2.6 + 0.25;
      const dist = 0.04 + 0.34 * r(3) * r(3);
      return {
        mesh,
        size,
        end: new THREE.Vector3(
          mouth.x + Math.sin(angle) * dist,
          RUG_Y + size / 2,
          mouth.z + 0.06 + Math.cos(angle) * dist,
        ),
        time: 0.18 + 0.24 * r(4),
        hop: 0.04 + 0.12 * r(5),
        spin: r(6) * 6,
      };
    });
    const shard = box(debris, 'rim-shard', [0.03, 0.045, 0.13], [0, 0, 0], RIM);
    const shardBit = box(debris, 'pot-chip', [0.05, 0.022, 0.04], [0, 0, 0], CLAY);
    tag(debris, { allow: ['floating'] });

    tag(cat, { subject: { from: 0, to: 5.6 } });
    tag(pot, { subject: { from: 3, to: 9.5 }, allow: [{ rule: 'floating', from: TIP_START, to: IMPACT + 0.3 }] });

    // ---------- animation ----------
    const down = new THREE.Vector3(0, -1, 0);
    const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

    // world-space keys for the paw that does the mischief
    const pawKeys: [number, THREE.Vector3][] = [
      [2.8, v(CAT_STOP + 0.17, 1.025, -0.065)],
      [3.08, v(0.74, 1.11, -0.11)],
      [3.2, v(POT_X, 1.07, -0.065)],
      [3.42, v(POT_X, 1.07, 0.005)],
      [3.75, v(0.72, 1.075, -0.07)],
      [4.65, v(0.72, 1.075, -0.07)],
      [PUSH_START, v(POT_X, 1.07, 0.005)],
    ];
    const pawPath = (t: number) => {
      if (t >= PUSH_START && t <= TIP_START) return v(POT_X, 1.07, potPose(t).position.z - 0.125);
      if (t > TIP_START) {
        const u = smooth(t, 6.7, 7.3);
        const p = v(POT_X, 1.07, 0.155).lerp(v(CAT_STOP + 0.17, 1.025, -0.065), u);
        p.y += Math.sin(u * Math.PI) * 0.05;
        return p;
      }
      let i = 0;
      while (i < pawKeys.length - 2 && t > pawKeys[i + 1][0]) i++;
      const [ta, a] = pawKeys[i];
      const [tb, b] = pawKeys[i + 1];
      return a.clone().lerp(b, smooth(t, ta, tb));
    };

    const catFocus = (t: number) => v(catX(t) + 0.16, 1.24, -0.03);

    onFrame((time: number) => {
      // cat
      const x = catX(time);
      const walking = 1 - smooth(time, 2.35, 2.8);
      const cycle = (x - CAT_START) / 0.3;
      const bob = Math.abs(Math.sin(cycle * Math.PI * 2)) * 0.012 * walking;
      cat.position.set(x, SILL_Y, CAT_Z);
      torso.position.y = bob;

      const peek = smooth(time, 6.45, 7.3); // leaning out to inspect the damage
      const atViewer = smooth(time, 3.65, 4.0) * (1 - smooth(time, 4.55, 4.85));
      const atPot = smooth(time, 2.5, 3.0) * (1 - atViewer) * (1 - peek);
      const smug = smooth(time, 8.3, 8.75);
      head.position.set(0.3 + 0.01 * atPot, 0.42 + bob * 1.4 - 0.015 * atPot, 0.12 * peek * (1 - smug));
      head.rotation.set(
        0.18 * atViewer * Math.sin(smooth(time, 3.9, 4.5) * Math.PI),
        -0.35 * atPot - 1.3 * atViewer - lerp(1.15, 1.35, smug) * peek,
        -0.22 * atPot - 0.55 * peek * (1 - smug),
      );
      // two blinks: a slow one at the viewer, a satisfied one at the end
      const blink = Math.max(
        smooth(time, 4.15, 4.27) * (1 - smooth(time, 4.33, 4.45)),
        smooth(time, 8.8, 9.0),
      );
      eyes.forEach((e) => (e.scale.y = 1 - 0.88 * blink));

      for (const leg of legs) {
        const p = (((cycle + leg.phase) % 1) + 1) % 1;
        const stance = 0.62;
        let dx: number;
        let lift = 0;
        if (p < stance) {
          dx = 0.3 * stance * (0.5 - p / stance);
        } else {
          const u = (p - stance) / (1 - stance);
          dx = 0.3 * stance * (u * u * (3 - 2 * u) - 0.5);
          lift = Math.sin(u * Math.PI) * 0.05;
        }
        const paw = v(leg.x + dx * walking, 0.025 + lift * walking, leg.z);
        if (leg.name === 'front-right' && time > 2.8) {
          paw.copy(pawPath(time)).sub(cat.position);
        }
        const hip = v(leg.x, 0.21 + bob, leg.z);
        const dir = paw.clone().sub(hip);
        leg.limb.position.copy(hip).addScaledVector(dir, 0.5);
        leg.limb.scale.y = dir.length();
        leg.limb.quaternion.setFromUnitVectors(down, dir.normalize());
        leg.paw.position.copy(paw);
      }

      // tail: a chain that rises, sways, and curls
      const joint = v(-0.23, 0.34 + bob, 0);
      const swish = lerp(1.6, 4.2, smooth(time, 2.6, 3.0) * (1 - smooth(time, 7.6, 8.4)));
      tail.forEach((seg, i) => {
        const k = i / 7;
        const lean = lerp(2.55, 1.15, k) + 0.12 * Math.sin(time * 2.1 - i * 0.4);
        const side = Math.sin(time * swish - i * 0.55) * 0.55 * k;
        const d = v(Math.cos(lean), Math.sin(lean), side).normalize();
        seg.position.copy(joint).addScaledVector(d, 0.028);
        seg.quaternion.setFromUnitVectors(v(1, 0, 0), d);
        joint.addScaledVector(d, 0.056);
      });

      // pot
      const pose = potPose(time);
      pot.position.copy(pose.position);
      pot.rotation.set(pose.tilt, pose.yaw, 0);
      flower.rotation.set(
        -0.3 * smooth(time, RELEASE, IMPACT) + (time > IMPACT ? 0.2 * Math.exp(-4 * (time - IMPACT)) * Math.sin(20 * (time - IMPACT)) : 0),
        0,
        0.04 * Math.sin(time * 2.4) * (1 - smooth(time, TIP_START, IMPACT)),
      );

      // debris
      const s = time - IMPACT;
      const broken = s >= 0;
      rimBreak.visible = !broken;
      for (const c of clods) {
        c.mesh.visible = broken;
        const u = clamp01(s / c.time);
        c.mesh.position.lerpVectors(mouth, c.end, u);
        c.mesh.position.y = lerp(mouth.y, c.end.y, u * u) + Math.sin(u * Math.PI) * c.hop;
        c.mesh.rotation.set(0, c.spin, c.spin * (1 - u));
      }
      const su = clamp01(s / 0.42);
      shard.visible = shardBit.visible = broken;
      shard.position.set(
        lerp(mouth.x + 0.07, 1.08, su),
        lerp(mouth.y, RUG_Y + 0.016, su * su) + Math.sin(su * Math.PI) * 0.16,
        lerp(mouth.z, 0.82, su),
      );
      shard.rotation.set(0, 0.8 * su, (Math.PI * 2.5) * su);
      shardBit.position.set(
        lerp(mouth.x, 0.5, su),
        lerp(mouth.y, RUG_Y + 0.011, su * su) + Math.sin(su * Math.PI) * 0.1,
        lerp(mouth.z, 0.93, su),
      );
      shardBit.rotation.set(0, 2.2 * su, Math.PI * 2 * su);

      // camera: track the cat, lean in for the push, dive with the pot, then pull back
      const follow = smooth(time, 5.5, 6.2);
      // trailing average of the pot position gives the camera a little weight
      const potFocus = v(0, 0, 0);
      for (let i = 0; i < 6; i++) potFocus.add(potPose(Math.max(0, time - i * 0.035)).position);
      potFocus.divideScalar(6);

      const close = smooth(time, 2.2, 3.4);
      const catTarget = catFocus(time).lerp(v(0.66, 1.2, 0), close);
      const catEye = catFocus(time)
        .add(v(-0.45, 0.36, 2.15))
        .lerp(v(1.0, 1.55, 1.75), close);

      const target = catTarget.lerp(potFocus, follow);
      const eye = catEye.lerp(v(1.45, potFocus.y * 0.55 + 0.75, 2.35), follow);

      const reveal = smooth(time, 7.1, 8.5);
      target.lerp(v(0.68, 0.72, 0.15), reveal);
      eye.lerp(v(1.5, 1.35, 3.05), reveal);

      // a small jolt when it lands
      if (broken) target.y += 0.018 * Math.exp(-9 * s) * Math.sin(48 * s);

      if (camera.fov !== 38) {
        camera.fov = 38;
        camera.updateProjectionMatrix();
      }
      camera.position.copy(eye);
      camera.lookAt(target);
    });
  },
};
