import { poseAt } from '../camera/path.ts';
import type { BakedScene, CameraKey } from '../core/types.ts';

/**
 * The baked scene seen along a computed path. Objects and their recorded frames are the very same
 * ones, so nothing is simulated again. Aims the camera exactly as `withCamera` does.
 */
export function withKeys(baked: BakedScene, keys: readonly CameraKey[]): BakedScene {
  const { camera, definition: { fps } } = baked;
  return {
    ...baked,
    applyFrame(index) {
      baked.applyFrame(index);
      const frame = Math.min(baked.frameCount - 1, Math.max(0, Math.round(index) || 0));
      const { position, target, fov } = poseAt(keys, frame / fps, fps);
      camera.position.set(...position);
      camera.parent?.worldToLocal(camera.position);
      camera.lookAt(...target);
      camera.fov = fov;
      camera.updateProjectionMatrix();
      camera.updateWorldMatrix(true, false);
    },
  };
}
