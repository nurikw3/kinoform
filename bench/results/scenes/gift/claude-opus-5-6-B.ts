import * as THREE from 'three';

const G = 9.81;
const DURATION = 8;
const LAUNCH = 0.8; // the box stays closed until this moment

// Gift box
const HALF = 0.6;
const HEIGHT = 1.0;
const WALL = 0.05;

// Lid, measured from the centre of its top slab
const LID_HALF = 0.65;
const LID_START_Y = HEIGHT + 0.03;
const LID_REST_Y = 0.19;
const LID_UP = 5.8;
const LID_OUT = 1.8;
const LID_CLEAR = 0.05; // rises straight up until the rim has cleared the walls
const LID_FLIGHT =
  (LID_UP + Math.sqrt(LID_UP ** 2 + 2 * G * (LID_START_Y - LID_REST_Y))) / G;

// Ball
const RADIUS = 0.28;
const PLATE_TOP = 0.42;
const BALL_START_Y = PLATE_TOP + RADIUS;
const BALL_UP = 4.6;
const BALL_OUT = 1.35;

const BALL_ANGLE = 0.4;
const LID_ANGLE = BALL_ANGLE + 2.18;

/** Height and travelled distance of the ball, `t` seconds after launch. */
function ballMotion(t: number): { y: number; distance: number } {
  if (t <= 0) return { y: BALL_START_Y, distance: 0 };
  let startY = BALL_START_Y;
  let up = BALL_UP;
  let out = BALL_OUT;
  let distance = 0;
  let left = t;
  for (let hop = 0; hop < 8; hop++) {
    const impact = Math.sqrt(up * up + 2 * G * (startY - RADIUS));
    const flight = (up + impact) / G;
    if (left < flight) {
      return {
        y: startY + up * left - 0.5 * G * left * left,
        distance: distance + out * left,
      };
    }
    left -= flight;
    distance += out * flight;
    startY = RADIUS;
    up = impact * 0.6;
    out *= hop < 3 ? 0.65 : 0.9;
  }
  // Roll to a stop
  const slowing = 0.25;
  const rolling = Math.min(left, out / slowing);
  return {
    y: RADIUS,
    distance: distance + out * rolling - 0.5 * slowing * rolling * rolling,
  };
}

/** Height, travelled distance and forward turn of the lid, `t` seconds after launch. */
function lidMotion(t: number): { y: number; distance: number; turn: number } {
  if (t <= 0) {
    // Something inside wants out: two small rattles before the pop
    const p = THREE.MathUtils.clamp((t + 0.5) / 0.4, 0, 1);
    return {
      y: LID_START_Y + 0.025 * Math.abs(Math.sin(p * Math.PI * 2)),
      distance: 0,
      turn: 0,
    };
  }
  const airborne = LID_FLIGHT - LID_CLEAR;
  if (t < LID_FLIGHT) {
    const free = Math.max(0, t - LID_CLEAR);
    return {
      y: LID_START_Y + LID_UP * t - 0.5 * G * t * t,
      distance: LID_OUT * free,
      turn: (Math.PI * 2 * free) / airborne,
    };
  }
  // One small bounce, then a short slide
  const landed = LID_OUT * airborne;
  const hopUp = 1.1;
  const hopOut = 0.5;
  const hopTime = (2 * hopUp) / G;
  const s = t - LID_FLIGHT;
  if (s < hopTime) {
    return {
      y: LID_REST_Y + hopUp * s - 0.5 * G * s * s,
      distance: landed + hopOut * s,
      turn: 0.04 * Math.sin((Math.PI * s) / hopTime),
    };
  }
  const friction = 4;
  const slide = Math.min(s - hopTime, hopOut / friction);
  return {
    y: LID_REST_Y,
    distance: landed + hopOut * hopTime + hopOut * slide - 0.5 * friction * slide * slide,
    turn: 0,
  };
}

