import { AmbientLight, PointLight, Vector3 } from 'three';
import type { SceneDefinition } from '../core/types.ts';
import { BALL_RADIUS, DOMINO_COUNT, PROMPT, addTable, createBall, createDomino, rowPose } from './domino-set.ts';

export const dominoBroken: SceneDefinition = {
  id: 'domino-broken',
  title: 'Dominoes with planted mistakes',
  prompt: PROMPT,
  duration: 5,
  fps: 30,
  aspect: 16 / 9,
  build(ctx) {
    const { scene, camera, body, tag, onFrame } = ctx;
    addTable(ctx);

    scene.add(new AmbientLight(0xffffff, 0.04));
    const lamp = new PointLight(0xffedd5, 3, 2);
    lamp.position.set(0, 4, 1);
    lamp.castShadow = true;
    scene.add(lamp);

    for (let i = 0; i < DOMINO_COUNT; i++) {
      const domino = createDomino(i, rowPose(i === 4 ? 3.1 : i));
      const raised = i === 8;
      if (raised) domino.position.y += 0.3;
      scene.add(domino);
      body(domino, { type: raised ? 'fixed' : 'dynamic', mass: 0.2, friction: 0.55, restitution: 0.05 });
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
      camera.position.set(-2.7 + time * 0.9, 1.45, 2.7);
      camera.lookAt(target.set(-0.55 + time * 0.9, 0.15, -0.05));
    });
  },
};
