import { Frustum, Matrix4, Raycaster, Vector3 } from 'three';
import type { Mesh, Object3D } from 'three';
import type { BakedScene } from '../src/core/types.ts';
import { isVisible, materialsOf, meshesOf, viewCameraOf } from '../src/lint/shared.ts';
import { surfaceOf } from '../src/lint/surface.ts';

/** Metres: a surface this close in front of a point lies on the object rather than hides it. */
const SKIN = 0.03;

const isOpaque = (mesh: Mesh): boolean =>
  isVisible(mesh) && materialsOf(mesh).every((m) => m.visible && !m.transparent && m.depthWrite);

/**
 * Share of each object's camera-facing surface that is in the picture and uncovered on the last
 * frame, or null when the object has no surface to judge by. Leaves the scene at frame 0.
 */
export function visibleAtEnd(baked: BakedScene, objects: readonly Object3D[]): (number | null)[] {
  baked.applyFrame(baked.frameCount - 1);
  const camera = viewCameraOf(baked);
  const eye = camera.getWorldPosition(new Vector3());
  const frustum = new Frustum().setFromProjectionMatrix(
    new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
  );
  const solid = meshesOf(baked.scene).filter(isOpaque);
  const raycaster = new Raycaster();
  raycaster.camera = camera;
  raycaster.near = camera.near;

  const shares = objects.map((object) => {
    if (!isVisible(object)) return 0;
    const own = new Set<Object3D>();
    object.traverse((part) => void own.add(part));
    const others = solid.filter((mesh) => !own.has(mesh));
    const facing = (surfaceOf(object) ?? []).filter(({ position, normal }) =>
      !normal || normal.dot(new Vector3().subVectors(eye, position)) > 0);
    if (facing.length === 0) return null;
    const seen = facing.filter(({ position }) => {
      if (!frustum.containsPoint(position)) return false;
      const direction = new Vector3().subVectors(position, eye);
      raycaster.far = direction.length() - SKIN;
      raycaster.set(eye, direction.normalize());
      return raycaster.intersectObjects(others, false).length === 0;
    });
    return seen.length / facing.length;
  });
  baked.applyFrame(0);
  return shares;
}
