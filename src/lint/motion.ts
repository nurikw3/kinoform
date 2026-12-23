import { Mesh, Quaternion, Vector3 } from 'three';
import type { Object3D } from 'three';

/** Slower than this, metres per second, an object counts as resting. */
const ROLLING_SPEED = 0.1;
/** Faster than this up or down it is flying or falling rather than rolling. */
const LEVEL_SPEED = 0.2;
const TURNED = 0.02;
/** A camera that travelled less than this, metres, has not driven past anything. */
const CAMERA_TRAVEL = 0.2;

export interface Pose {
  position: Vector3;
  rotation: Quaternion;
}

export function poseOf(object: Object3D): Pose {
  return { position: object.getWorldPosition(new Vector3()), rotation: object.getWorldQuaternion(new Quaternion()) };
}

export function isRound(object: Object3D): boolean {
  return object instanceof Mesh && ['SphereGeometry', 'CylinderGeometry'].includes(object.geometry.type);
}

/** Speed of a round object that rolls on something at this checked frame, else null. */
export function rollingSpeed(track: readonly Pose[], times: readonly number[], at: number): number | null {
  const steps = [at - 1, at].filter((from) => from >= 0 && from + 1 < track.length);
  let speed = 0;
  for (const from of steps) {
    const [a, b] = [track[from]!, track[from + 1]!];
    const seconds = times[from + 1]! - times[from]!;
    const step = b.position.clone().sub(a.position);
    if (Math.abs(step.y) / seconds > LEVEL_SPEED || a.rotation.angleTo(b.rotation) < TURNED) return null;
    speed += step.length() / seconds / steps.length;
  }
  return speed >= ROLLING_SPEED ? speed : null;
}

/** Average speed along the path from the first checked frame up to this one. */
export function averageSpeed(path: readonly Vector3[], times: readonly number[], at: number): number {
  let length = 0;
  for (let i = 1; i <= at; i++) length += path[i]!.distanceTo(path[i - 1]!);
  return at > 0 ? length / (times[at]! - times[0]!) : 0;
}

/**
 * Whether it is the camera's own motion, more than the object's, that brought the camera past it
 * between two frames. `forward` is where the camera looked on the first of them.
 */
export function isOvertaking(camera: readonly [Vector3, Vector3], object: readonly [Vector3, Vector3], forward: Vector3): boolean {
  const advance = camera[1].clone().sub(camera[0]).dot(forward);
  const approach = -object[1].clone().sub(object[0]).dot(forward);
  return advance >= CAMERA_TRAVEL && advance > approach;
}
