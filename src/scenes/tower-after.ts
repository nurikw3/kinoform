import * as THREE from 'three';

const CUBE = 0.45;          // block edge
const GAP = 0.006;          // gap between neighbours
const LAYERS = 10;
const BALL_R = 0.55;

const PAINT = [0xd9473f, 0xf08a2c, 0xf2c53d, 0x4fa85a, 0x3f7fc4, 0x8a5bb5];
const WOOD = 0xd8ad74;

const mat = (color: number, roughness = 0.7, metalness = 0) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness });

function polygon(points: number, outer: number, inner = outer): THREE.ShapeGeometry {
  const shape = new THREE.Shape();
  const n = inner === outer ? points : points * 2;
  for (let i = 0; i < n; i++) {
    const a = Math.PI / 2 + (i / n) * Math.PI * 2;
    const r = i % 2 === 0 ? outer : inner;
    if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  shape.closePath();
  return new THREE.ShapeGeometry(shape);
}

export default {
  id: 'tower-after',
  title: 'A heavy ball hits a block tower',
  prompt: 'A tower of wooden toy blocks. A heavy ball crashes into it, the tower collapses and the blocks scatter. The camera shows the whole destruction.',
  duration: 6,
  fps: 30,
  aspect: 16 / 9,

  build({ scene, camera, body, tag, onFrame }: any) {
    scene.background = new THREE.Color(0xf3e3cc);
    scene.fog = new THREE.Fog(0xf3e3cc, 24, 48);

    // ---------- light ----------
    scene.add(new THREE.HemisphereLight(0xfff4e4, 0x8a6a4a, 1.25));
    const sun = new THREE.DirectionalLight(0xffe6bf, 2.4);
    sun.position.set(-5, 11, 7);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 35 });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.02;
    scene.add(sun);

    // ---------- room ----------
    const fixedBox = (name: string, size: [number, number, number], pos: [number, number, number], color: number) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(size[0], size[1], size[2]), mat(color, 0.85));
      mesh.name = name;
      mesh.position.set(pos[0], pos[1], pos[2]);
      mesh.receiveShadow = true;
      scene.add(mesh);
      body(mesh, { type: 'fixed', friction: 0.8, restitution: 0.15 });
      return mesh;
    };
    fixedBox('floor', [60, 1, 60], [0, -0.5, 0], 0xb98a5e);
    fixedBox('back-wall', [40, 9, 0.5], [0, 4.5, -6.5], 0xbfd8d2);
    fixedBox('right-bumper', [0.6, 1.1, 13], [8.3, 0.55, 0], 0xe9dcc3);

    // board seams
    const seamMat = mat(0x9c714b, 0.9);
    for (let i = -10; i <= 16; i++) {
      const seam = new THREE.Mesh(new THREE.BoxGeometry(60, 0.002, 0.025), seamMat);
      seam.name = `seam-${i}`;
      seam.position.set(0, 0.001, i * 0.9);
      seam.receiveShadow = true;
      scene.add(seam);
    }
    // rug under the tower
    [[2.6, 0xc8584c], [2.15, 0xf1e2c4], [1.7, 0x5c8fb0]].forEach(([r = 0, c = 0], i) => {
      const ring = new THREE.Mesh(new THREE.CircleGeometry(r, 64), mat(c, 1));
      ring.name = `rug-${i}`;
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.003 + i * 0.001;
      ring.receiveShadow = true;
      scene.add(ring);
    });

    // ---------- blocks ----------
    const cubeGeo = new THREE.BoxGeometry(CUBE, CUBE, CUBE);
    const panelGeo = new THREE.PlaneGeometry(CUBE * 0.76, CUBE * 0.76);
    const symbols = [
      polygon(32, 0.11),          // circle
      polygon(3, 0.13),           // triangle
      polygon(5, 0.13, 0.058),    // star
      polygon(4, 0.125),          // diamond
      polygon(6, 0.115),          // hexagon
    ];
    const paints = PAINT.map((c) => mat(c, 0.55));
    const woods = [mat(WOOD, 0.75), mat(0xcf9f66, 0.75), mat(0xe2bb86, 0.75)];
    const cream = mat(0xf7ead0, 0.8);

    const faces = [
      { n: [0, 0, 1], rot: [0, 0, 0] },
      { n: [0, 0, -1], rot: [0, Math.PI, 0] },
      { n: [1, 0, 0], rot: [0, Math.PI / 2, 0] },
      { n: [-1, 0, 0], rot: [0, -Math.PI / 2, 0] },
      { n: [0, 1, 0], rot: [-Math.PI / 2, 0, 0] },
    ];

    let index = 0;
    for (let layer = 0; layer < LAYERS; layer++) {
      for (let ix = -1; ix <= 1; ix++) {
        for (let iz = -1; iz <= 1; iz++) {
          if (ix === 0 && iz === 0) continue; // the tower is hollow
          const paint = paints[(index * 5 + layer) % paints.length];
          // some blocks are painted, some are bare wood
          const painted = (index + layer) % 3 !== 0;
          const cube = new THREE.Mesh(cubeGeo, painted ? paint : woods[index % woods.length]);
          cube.name = `cube-${index}`;
          cube.position.set(ix * (CUBE + GAP), CUBE / 2 + layer * (CUBE + 0.0008), iz * (CUBE + GAP));
          cube.castShadow = true;
          cube.receiveShadow = true;

          faces.forEach((f, k) => {
            const panel = new THREE.Mesh(panelGeo, painted ? cream : paint);
            panel.name = `panel-${index}-${k}`;
            panel.position.set(f.n[0]!, f.n[1]!, f.n[2]!).multiplyScalar(CUBE / 2 + 0.0015);
            panel.rotation.set(f.rot[0]!, f.rot[1]!, f.rot[2]!);
            panel.receiveShadow = true;
            const sym = new THREE.Mesh(symbols[(index + k) % symbols.length], painted ? paint : cream);
            sym.name = `symbol-${index}-${k}`;
            sym.position.z = 0.0015;
            sym.receiveShadow = true;
            panel.add(sym);
            cube.add(panel);
          });

          scene.add(cube);
          body(cube, { type: 'dynamic', mass: 0.8, friction: 0.7, restitution: 0.12 });
          tag(cube, { subject: true });
          index++;
        }
      }
    }

    // ---------- prism roof ----------
    const side = 3 * CUBE + 2 * GAP;
    const roofH = 0.75;
    const tri = new THREE.Shape();
    tri.moveTo(-side / 2, 0);
    tri.lineTo(side / 2, 0);
    tri.lineTo(0, roofH);
    tri.closePath();
    const roofGeo = new THREE.ExtrudeGeometry(tri, { depth: side, bevelEnabled: false });
    roofGeo.center();
    const roof = new THREE.Mesh(roofGeo, mat(0xc23b34, 0.6));
    roof.name = 'roof';
    roof.position.set(0, LAYERS * (CUBE + 0.0008) + roofH / 2 + 0.001, 0);
    roof.castShadow = true;
    roof.receiveShadow = true;
    scene.add(roof);
    body(roof, { type: 'dynamic', mass: 1.5, friction: 0.7, restitution: 0.1 });
    tag(roof, { subject: true });

    // ---------- ball ----------
    const ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 48, 32), mat(0x3a4250, 0.28, 0.85));
    ball.name = 'heavy-ball';
    ball.castShadow = true;
    ball.receiveShadow = true;
    // bands make the rotation visible
    for (let i = 0; i < 2; i++) {
      const band = new THREE.Mesh(new THREE.TorusGeometry(BALL_R, 0.028, 12, 64), mat(0xe0b04a, 0.3, 0.8));
      band.name = `ball-band-${i}`;
      band.rotation.y = i * Math.PI / 2;
      band.castShadow = true;
      ball.add(band);
    }
    // arc: hits the lower third of the tower at about t = 1.1 s
    ball.position.set(-9, 1.5, 0.15);
    scene.add(ball);
    body(ball, { type: 'dynamic', mass: 28, friction: 0.8, restitution: 0.25, velocity: [7.1, 5.2, 0], angularDamping: 1.5 });
    tag(ball, { subject: true });

    // ---------- camera ----------
    camera.fov = 40;
    camera.near = 0.1;
    camera.far = 100;
    camera.updateProjectionMatrix();

    const keys = [
      { t: 0.0, p: [-3.4, 4.0, 13.8], l: [-2.6, 2.3, 0] },
      { t: 1.1, p: [-1.8, 3.9, 12.2], l: [-0.8, 2.2, 0] },
      { t: 2.6, p: [1.6, 5.2, 13.2], l: [1.0, 1.4, 0] },
      { t: 6.0, p: [-1.0, 8.0, 13.6], l: [2.0, 0.3, -0.3] },
    ];
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const look = new THREE.Vector3();
    const shot = (time: number) => {
      let i = 0;
      while (i < keys.length - 2 && time > keys[i + 1]!.t) i++;
      const k0 = keys[i]!;
      const k1 = keys[i + 1]!;
      const u = THREE.MathUtils.smoothstep(time, k0.t, k1.t);
      camera.position.copy(a.fromArray(k0.p)).lerp(b.fromArray(k1.p), u);
      look.copy(a.fromArray(k0.l)).lerp(b.fromArray(k1.l), u);
      // slight shake on impact
      const dt = time - 1.1;
      if (dt > 0 && dt < 0.5) camera.position.y += Math.sin(dt * 55) * 0.07 * Math.exp(-dt * 9);
      camera.lookAt(look);
    };
    shot(0);
    onFrame(shot);
  },
};
