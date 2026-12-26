import type { Object3D } from 'three';
import type { BakedScene, LintIssue } from '../core/types.ts';
import { lookOf, surroundingsOf } from './look.ts';
import { isAllowed, isVisible } from './shared.ts';

/** Matrix element or effective fov change below which nothing is seen to move. */
const UNCHANGED = 1e-4;

type Drawable = Object3D & { isMesh?: boolean; isLine?: boolean; isPoints?: boolean; isSprite?: boolean; isLight?: boolean; isBone?: boolean };

/** Everything whose motion changes the picture. */
function watched(baked: BakedScene): Object3D[] {
  const objects: Object3D[] = [];
  baked.scene.traverse((node: Drawable) => {
    if (node.isMesh || node.isLine || node.isPoints || node.isSprite || node.isLight || node.isBone) objects.push(node);
  });
  return objects;
}

function snapshot(baked: BakedScene, objects: readonly Object3D[]): number[][] {
  const poses = objects.map((object) => (isVisible(object) ? [...object.matrixWorld.elements, ...lookOf(object)] : []));
  const { camera, scene } = baked;
  return [...poses, [...camera.matrixWorld.elements, camera.getEffectiveFOV(), ...surroundingsOf(scene)]];
}

function isSame(a: number[][], b: number[][]): boolean {
  return a.every((pose, i) => pose.length === b[i]!.length
    && pose.every((value, j) => Math.abs(value - b[i]![j]!) <= UNCHANGED));
}

/** Leaves the scene posed on the last frame it looked at. */
export function checkStatic(baked: BakedScene): LintIssue[] {
  if (baked.frameCount < 2) return [];
  const last = (baked.frameCount - 1) / baked.definition.fps;
  // Only an allowance for the whole scene excuses a scene that never changes.
  const isExcused = [...baked.tags.keys()]
    .some((object) => isAllowed(baked, object, 'static', 0) && isAllowed(baked, object, 'static', last));
  if (isExcused) return [];
  const objects = watched(baked);
  baked.applyFrame(0);
  const first = snapshot(baked, objects);
  for (let frame = 1; frame < baked.frameCount; frame++) {
    baked.applyFrame(frame);
    if (!isSame(first, snapshot(baked, objects))) return [];
  }
  const end = (baked.frameCount - 1) / baked.definition.fps;
  return [{
    rule: 'static', severity: 'error', objects: [], start: 0, end, value: 0,
    message: `nothing changes for the whole ${end.toFixed(2)} s: no visible object, light, material or the camera`,
    fix: 'animate something in ctx.onFrame (an object, the camera, a light or a material), or give a body() a velocity',
  }];
}
