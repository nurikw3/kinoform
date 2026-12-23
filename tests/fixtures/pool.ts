import * as THREE from 'three';

// Table and ball dimensions (metres)
const R = 0.0286; // ball radius
const L = 1.27; // half length of the playing surface
const W = 0.635; // half width
const DURATION = 8;
const STRIKE = 0.75; // the cue tip meets the cue ball
const CUE_SPEED = 7.2;
const CUE_X = -0.635;
const HZ = 120; // stored samples per second
const SUB = 40; // simulation steps per sample

type Pocket = { x: number; z: number; capture: number; hole: number };
const POCKETS: Pocket[] = [];
for (const sz of [-1, 1]) {
  for (const sx of [-1, 1]) POCKETS.push({ x: sx * (L + 0.012), z: sz * (W + 0.012), capture: 0.072, hole: 0.062 });
  POCKETS.push({ x: 0, z: sz * (W + 0.04), capture: 0.06, hole: 0.055 });
}

// Cushion noses and jaws as line segments [x1, z1, x2, z2]
const SEGMENTS: number[][] = [];
for (const s of [-1, 1]) {
  for (const t of [-1, 1]) {
    SEGMENTS.push([t * 0.07, s * W, t * (L - 0.085), s * W]);
    SEGMENTS.push([t * 0.07, s * W, t * 0.055, s * (W + 0.052)]);
    SEGMENTS.push([t * (L - 0.085), s * W, t * (L - 0.04), s * (W + 0.052)]);
    SEGMENTS.push([s * L, t * (W - 0.085), s * (L + 0.052), t * (W - 0.04)]);
  }
  SEGMENTS.push([s * L, -(W - 0.085), s * L, W - 0.085]);
}

type Track = { pos: Float32Array; quat: Float32Array; sunkAt: number; pocket: number };

