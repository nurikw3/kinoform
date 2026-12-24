import { Vector3 } from 'three';
import type { CameraKey } from '../core/types.ts';
import { poseAt } from './path.ts';
import type { Pose } from './path.ts';

const MAX_KEYS = 24;
/** Radians of view, or the same share of the distance. */
const CLOSE_ENOUGH = 0.012;
const APART = 4;

const round = (v: number) => Math.round(v * 1000) / 1000 + 0;

function errorOf(wanted: Pose, got: Pose): number {
  const position = new Vector3(...wanted.position);
  const view = new Vector3(...wanted.target).sub(position);
  const other = new Vector3(...got.target).sub(new Vector3(...got.position));
  return new Vector3(...got.position).distanceTo(position) / view.length()
    + view.angleTo(other) + Math.abs(got.fov - wanted.fov) / wanted.fov;
}

/** The fewest keys that follow the path of every frame closely. Cuts always get a key on both sides. */
export function fitKeys(path: readonly Pose[], cuts: readonly number[], fps: number): CameraKey[] {
  const keyAt = (frame: number): CameraKey => {
    const { position, target, fov } = path[frame]!;
    return {
      time: Math.round((frame / fps) * 10000) / 10000,
      position: [round(position[0]), round(position[1]), round(position[2])],
      target: [round(target[0]), round(target[1]), round(target[2])],
      fov: round(fov),
    };
  };
  const chosen = new Set([0, path.length - 1]);
  for (const cut of cuts.slice(1)) chosen.add(cut - 1).add(cut);
  for (;;) {
    const keys = [...chosen].sort((a, b) => a - b).map(keyAt);
    if (chosen.size >= MAX_KEYS) return keys;
    let worst = -1;
    let error = CLOSE_ENOUGH;
    path.forEach((wanted, frame) => {
      if ([...chosen].some((other) => Math.abs(other - frame) < APART)) return;
      const off = errorOf(wanted, poseAt(keys, frame / fps, fps));
      if (off > error) [worst, error] = [frame, off];
    });
    if (worst < 0) return keys;
    chosen.add(worst);
  }
}
