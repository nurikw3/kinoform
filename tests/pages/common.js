import * as THREE from 'three';

export function stage({ camera: from = [0, 4, 10] } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(innerWidth, innerHeight);
  document.body.append(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 200);
  camera.position.set(...from);
  camera.lookAt(0, 0.5, 0);
  const floor = new THREE.Mesh(new THREE.BoxGeometry(60, 0.2, 20), new THREE.MeshStandardMaterial({ color: 0x556655 }));
  floor.name = 'floor';
  floor.position.y = -0.1;
  const sun = new THREE.DirectionalLight(0xffffff, 2);
  sun.position.set(3, 6, 5);
  scene.add(floor, sun, new THREE.AmbientLight(0xffffff, 0.6));
  return { renderer, scene, camera };
}

export function mesh(name, geometry, color = 0xcc4433) {
  const made = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color }));
  made.name = name;
  return made;
}