/** A small deterministic billiards simulation, run once. */
function simulate(starts: [number, number][], orientations: THREE.Quaternion[]): Track[] {
  const samples = Math.ceil(DURATION * HZ) + 2;
  const dt = 1 / (HZ * SUB);
  const balls = starts.map(([x, z], i) => ({ x, z, vx: 0, vz: 0, q: orientations[i].clone(), sunkAt: Infinity, pocket: -1 }));
  const tracks: Track[] = balls.map(() => ({ pos: new Float32Array(samples * 2), quat: new Float32Array(samples * 4), sunkAt: Infinity, pocket: -1 }));
  const axis = new THREE.Vector3();
  const spin = new THREE.Quaternion();
  let struck = false;

  for (let n = 0; n < samples; n++) {
    balls.forEach((b, i) => {
      tracks[i].pos.set([b.x, b.z], n * 2);
      tracks[i].quat.set([b.q.x, b.q.y, b.q.z, b.q.w], n * 4);
    });
    for (let k = 0; k < SUB; k++) {
      const time = (n * SUB + k) * dt;
      if (!struck && time >= STRIKE) {
        struck = true;
        balls[0].vx = CUE_SPEED;
        balls[0].vz = 0.02;
      }
      for (const b of balls) {
        if (b.pocket >= 0) continue;
        const speed = Math.hypot(b.vx, b.vz);
        if (speed === 0) continue;
        const slowed = Math.max(0, speed - (0.16 + 0.42 * speed) * dt);
        b.vx *= slowed / speed;
        b.vz *= slowed / speed;
        b.x += b.vx * dt;
        b.z += b.vz * dt;
      }
      for (let i = 0; i < balls.length; i++) {
        const a = balls[i];
        if (a.pocket >= 0) continue;
        for (let j = i + 1; j < balls.length; j++) {
          const b = balls[j];
          if (b.pocket >= 0) continue;
          const dx = b.x - a.x;
          const dz = b.z - a.z;
          const d2 = dx * dx + dz * dz;
          if (d2 >= 4 * R * R) continue;
          const d = Math.sqrt(d2);
          const nx = dx / d;
          const nz = dz / d;
          const push = (2 * R - d) / 2;
          a.x -= nx * push;
          a.z -= nz * push;
          b.x += nx * push;
          b.z += nz * push;
          const closing = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
          if (closing <= 0) continue;
          const impulse = (closing * 1.95) / 2;
          a.vx -= impulse * nx;
          a.vz -= impulse * nz;
          b.vx += impulse * nx;
          b.vz += impulse * nz;
        }
      }
      for (const b of balls) {
        if (b.pocket >= 0) continue;
        for (const [x1, z1, x2, z2] of SEGMENTS) {
          const ex = x2 - x1;
          const ez = z2 - z1;
          const u = Math.min(1, Math.max(0, ((b.x - x1) * ex + (b.z - z1) * ez) / (ex * ex + ez * ez)));
          const dx = b.x - (x1 + ex * u);
          const dz = b.z - (z1 + ez * u);
          const d = Math.hypot(dx, dz);
          if (d >= R || d === 0) continue;
          const nx = dx / d;
          const nz = dz / d;
          b.x += nx * (R - d);
          b.z += nz * (R - d);
          const vn = b.vx * nx + b.vz * nz;
          if (vn < 0) {
            b.vx -= 1.78 * vn * nx;
            b.vz -= 1.78 * vn * nz;
          }
        }
        const outside = Math.abs(b.x) > L + 0.015 || Math.abs(b.z) > W + 0.015;
        let nearest = 0;
        let best = Infinity;
        POCKETS.forEach((p, index) => {
          const d = Math.hypot(b.x - p.x, b.z - p.z);
          if (d < best) {
            best = d;
            nearest = index;
          }
        });
        if (outside || best < POCKETS[nearest].capture) {
          b.pocket = nearest;
          b.sunkAt = time;
        }
        const speed = Math.hypot(b.vx, b.vz);
        if (speed > 0 && b.pocket < 0) {
          axis.set(b.vz / speed, 0, -b.vx / speed);
          b.q.premultiply(spin.setFromAxisAngle(axis, (speed * dt) / R)).normalize();
        }
      }
    }
  }
  balls.forEach((b, i) => {
    tracks[i].sunkAt = b.sunkAt;
    tracks[i].pocket = b.pocket;
  });
  return tracks;
}

const COLORS = [0xf4f0e4, 0xf2b705, 0x1747b5, 0xc8201e, 0x55218a, 0xee6a0c, 0x0c7a3f, 0x7d1622, 0x111114];
const DIGITS = ['111101101101111', '010110010010111', '111001111100111', '111001111001111', '101101111001001',
  '111100111001111', '111100111101111', '111001001001001', '111101111101111', '111101111001111'];

/** Paints a ball: solid or striped, with a numbered white spot on two sides. */
function ballTexture(number: number): THREE.DataTexture {
  const width = 512;
  const height = 256;
  const data = new Uint8Array(width * height * 4);
  const base = COLORS[number > 8 ? number - 8 : number];
  const white = 0xf4f0e4;
  const text = String(number);
  for (let j = 0; j < height; j++) {
    const theta = Math.PI * (1 - (j + 0.5) / height);
    for (let i = 0; i < width; i++) {
      const phi = ((i + 0.5) / width) * Math.PI * 2;
      const x = -Math.cos(phi) * Math.sin(theta);
      const y = Math.cos(theta);
      const z = Math.sin(phi) * Math.sin(theta);
      let color = number > 8 && Math.abs(y) > 0.56 ? white : base;
      if (number === 0) {
        if (Math.abs(z) > 0.985 || Math.abs(x) > 0.985) color = 0xc8201e;
      } else if (Math.abs(z) > 0.87) {
        color = white;
        const px = z > 0 ? x : -x;
        const cell = 0.092;
        const columns = text.length * 4 - 1;
        const col = Math.floor(px / cell + columns / 2);
        const row = Math.floor(2.5 - y / cell);
        if (col >= 0 && col < columns && row >= 0 && row < 5 && col % 4 !== 3) {
          const glyph = DIGITS[Number(text[Math.floor(col / 4)])];
          if (glyph[row * 3 + (col % 4)] === '1') color = 0x101012;
        }
      }
      data.set([(color >> 16) & 255, (color >> 8) & 255, color & 255, 255], (j * width + i) * 4);
    }
  }
  const texture = new THREE.DataTexture(data, width, height);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

/** A flat outline given in (x, z), extruded upward from y0 to y1. */
function slab(points: [number, number][], y0: number, y1: number, material: THREE.Material, name: string): THREE.Mesh {
  const shape = new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, -z)));
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: y1 - y0, bevelEnabled: false });
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, y0, 0);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

