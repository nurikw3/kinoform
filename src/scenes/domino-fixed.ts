import { AmbientLight, DirectionalLight, Vector3 } from 'three';
import type { SceneDefinition } from '../core/types.ts';
import { BALL_RADIUS, DOMINO_COUNT, PROMPT, addTable, createBall, createDomino, rowPose } from './domino-set.ts';

export const dominoFixed: SceneDefinition = {
  id: 'domino-fixed',
  title: 'Dominoes after the repair',
  prompt: PROMPT,
  duration: 5,
  fps: 30,
  aspect: 16 / 9,
  build(ctx) {
    const { scene, camera, body, tag, onFrame } = ctx;
    addTable(ctx);

    scene.add(new AmbientLight(0xffffff, 0.5));
    const lamp = new DirectionalLight(0xffedd5, 2);
    lamp.position.set(1, 4, 2);
    lamp.castShadow = true;
    scene.add(lamp);

    for (let i = 0; i < DOMINO_COUNT; i++) {
      const domino = createDomino(i, rowPose(i));
      scene.add(domino);
      body(domino, { type: 'dynamic', mass: 0.2, friction: 0.55, restitution: 0.05 });
      tag(domino, { subject: true });
    }

    const first = rowPose(0);
    const direction = new Vector3(Math.cos(first.heading), 0, Math.sin(first.heading));
    const ball = createBall();
    ball.position.set(first.x, BALL_RADIUS, first.z).addScaledVector(direction, -0.6);
    scene.add(ball);
    tag(ball, { subject: true });
    const speed = 1.8;
    body(ball, {
      type: 'dynamic',
      mass: 0.3,
      friction: 0.6,
      restitution: 0.1,
      velocity: [direction.x * speed, 0, direction.z * speed],
    });

    camera.fov = 38;
    const target = new Vector3();
    onFrame((time) => {
      // Travel with the chain: ease from the ball's run-up to the end of the row.
      const progress = Math.min(time / 3, 1);
      const x = -0.55 + 1.0 * progress * progress * (3 - 2 * progress);
      camera.position.set(x - 0.9, 1.6, 3.3);
      camera.lookAt(target.set(x, 0.15, -0.05));
    });
  },
};
