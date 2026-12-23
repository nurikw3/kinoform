import { Quaternion, Vector3 } from 'three';
import type { Object3D } from 'three';

/** How far the offset between two carried objects may change, metres. */
const RIGID = 0.05;
/** How far the pair has to travel together before the overlap counts as a grip, metres. */
const TRAVEL = 0.25;
/** Share of the overlapping frames that must be rigid; the rest is picking up or letting go. */
const RIGID_SHARE = 0.5;

export interface PairPose {
  /** World position of the first object. */
  position: Vector3;
  /** Where the second one is, seen from the first. */
  offset: Vector3;
}

export function pairPoseOf(a: Object3D, b: Object3D): PairPose {
  const position = a.getWorldPosition(new Vector3());
  const toLocal = a.getWorldQuaternion(new Quaternion()).invert();
  return { position, offset: b.getWorldPosition(new Vector3()).sub(position).applyQuaternion(toLocal) };
}

/**
 * Whether the two objects travel as one over a real distance for most of the overlap. Resting
 * objects do not travel, and objects passing through each other change their offset.
 */
export function isCarried(poses: readonly PairPose[]): boolean {
  const needed = poses.length * RIGID_SHARE;
  let from = 0;
  let travel = 0;
  for (let i = 1; i < poses.length; i++) {
    if (poses[i]!.offset.distanceTo(poses[from]!.offset) > RIGID) {
      from = i;
      travel = 0;
      continue;
    }
    travel = Math.max(travel, poses[i]!.position.distanceTo(poses[from]!.position));
    if (travel >= TRAVEL && i - from + 1 >= needed) return true;
  }
  return false;
}