const rect = (x0: number, z0: number, x1: number, z1: number): [number, number][] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];

function buildTable(scene: THREE.Scene): void {
  const table = new THREE.Group();
  table.name = 'table';
  const cloth = new THREE.MeshStandardMaterial({ color: 0x0f7a55, roughness: 0.95 });
  const cushion = new THREE.MeshStandardMaterial({ color: 0x0c6445, roughness: 0.9 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x5a2a14, roughness: 0.32, metalness: 0.1 });
  const leather = new THREE.MeshStandardMaterial({ color: 0x17120f, roughness: 0.7, side: THREE.DoubleSide });
  const brass = new THREE.MeshStandardMaterial({ color: 0xd8b36a, roughness: 0.3, metalness: 0.75 });

  const bedShape = new THREE.Shape(rect(-L - 0.1, -W - 0.1, L + 0.1, W + 0.1).map(([x, z]) => new THREE.Vector2(x, z)));
  for (const p of POCKETS) bedShape.holes.push(new THREE.Path().absarc(p.x, -p.z, p.hole, 0, Math.PI * 2, true));
  const bed = new THREE.Mesh(new THREE.ShapeGeometry(bedShape, 32).rotateX(-Math.PI / 2), cloth);
  bed.name = 'cloth';
  bed.receiveShadow = true;
  table.add(bed);

  POCKETS.forEach((p, i) => {
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(p.hole, p.hole * 0.85, 0.12, 32, 1, true), leather);
    cup.name = `pocket-${i}`;
    cup.position.set(p.x, -0.06, p.z);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(p.hole, 32), new THREE.MeshBasicMaterial({ color: 0x050403 }));
    floor.name = `pocket-floor-${i}`;
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(p.x, -0.119, p.z);
    table.add(cup, floor);
  });

  const arc = (cx: number, cz: number, radius: number, from: number, to: number, sx: number, sz: number): [number, number][] =>
    Array.from({ length: 17 }, (_, i) => {
      const a = ((from + ((to - from) * i) / 16) * Math.PI) / 180;
      return [sx * (cx + radius * Math.cos(a)), sz * (cz + radius * Math.sin(a))];
    });

  for (const sz of [-1, 1]) {
    for (const sx of [-1, 1]) {
      const id = `${sx}-${sz}`;
      table.add(slab([[sx * 0.07, sz * W], [sx * (L - 0.085), sz * W], [sx * (L - 0.04), sz * (W + 0.052)], [sx * 0.055, sz * (W + 0.052)]], 0, 0.044, cushion, `cushion-long-${id}`));
      table.add(slab(rect(sx * 0.061, sz * (W + 0.05), sx * (L - 0.049), sz * (W + 0.17)), -0.02, 0.052, wood, `rail-long-${id}`));
      const cx = L + 0.012;
      const cz = W + 0.012;
      table.add(slab([
        ...arc(cx, cz, 0.072, 148, -58, sx, sz),
        [sx * (cx + 0.158), sz * (cz - 0.061)],
        [sx * (cx + 0.158), sz * (cz + 0.158)],
        [sx * (cx - 0.061), sz * (cz + 0.158)],
      ], -0.02, 0.053, wood, `rail-corner-${id}`));
      for (const f of [0.25, 0.5, 0.75]) {
        const sight = new THREE.Mesh(new THREE.CircleGeometry(0.009, 4), brass);
        sight.name = `sight-long-${id}-${f}`;
        sight.rotation.x = -Math.PI / 2;
        sight.position.set(sx * L * f, 0.0535, sz * (W + 0.11));
        table.add(sight);
      }
    }
    table.add(slab([[sz * L, -(W - 0.085)], [sz * L, W - 0.085], [sz * (L + 0.052), W - 0.04], [sz * (L + 0.052), -(W - 0.04)]], 0, 0.044, cushion, `cushion-short-${sz}`));
    table.add(slab(rect(sz * (L + 0.05), -(W - 0.049), sz * (L + 0.17), W - 0.049), -0.02, 0.052, wood, `rail-short-${sz}`));
    table.add(slab([...arc(0, W + 0.04, 0.062, 171, 9, 1, sz), [0.061, sz * (W + 0.17)], [-0.061, sz * (W + 0.17)]], -0.02, 0.053, wood, `rail-side-${sz}`));
    table.add(slab(rect(-L - 0.16, sz * (W + 0.1), L + 0.16, sz * (W + 0.16)), -0.19, -0.02, wood, `apron-long-${sz}`));
    table.add(slab(rect(sz * (L + 0.1), -W - 0.1, sz * (L + 0.16), W + 0.1), -0.19, -0.02, wood, `apron-short-${sz}`));
    for (const sx of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.055, 0.61, 24), wood);
      leg.name = `leg-${sx}-${sz}`;
      leg.position.set(sx * (L - 0.04), -0.495, sz * (W - 0.02));
      leg.castShadow = true;
      table.add(leg);
    }
  }
  scene.add(table);

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.MeshStandardMaterial({ color: 0x241a17, roughness: 0.9 }));
  floor.name = 'floor';
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.8;
  floor.receiveShadow = true;
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 2.8), new THREE.MeshStandardMaterial({ color: 0x4a1d1f, roughness: 1 }));
  rug.name = 'rug';
  rug.rotation.x = -Math.PI / 2;
  rug.position.y = -0.797;
  rug.receiveShadow = true;
  scene.add(floor, rug);
}

