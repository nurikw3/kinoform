# Scene API

Give this page to the AI that writes your scene.

A scene is one TypeScript file with a default export: plain Three.js plus rigid-body physics.
Units are metres, seconds and kilograms. Y is up, gravity is 9.81 down.

The file can live anywhere: `three` is resolved from Kinoform if your folder doesn't have it.

## A complete scene

```ts
import * as THREE from 'three';

export default {
  id: 'box-drop',
  title: 'A crate falls on a rug',
  prompt: 'A crate falls on a rug. The camera slowly moves in.', // what the user asked for
  duration: 3, // seconds
  fps: 30,
  aspect: 16 / 9,
  build({ scene, camera, body, tag, onFrame }) {
    scene.background = new THREE.Color(0xefe8dc);
    const sun = new THREE.DirectionalLight(0xffffff, 2.5);
    sun.position.set(3, 5, 4);
    scene.add(sun, new THREE.AmbientLight(0xffffff, 0.6));

    const rug = new THREE.Mesh(
      new THREE.BoxGeometry(6, 0.1, 4),
      new THREE.MeshStandardMaterial({ color: 0xa8432f }),
    );
    rug.name = 'rug';
    rug.position.y = -0.05;
    scene.add(rug);
    body(rug, { type: 'fixed' });

    const crate = new THREE.Mesh(
      new THREE.BoxGeometry(0.6, 0.6, 0.6),
      new THREE.MeshStandardMaterial({ color: 0xc98f4e }),
    );
    crate.name = 'crate';
    crate.position.set(0, 2, 0);
    crate.rotation.z = 0.3;
    scene.add(crate);
    body(crate, { type: 'dynamic', mass: 5, velocity: [0, -0.5, 0] });
    tag(crate, { subject: true });

    onFrame((time) => {
      camera.position.set(0, 1.6, 6 - 0.4 * time);
      camera.lookAt(0, 0.8, 0);
    });
  },
};
```

For type checking, add `satisfies SceneDefinition` with the type from `src/core/types.ts`.

## What `build` receives

- **`scene`**, **`camera`**: a `THREE.Scene` and the `THREE.PerspectiveCamera` the viewer sees.
- **`body(mesh, options)`** adds physics.
  - `type`: `'dynamic'` or `'fixed'`.
  - Optional: `mass`, `friction`, `restitution`, `velocity: [x, y, z]`, `angularDamping`.
  - The collider is built from the mesh and its solid child meshes. Boxes, spheres and cylinders are exact, other shapes become convex hulls, so holes are filled.
  - Every body needs a unique `mesh.name`.
  - There is no rolling resistance: a ball on a flat floor rolls forever unless you set `angularDamping` or put something in its way.
- **`tag(object, options)`** tells the linter what you mean.
  - `{ subject: true }`: the camera should show this object the whole time.
  - `{ subject: { from: 1, to: 4 } }`: only between these seconds, for an object that leaves on purpose.
  - `{ allow: ['floating'] }`: the object breaks this rule on purpose.
  - `{ allow: [{ rule: 'occluded', from: 2, to: 4 }] }`: only between these seconds, for example a train in a tunnel.
  - Tag at least one object. Without a subject the camera and light checks have nothing to look at.
- **`onFrame((time) => { ... })`** runs on every frame after physics. Move the camera and objects without physics here, as a function of `time` only. It runs again whenever a frame is shown, in any order: no `Math.random()`, counters or `+=`. Materials, lights and fog may change here too.

## Good to know

- Give meshes and groups meaningful names: the linter uses them in its messages.
- Shadows are on, but you set `castShadow` and `receiveShadow` yourself.
- No external files, textures or packages other than `three`.
