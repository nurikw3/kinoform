import { BoxGeometry, Color, Fog, Mesh, MeshStandardMaterial, SphereGeometry } from 'three';
import type { BuildContext } from '../core/types.ts';

export const PROMPT = 'A ball knocks over a row of dominoes one after another, and the camera flies along';

export const DOMINO = { thickness: 0.08, height: 0.5, width: 0.26 };
export const DOMINO_COUNT = 12;
export const BALL_RADIUS = 0.13;

const PAPER = 0xefe8dc;
const PALETTE = [0x1f4d3a, 0xa8432f, 0xc8912f, 0x22263a];
const SPACING = 0.27;
/** Radians the row turns between neighbours. */
const BEND = 0.09;

export interface Pose {
  x: number;
  z: number;
  /** Direction of travel along the row, radians from +X towards +Z. */
  heading: number;
}

/** A gentle arc centred near the origin. */
export function rowPose(index: number): Pose {
  const radius = SPACING / BEND;
  const heading = (index - (DOMINO_COUNT - 1) / 2) * BEND;
  return { x: radius * Math.sin(heading), z: radius * (1 - Math.cos(heading)) - 0.2, heading };
}

/** Warm seamless table-top: background, fog and floor share one paper tone. */
export function addTable({ scene, body }: BuildContext): void {
  scene.background = new Color(PAPER);
  scene.fog = new Fog(PAPER, 7, 16);

  const floor = new Mesh(new BoxGeometry(40, 0.2, 40), new MeshStandardMaterial({ color: PAPER, roughness: 0.95 }));
  floor.name = 'floor';
  floor.position.y = -0.1;
  floor.receiveShadow = true;
  scene.add(floor);
  body(floor, { type: 'fixed', friction: 0.7 });
}

export function createDomino(index: number, pose: Pose): Mesh {
  const domino = new Mesh(
    new BoxGeometry(DOMINO.thickness, DOMINO.height, DOMINO.width),
    new MeshStandardMaterial({ color: PALETTE[index % PALETTE.length], roughness: 0.45 }),
  );
  domino.name = `domino_${index + 1}`;
  domino.position.set(pose.x, DOMINO.height / 2, pose.z);
  domino.rotation.y = -pose.heading;
  domino.castShadow = true;
  domino.receiveShadow = true;
  return domino;
}

export function createBall(): Mesh {
  const ball = new Mesh(
    new SphereGeometry(BALL_RADIUS, 48, 32),
    new MeshStandardMaterial({ color: 0xb5482f, roughness: 0.2, metalness: 0.15 }),
  );
  ball.name = 'ball';
  ball.castShadow = true;
  ball.receiveShadow = true;
  return ball;
}
