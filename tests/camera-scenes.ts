import {
  AmbientLight, BoxGeometry, DirectionalLight, Mesh, MeshStandardMaterial, SphereGeometry,
} from 'three';
import type { BuildContext, ObjectTag, SceneDefinition } from '../src/core/types.ts';

export function scene(id: string, build: (ctx: BuildContext) => void, duration = 4): SceneDefinition {
  return {
    id, title: id, prompt: '', duration, fps: 30, aspect: 16 / 9,
    build: (ctx) => {
      const sun = new DirectionalLight(0xffffff, 2);
      sun.position.set(3, 5, 4);
      ctx.scene.add(new AmbientLight(0xffffff, 0.8), sun);
      addBox(ctx, 'floor', [40, 0.2, 40], [0, -0.1, 0]);
      ctx.body(ctx.scene.getObjectByName('floor')!, { type: 'fixed' });
      ctx.camera.position.set(0, 2.5, 8);
      ctx.camera.lookAt(0, 0.5, 0);
      build(ctx);
    },
  };
}

export function addBox(ctx: BuildContext, name: string, size: [number, number, number], at: [number, number, number]) {
  const mesh = new Mesh(new BoxGeometry(...size), new MeshStandardMaterial());
  mesh.name = name;
  mesh.position.set(...at);
  ctx.scene.add(mesh);
  return mesh;
}

/** A ball carried along x by onFrame, so that the test controls where it is. */
export function mover(
  ctx: BuildContext, name: string, x: (time: number) => number, tag: ObjectTag = { subject: true }, z = 0,
) {
  const ball = new Mesh(new SphereGeometry(0.4), new MeshStandardMaterial());
  ball.name = name;
  ball.position.set(x(0), 0.4, z);
  ctx.scene.add(ball);
  ctx.tag(ball, tag);
  ctx.onFrame((time) => void (ball.position.x = x(time)));
  return ball;
}

export const rollsAway = (): SceneDefinition => scene('rolls-away', (ctx) => {
  mover(ctx, 'ball', (t) => 3 * t);
});
