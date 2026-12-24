import { Vector3 } from 'three';
import type { Rig, Target } from './author.ts';
import type { HalfSpace } from './solve.ts';

/** How hard the camera may try for the subjects it misses. */
export interface Effort {
  /** Share of the frame a missed subject is aimed into. */
  margin: number;
  /** How much further back than the author the camera may go, as a share of the distance. */
  maxBack: number;
}

/** A missed subject is framed by the middle of its box: half of it must show, not every corner. */
const CORE = 0.7;

const UP = new Vector3(0, 1, 0);

/** Distance to the middle of what the author shows; of what is missed only when nothing is shown. */
export function depthOf(rig: Rig, targets: readonly Target[]): number {
  if (targets.length === 0) return 5;
  const shown = targets.filter((t) => !t.isMissed);
  const anchors = shown.length ? shown : targets;
  const middle = anchors.reduce((sum, t) => sum.add(t.center), new Vector3()).divideScalar(anchors.length);
  return Math.max(1, middle.distanceTo(rig.position));
}

/** The rig swung around the point it looks at: yaw about the vertical, pitch upward, in radians. */
export function orbit(rig: Rig, depth: number, yaw: number, pitch: number): Rig {
  if (yaw === 0 && pitch === 0) return rig;
  const pivot = rig.position.clone().addScaledVector(rig.forward, depth);
  const turn = (v: Vector3) => v.clone().applyAxisAngle(rig.right, -pitch).applyAxisAngle(UP, yaw);
  const forward = turn(rig.forward);
  return {
    ...rig, forward, right: turn(rig.right), up: turn(rig.up),
    position: pivot.addScaledVector(forward, -depth),
  };
}

function pointsOf({ box, center, isMissed }: Target): Vector3[] {
  if (!isMissed) return [center.clone()];
  return Array.from({ length: 8 }, (_, i) => new Vector3(
    i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z,
  ).sub(center).multiplyScalar(CORE).add(center));
}

/**
 * Limits on the move [right, up, back] of the camera that keep the targets in the frame. A subject
 * the author already shows never asks for a move, it only limits where the camera may go.
 */
function bounds(rig: Rig, targets: readonly Target[], margin: number): HalfSpace[] {
  const need = [-Infinity, -Infinity, -Infinity, -Infinity];
  let room = -Infinity;
  for (const target of targets) {
    // Only a missed subject asks for room around it: a shown one may stay at the very edge.
    const share = target.isMissed ? margin : 1;
    const [tx, ty] = [rig.tx * share, rig.ty * share];
    // Catching up with a subject must not put it in the lens: keep the author's distance.
    if (target.isMissed && target.nearDepth > 0) {
      room = Math.max(room, target.nearDepth - target.center.clone().sub(rig.position).dot(rig.forward));
    }
    for (const point of pointsOf(target)) {
      const local = point.clone().sub(rig.position);
      const [x, y, z] = [local.dot(rig.right), local.dot(rig.up), local.dot(rig.forward)];
      [x - tx * z, -x - tx * z, y - ty * z, -y - ty * z].forEach((value, side) => {
        need[side] = Math.max(need[side]!, target.isMissed ? value : Math.min(0, value));
      });
    }
  }
  const [tx, ty] = [rig.tx * margin, rig.ty * margin];
  return [[1, 0, tx], [-1, 0, tx], [0, 1, ty], [0, -1, ty]]
    .flatMap((n, side) => (need[side] === -Infinity ? [] : [{ n, c: need[side]! }]))
    .concat(room > 0 ? [{ n: [0, 0, 1], c: room }] : []);
}

/** How far the camera has to come back for both opposite sides to fit. */
function backNeeded(spaces: readonly HalfSpace[]): number {
  return Math.max(0, ...[0, 1].map((axis) => {
    const pair = spaces.filter((s) => s.n[axis] !== 0 && s.n[2]! > 0);
    return pair.length === 2 ? (pair[0]!.c + pair[1]!.c) / (2 * pair[0]!.n[2]!) : 0;
  }));
}

/** Limits for one sample. What cannot share a frame with the rest is left out, the farthest first. */
export function limitsOf(
  rig: Rig, targets: readonly Target[], depth: number, { margin, maxBack }: Effort, floor: number,
): HalfSpace[] {
  let kept = [...targets];
  let spaces = bounds(rig, kept, margin);
  while (backNeeded(spaces) > maxBack * depth) {
    const shown = kept.filter((t) => !t.isMissed);
    const anchors = shown.length ? shown : kept;
    const middle = anchors.reduce((sum, t) => sum.add(t.center), new Vector3()).divideScalar(anchors.length);
    const worst = kept.filter((t) => t.isMissed)
      .sort((a, b) => b.center.distanceTo(middle) - a.center.distanceTo(middle))[0];
    if (!worst) break;
    kept = kept.filter((t) => t !== worst);
    spaces = bounds(rig, kept, margin);
  }
  const lowest = Math.min(floor, rig.position.y);
  const height = [rig.right.y, rig.up.y, -rig.forward.y];
  if (Math.hypot(...height) > 1e-6) spaces.push({ n: height, c: lowest - rig.position.y });
  return spaces;
}

export function moved(rig: Rig, [right = 0, up = 0, back = 0]: readonly number[]): Vector3 {
  return rig.position.clone()
    .addScaledVector(rig.right, right).addScaledVector(rig.up, up).addScaledVector(rig.forward, -back);
}