function buildCue(): THREE.Group {
  const cue = new THREE.Group();
  cue.name = 'cue-stick';
  // Segments laid along -x from the tip at the origin: [length, tip radius, butt radius, colour]
  const parts: [number, number, number, number][] = [
    [0.012, 0.0062, 0.0064, 0x2f6fb0], [0.025, 0.0064, 0.0067, 0xf1ead8], [0.72, 0.0067, 0.0105, 0xd9b377],
    [0.04, 0.0106, 0.0108, 0xd8b36a], [0.38, 0.0108, 0.0135, 0x3a170d], [0.28, 0.0136, 0.0148, 0x151316],
  ];
  let offset = 0;
  parts.forEach(([length, near, far, color], i) => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(near, far, length, 20), new THREE.MeshStandardMaterial({ color, roughness: 0.35 }));
    mesh.name = `cue-part-${i}`;
    mesh.rotation.z = -Math.PI / 2;
    mesh.position.x = -(offset + length / 2);
    mesh.castShadow = true;
    cue.add(mesh);
    offset += length;
  });
  return cue;
}

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const smooth = (a: number, b: number, t: number): number => {
  const u = clamp01((t - a) / (b - a));
  return u * u * (3 - 2 * u);
};

/** Distance between cue tip and ball surface over the stroke. */
function cueGap(t: number): number {
  if (t < 0.55) return 0.015 + 0.17 * smooth(0.1, 0.55, t);
  if (t < STRIKE) return 0.185 * (1 - ((t - 0.55) / (STRIKE - 0.55)) ** 2);
  if (t < 1.0) return -0.09 * Math.sin((clamp01((t - STRIKE) / 0.25) * Math.PI) / 2);
  return -0.09 + 0.45 * smooth(1.0, 1.7, t);
}