export default {
  id: 'gift-box-pop',
  title: 'A gift box pops open',
  prompt:
    'A gift box opens: the lid flies off and a ball pops out. The camera circles around the box.',
  duration: DURATION,
  fps: 30,
  aspect: 16 / 9,
  build({ scene, camera, body, tag, onFrame }) {
    const backdrop = new THREE.Color(0xf3dfd0);
    scene.background = backdrop;
    scene.fog = new THREE.Fog(backdrop, 12, 32);

    // Light
    const sun = new THREE.DirectionalLight(0xfff1dc, 2.6);
    sun.name = 'sun';
    sun.position.set(4, 8, 3);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -5;
    sun.shadow.camera.right = 5;
    sun.shadow.camera.top = 5;
    sun.shadow.camera.bottom = -5;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 20;
    sun.shadow.normalBias = 0.02;
    scene.add(sun, new THREE.HemisphereLight(0xffffff, 0xe0b8a0, 1.3));

    // Materials
    const paper = new THREE.MeshStandardMaterial({ color: 0x1f8a8c, roughness: 0.6 });
    const lidPaper = new THREE.MeshStandardMaterial({ color: 0x28a3a3, roughness: 0.55 });
    const ribbon = new THREE.MeshStandardMaterial({ color: 0xf6c445, roughness: 0.35 });
    const metal = new THREE.MeshStandardMaterial({
      color: 0xb9c0c8,
      roughness: 0.35,
      metalness: 0.5,
    });

    const addBox = (
      parent: THREE.Object3D,
      name: string,
      size: [number, number, number],
      position: [number, number, number],
      material: THREE.Material,
    ) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
      mesh.name = name;
      mesh.position.set(...position);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    };

    // Floor
    const floor = new THREE.Mesh(
      new THREE.CylinderGeometry(40, 40, 0.1, 64),
      new THREE.MeshStandardMaterial({ color: 0xeccbb5, roughness: 0.95 }),
    );
    floor.name = 'floor';
    floor.position.y = -0.05;
    floor.receiveShadow = true;
    scene.add(floor);
    body(floor, { type: 'fixed' });

    // Open box: a bottom panel carrying four walls
    const giftBox = addBox(
      scene,
      'gift-box',
      [HALF * 2, WALL, HALF * 2],
      [0, WALL / 2, 0],
      paper,
    );
    const wallHeight = HEIGHT - WALL;
    const wallY = HEIGHT / 2; // relative to the bottom panel's centre
    const wallOffset = HALF - WALL / 2;
    const innerWidth = (HALF - WALL) * 2;
    const stripHeight = 0.83;
    const stripY = stripHeight / 2 - WALL / 2;
    for (const side of [-1, 1]) {
      const label = side < 0 ? 'a' : 'b';
      addBox(giftBox, `wall-x-${label}`, [WALL, wallHeight, HALF * 2], [side * wallOffset, wallY, 0], paper);
      addBox(giftBox, `wall-z-${label}`, [innerWidth, wallHeight, WALL], [0, wallY, side * wallOffset], paper);
      addBox(giftBox, `ribbon-x-${label}`, [0.01, stripHeight, 0.18], [side * (HALF + 0.005), stripY, 0], ribbon);
      addBox(giftBox, `ribbon-z-${label}`, [0.18, stripHeight, 0.01], [0, stripY, side * (HALF + 0.005)], ribbon);
    }
    body(giftBox, { type: 'fixed' });
    tag(giftBox, { subject: true });

    // Spring that throws the ball out
    const turns = 5;
    const points: THREE.Vector3[] = [];
    for (let i = 0; i <= turns * 16; i++) {
      const p = i / (turns * 16);
      const a = p * turns * Math.PI * 2;
      points.push(new THREE.Vector3(Math.cos(a) * 0.17, p, Math.sin(a) * 0.17));
    }
    const spring = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 200, 0.016, 8),
      metal,
    );
    spring.name = 'spring';
    spring.position.y = WALL;
    scene.add(spring);

    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.04, 32), metal);
    plate.name = 'spring-plate';
    plate.castShadow = true;
    plate.receiveShadow = true;
    scene.add(plate);

    // Lid
    const lid = new THREE.Group();
    lid.name = 'lid';
    scene.add(lid);
    addBox(lid, 'lid-top', [LID_HALF * 2, 0.06, LID_HALF * 2], [0, 0, 0], lidPaper);
    addBox(lid, 'lid-ribbon-x', [LID_HALF * 2 + 0.02, 0.015, 0.18], [0, 0.0375, 0], ribbon);
    addBox(lid, 'lid-ribbon-z', [0.18, 0.017, LID_HALF * 2 + 0.02], [0, 0.0385, 0], ribbon);
    for (const side of [-1, 1]) {
      const label = side < 0 ? 'a' : 'b';
      const rim = side * (LID_HALF - 0.02);
      const outside = side * (LID_HALF + 0.005);
      addBox(lid, `rim-x-${label}`, [0.04, 0.16, LID_HALF * 2], [rim, -0.11, 0], lidPaper);
      addBox(lid, `rim-z-${label}`, [LID_HALF * 2 - 0.08, 0.16, 0.04], [0, -0.11, rim], lidPaper);
      addBox(lid, `rim-ribbon-x-${label}`, [0.01, 0.22, 0.18], [outside, -0.08, 0], ribbon);
      addBox(lid, `rim-ribbon-z-${label}`, [0.18, 0.22, 0.01], [0, -0.08, outside], ribbon);

      const loop = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.035, 14, 36), ribbon);
      loop.name = `bow-loop-${label}`;
      loop.position.set(side * 0.16, 0.18, 0);
      loop.rotation.z = side * 0.35;
      loop.scale.set(1.15, 0.7, 1.8);
      loop.castShadow = true;
      lid.add(loop);
    }
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.075, 24, 16), ribbon);
    knot.name = 'bow-knot';
    knot.position.y = 0.11;
    knot.castShadow = true;
    lid.add(knot);
    tag(lid, { allow: [{ rule: 'floating', from: 0, to: 2.6 }] });

    // Beach ball: six coloured wedges, so its spin is visible
    const ball = new THREE.Group();
    ball.name = 'ball';
    scene.add(ball);
    const colors = [0xe8483f, 0xfff6e6, 0xf08a24, 0xfff6e6, 0xd9366f, 0xfff6e6];
    colors.forEach((color, i) => {
      const wedge = new THREE.Mesh(
        new THREE.SphereGeometry(RADIUS, 12, 32, (i * Math.PI) / 3, Math.PI / 3),
        new THREE.MeshStandardMaterial({ color, roughness: 0.35 }),
      );
      wedge.name = `ball-wedge-${i + 1}`;
      wedge.castShadow = true;
      wedge.receiveShadow = true;
      ball.add(wedge);
    });
    tag(ball, {
      subject: { from: 1.1, to: DURATION },
      allow: [{ rule: 'floating', from: 0, to: 3.7 }],
    });

    // Horizontal directions, and the axes for turning forward along them
    const up = new THREE.Vector3(0, 1, 0);
    const ballDir = new THREE.Vector3(Math.cos(BALL_ANGLE), 0, Math.sin(BALL_ANGLE));
    const lidDir = new THREE.Vector3(Math.cos(LID_ANGLE), 0, Math.sin(LID_ANGLE));
    const ballAxis = new THREE.Vector3().crossVectors(up, ballDir);
    const lidAxis = new THREE.Vector3().crossVectors(up, lidDir);

    // The orbit starts so that the box never hides the ball after it lands
    const orbitStart = BALL_ANGLE + Math.PI - THREE.MathUtils.degToRad(40);
    camera.fov = 45;
    camera.near = 0.1;
    camera.far = 100;
    camera.updateProjectionMatrix();

    onFrame((time) => {
      const t = time - LAUNCH;

      const l = lidMotion(t);
      lid.position.set(lidDir.x * l.distance, l.y, lidDir.z * l.distance);
      lid.quaternion.setFromAxisAngle(lidAxis, l.turn);

      const b = ballMotion(t);
      ball.position.set(ballDir.x * b.distance, b.y, ballDir.z * b.distance);
      ball.quaternion.setFromAxisAngle(ballAxis, b.distance / RADIUS);

      // The spring extends and wobbles to rest
      const s = Math.max(0, t);
      const plateTop = PLATE_TOP + 0.3 * (1 - Math.exp(-6 * s) * Math.cos(18 * s));
      plate.position.y = plateTop - 0.02;
      spring.scale.y = plateTop - 0.04 - WALL;

      // One full circle around the box
      const angle = orbitStart + (time / DURATION) * Math.PI * 2;
      camera.position.set(Math.cos(angle) * 6.6, 3.3, Math.sin(angle) * 6.6);
      camera.lookAt(0, 0.95, 0);
    });
  },
};
