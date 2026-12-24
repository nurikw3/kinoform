import * as THREE from 'three';

const TRAIN_SPEED = 4;
const TRAIN_START_X = -9;
const WALL_X = 2;
const TRACK_TOP = 0.01;

export default {
  id: 'train-through-wall',
  title: 'A toy train crashes through a block wall',
  prompt: 'A toy train drives along a straight track and crashes through a wall of blocks. The camera travels alongside the train.',
  duration: 4,
  fps: 30,
  aspect: 16 / 9,
  build({ scene, camera, body, tag, onFrame }) {
    scene.background = new THREE.Color(0xd9e4ec);
    const sun = new THREE.DirectionalLight(0xffffff, 2.5);
    sun.position.set(4, 6, 5);
    sun.castShadow = true;
    scene.add(sun, new THREE.AmbientLight(0xffffff, 0.6));

    // Ground: top surface sits at y = 0
    const ground = new THREE.Mesh(
      new THREE.BoxGeometry(60, 0.2, 10),
      new THREE.MeshStandardMaterial({ color: 0x7c9a5b }),
    );
    ground.name = 'ground';
    ground.position.y = -0.1;
    ground.receiveShadow = true;
    scene.add(ground);
    // Frictionless so the train keeps its speed; the camera path relies on this
    body(ground, { type: 'fixed', friction: 0 });

    // Track strip, visual only, lying on the ground. Top surface at TRACK_TOP.
    const track = new THREE.Mesh(
      new THREE.BoxGeometry(40, 0.01, 1.4),
      new THREE.MeshStandardMaterial({ color: 0x4a4a4f }),
    );
    track.name = 'track';
    track.position.set(0, TRACK_TOP / 2, 0);
    track.receiveShadow = true;
    scene.add(track);

    // Wall of blocks: 4 rows, 3 columns, sitting on the track
    const blockSize = 0.5;
    const blockY0 = TRACK_TOP + blockSize / 2;
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 3; col++) {
        const hue = (row * 3 + col) / 12;
        const block = new THREE.Mesh(
          new THREE.BoxGeometry(blockSize, blockSize, blockSize),
          new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(hue, 0.6, 0.55) }),
        );
        block.name = `block-${row}-${col}`;
        block.position.set(WALL_X, blockY0 + row * blockSize, (col - 1) * blockSize);
        block.castShadow = true;
        block.receiveShadow = true;
        scene.add(block);
        body(block, { type: 'dynamic', mass: 0.5, friction: 0.8, restitution: 0.1 });
      }
    }

    // Toy locomotive: a box body with a cab as a solid child.
    // Bottom sits on TRACK_TOP, so the centre is at TRACK_TOP + 0.4.
    const train = new THREE.Mesh(
      new THREE.BoxGeometry(1.6, 0.8, 0.8),
      new THREE.MeshStandardMaterial({ color: 0xc0392b }),
    );
    train.name = 'train';
    train.position.set(TRAIN_START_X, TRACK_TOP + 0.4, 0);
    train.castShadow = true;
    scene.add(train);

    const cab = new THREE.Mesh(
      new THREE.BoxGeometry(0.7, 0.4, 0.7),
      new THREE.MeshStandardMaterial({ color: 0x1f2d3d }),
    );
    cab.name = 'train-cab';
    cab.position.set(-0.4, 0.6, 0);
    cab.castShadow = true;
    train.add(cab);

    body(train, {
      type: 'dynamic',
      mass: 800,
      friction: 0,
      angularDamping: 1,
      velocity: [TRAIN_SPEED, 0, 0],
    });
    tag(train, { subject: true });

    // Camera rides alongside the train for the whole shot. The 800 kg train
    // barely slows when the 0.5 kg blocks scatter, so the constant-speed path
    // keeps it framed through the crash and after.
    onFrame((time) => {
      const trainX = TRAIN_START_X + TRAIN_SPEED * time;
      camera.position.set(trainX - 1, 1, 4);
      camera.lookAt(trainX + 1, 0.6, 0);
    });
  },
};