export default {
  id: 'billiards-break',
  title: 'The break',
  prompt: 'A billiards break: the cue ball hits the rack of fifteen balls and they scatter across the table. The camera starts low behind the cue ball and rises to show the whole table.',
  duration: DURATION,
  fps: 30,
  aspect: 16 / 9,
  build({ scene, camera, tag, onFrame }: any) {
    scene.background = new THREE.Color(0x120e10);
    scene.fog = new THREE.Fog(0x120e10, 5, 11);

    scene.add(new THREE.HemisphereLight(0xfff4e6, 0x2a1c18, 0.85));
    const key = new THREE.DirectionalLight(0xfff0da, 2.1);
    key.position.set(-0.8, 3, 1.1);
    key.castShadow = true;
    key.shadow.mapSize.set(4096, 4096);
    Object.assign(key.shadow.camera, { left: -1.9, right: 1.9, top: 1.5, bottom: -1.5, near: 0.5, far: 6 });
    key.shadow.bias = -0.0001;
    key.shadow.normalBias = 0.004;
    scene.add(key);
    for (const x of [-0.65, 0.65]) {
      const lamp = new THREE.PointLight(0xffd9a0, 0.9, 4, 2);
      lamp.position.set(x, 0.85, 0);
      scene.add(lamp);
    }

    buildTable(scene);

    // Rack: the 8 in the middle, one solid and one stripe in the back corners.
    const rows = [[1], [9, 2], [10, 8, 3], [11, 4, 12, 5], [6, 13, 14, 7, 15]];
    const numbers = [0];
    const starts: [number, number][] = [[CUE_X, 0]];
    const step = 2 * R + 0.00012;
    rows.forEach((row, r) => {
      row.forEach((n, i) => {
        numbers.push(n);
        const jitter = 0.00005 * Math.sin(n * 12.9898);
        starts.push([0.635 + r * step * Math.cos(Math.PI / 6) + jitter, (i - r / 2) * step - jitter]);
      });
    });
    const orientations = numbers.map((n) =>
      new THREE.Quaternion().setFromEuler(new THREE.Euler(-1.15 + 0.3 * Math.sin(n * 3.1), 0.5 * Math.sin(n * 7.7), 0.4 * Math.sin(n * 5.3), 'YXZ')),
    );
    const tracks = simulate(starts, orientations);

    const sphere = new THREE.SphereGeometry(R, 48, 32);
    const balls = numbers.map((n, i) => {
      const ball = new THREE.Mesh(sphere, new THREE.MeshPhysicalMaterial({ map: ballTexture(n), roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.08 }));
      ball.name = n === 0 ? 'cue-ball' : `ball-${n}`;
      ball.castShadow = true;
      ball.receiveShadow = true;
      ball.position.set(starts[i][0], R, starts[i][1]);
      scene.add(ball);
      const { sunkAt } = tracks[i];
      if (sunkAt === Infinity) tag(ball, { subject: true });
      else tag(ball, { subject: { from: 0, to: Math.max(0, sunkAt - 0.1) }, allow: ['floating'] });
      return ball;
    });

    const cue = buildCue();
    scene.add(cue);
    tag(cue, { allow: ['floating'] });

    // Camera path, fitted so that every ball on the cloth stays in frame.
    const FOV = 38;
    const tanV = Math.tan((FOV * Math.PI) / 360);
    const tanH = tanV * (16 / 9);
    const rise = (t: number): number => smooth(0.85, 4.4, t);
    const view = (t: number) => {
      const s = rise(t);
      const az = THREE.MathUtils.lerp(0.19, Math.PI / 2, smooth(1.2, 5.2, t));
      const el = THREE.MathUtils.lerp(0.25, 1.06, s);
      const target = new THREE.Vector3(THREE.MathUtils.lerp(-0.18, 0, s), 0, THREE.MathUtils.lerp(0, 0.03, s));
      const out = new THREE.Vector3(-Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az));
      const forward = out.clone().negate();
      const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
      const up = new THREE.Vector3().crossVectors(right, forward);
      return { s, target, out, forward, right, up };
    };
    const needed = (v: ReturnType<typeof view>, points: THREE.Vector3[], margin: number): number =>
      points.reduce((most, p) => {
        const q = p.clone().sub(v.target);
        const across = Math.abs(q.dot(v.right)) / (tanH * margin);
        const high = Math.abs(q.dot(v.up)) / (tanV * margin);
        return Math.max(most, Math.max(across, high) - q.dot(v.forward));
      }, 0);
    const corners: THREE.Vector3[] = [];
    for (const x of [-1.44, 1.44]) for (const z of [-0.81, 0.81]) for (const y of [-0.19, 0.06]) corners.push(new THREE.Vector3(x, y, z));

    const FIT = 30;
    const count = DURATION * FIT + 1;
    const raw = Array.from({ length: count }, (_, f) => {
      const t = f / FIT;
      const v = view(t);
      const onCloth = tracks
        .filter((track) => t < track.sunkAt - 0.05)
        .map((track) => new THREE.Vector3(track.pos[f * (HZ / FIT) * 2], R, track.pos[f * (HZ / FIT) * 2 + 1]));
      const base = THREE.MathUtils.lerp(1.22, needed(v, corners, 0.95), v.s);
      return Math.max(base, needed(v, onCloth, 0.86));
    });
    const at = (list: number[], i: number): number => list[Math.min(count - 1, Math.max(0, i))];
    const widest = raw.map((_, i) => Math.max(...Array.from({ length: 21 }, (_, k) => at(raw, i + k - 10))));
    const distance = widest.map((_, i) => Array.from({ length: 21 }, (_, k) => at(widest, i + k - 10)).reduce((a, b) => a + b, 0) / 21);

    camera.fov = FOV;
    camera.near = 0.03;
    camera.far = 40;
    camera.updateProjectionMatrix();

    const qa = new THREE.Quaternion();
    const qb = new THREE.Quaternion();
    onFrame((time: number) => {
      const sample = Math.min(DURATION * HZ, Math.max(0, time * HZ));
      const i0 = Math.floor(sample);
      const u = sample - i0;
      balls.forEach((ball, i) => {
        const track = tracks[i];
        const x = THREE.MathUtils.lerp(track.pos[i0 * 2], track.pos[i0 * 2 + 2], u);
        const z = THREE.MathUtils.lerp(track.pos[i0 * 2 + 1], track.pos[i0 * 2 + 3], u);
        qa.fromArray(track.quat, i0 * 4);
        qb.fromArray(track.quat, i0 * 4 + 4);
        ball.quaternion.slerpQuaternions(qa, qb, u);
        const fall = time - track.sunkAt;
        if (fall > 0) {
          // Roll over the lip and drop out of sight.
          const pocket = POCKETS[track.pocket];
          const k = smooth(0, 0.18, fall);
          ball.position.set(THREE.MathUtils.lerp(x, pocket.x, k), Math.max(-0.085, R - 4.9 * fall * fall), THREE.MathUtils.lerp(z, pocket.z, k));
          ball.visible = fall < 0.3;
        } else {
          ball.position.set(x, R, z);
          ball.visible = true;
        }
      });

      const tilt = 0.085 + 0.22 * smooth(1.0, 1.6, time);
      const back = R + cueGap(time);
      cue.position.set(CUE_X - back * Math.cos(tilt), R + back * Math.sin(tilt), 0);
      cue.rotation.z = -tilt;
      cue.visible = time < 1.7;

      const v = view(time);
      const f = Math.min(count - 1, Math.max(0, time * FIT));
      const d = THREE.MathUtils.lerp(at(distance, Math.floor(f)), at(distance, Math.floor(f) + 1), f - Math.floor(f));
      camera.position.copy(v.target).addScaledVector(v.out, d);
      camera.lookAt(v.target);
    });
  },
};
