import * as THREE from 'three';

export default {
  id: 'seesaw-launch',
  title: 'A stone launches a cube from a seesaw',
  prompt: 'A heavy stone drops onto one end of a seesaw and launches a small cube into the air. The camera stays still.',
  duration: 4,
  fps: 30,
  aspect: 16 / 9,
  build({ scene, camera, body, tag }) {
    scene.background = new THREE.Color(0xbcd7e8);

    camera.fov = 40;
    camera.position.set(0.1, 1.7, 5.6);
    camera.lookAt(0.1, 1.05, 0);
    camera.updateProjectionMatrix();

    const sun = new THREE.DirectionalLight(0xfff2dd, 2.4);
    sun.position.set(2.5, 5, 3.5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    scene.add(sun, new THREE.HemisphereLight(0xdcebff, 0x6b5a44, 1.0));

    const material = (color: number, roughness = 0.8) =>
      new THREE.MeshStandardMaterial({ color, roughness });

    const add = (name: string, geometry: THREE.BufferGeometry, mat: THREE.Material) => {
      const mesh = new THREE.Mesh(geometry, mat);
      mesh.name = name;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      scene.add(mesh);
      return mesh;
    };

    const ground = add('ground', new THREE.BoxGeometry(14, 0.2, 8), material(0x8aa35b, 1));
    ground.position.y = -0.1;
    body(ground, { type: 'fixed', friction: 0.9 });

    const tilt = 0.25;
    const length = 3;
    const thickness = 0.1;
    const pivotRadius = 0.1;
    const cubeSize = 0.24;
    // Puts the low end of the tilted plank just on the ground.
    const pivotHeight = (length / 2) * Math.sin(tilt) - pivotRadius * Math.cos(tilt) + 0.002;

    const along = new THREE.Vector3(Math.cos(tilt), Math.sin(tilt), 0);
    const normal = new THREE.Vector3(-Math.sin(tilt), Math.cos(tilt), 0);
    const onPlank = (distance: number, lift: number) =>
      new THREE.Vector3(0, pivotHeight, 0)
        .addScaledVector(normal, pivotRadius + lift)
        .addScaledVector(along, distance);

    const pivot = add(
      'pivot log',
      new THREE.CylinderGeometry(pivotRadius, pivotRadius, 0.8, 32),
      material(0x5b4632),
    );
    pivot.rotation.x = Math.PI / 2;
    pivot.position.y = pivotHeight;
    body(pivot, { type: 'fixed', friction: 1 });

    const standHeight = pivotHeight - pivotRadius;
    const stand = add('pivot stand', new THREE.BoxGeometry(0.16, standHeight, 0.7), material(0x4a3828));
    stand.position.y = standHeight / 2;
    body(stand, { type: 'fixed' });

    const plank = add('plank', new THREE.BoxGeometry(length, thickness, 0.55), material(0xb98550));
    plank.position.copy(onPlank(0, thickness / 2));
    plank.rotation.z = tilt;
    body(plank, { type: 'dynamic', mass: 4, friction: 1, restitution: 0 });
    tag(plank, { subject: true });

    const cube = add('small cube', new THREE.BoxGeometry(cubeSize, cubeSize, cubeSize), material(0xe2483d, 0.5));
    cube.position.copy(onPlank(-1.27, thickness + cubeSize / 2 + 0.001));
    cube.rotation.z = tilt;
    body(cube, { type: 'dynamic', mass: 0.4, friction: 0.8, restitution: 0.15 });
    tag(cube, { subject: true });

    const stoneMaterial = new THREE.MeshStandardMaterial({ color: 0x77767a, roughness: 1, flatShading: true });
    const stone = add('heavy stone', new THREE.DodecahedronGeometry(0.29), stoneMaterial);
    stone.position.set(onPlank(1.2, thickness).x, 2.25, 0);
    stone.rotation.set(0.4, 0.2, 0.3);
    body(stone, { type: 'dynamic', mass: 18, friction: 0.9, restitution: 0.05, angularDamping: 1.5 });
    tag(stone, { subject: true });
  },
};
