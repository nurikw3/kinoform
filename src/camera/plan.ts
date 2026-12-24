import { Vector3 } from 'three';
import type { BakedScene } from '../core/types.ts';
import { chooseAngles } from './angle.ts';
import type { Rig, Shot } from './author.ts';
import { depthOf, limitsOf, moved, orbit } from './frame.ts';
import type { Effort } from './frame.ts';
import type { Pose } from './path.ts';
import { smooth } from './solve.ts';

/** The repaired camera on every frame. */
export function planPath(baked: BakedScene, shot: Shot, effort: Effort): Pose[] {
  const { samples, rigs, cuts, floor } = shot;
  const stretchOf = (frame: number) => cuts.filter((cut) => cut <= frame).length;
  const stretch = samples.map((s) => stretchOf(s.frame));
  const step = 3 / baked.definition.fps;
  const depths = smooth({ wanted: samples.map((s) => [depthOf(s.rig, s.targets)]), stretch, step });
  const angles = smooth({
    wanted: chooseAngles(baked, shot, stretch, effort).map((a) => [a.yaw, a.pitch]), stretch, step,
  });
  const turned = (rig: Rig, i: number) => orbit(rig, depths[i]![0]!, angles[i]![0]!, angles[i]![1]!);
  const moves = smooth({
    wanted: samples.map(() => [0, 0, 0]),
    limits: samples.map((s, i) => limitsOf(turned(s.rig, i), s.targets, depths[i]![0]!, effort, floor)),
    stretch, step,
  });
  const values = samples.map((_, i) => [depths[i]![0]!, ...angles[i]!, ...moves[i]!]);

  let next = 0;
  return rigs.map((author, frame) => {
    while (samples[next]!.frame < frame) next++;
    const to = samples[next]!.frame === frame || stretch[next - 1] !== stretchOf(frame) ? next : next - 1;
    const u = to === next ? 0 : (frame - samples[to]!.frame) / (samples[next]!.frame - samples[to]!.frame);
    const [depth, yaw, pitch, ...move] = values[to]!.map((v, k) => v + (values[next]![k]! - v) * u) as [
      number, number, number, ...number[]];
    const rig = orbit(author, depth, yaw, pitch);
    const position = moved(rig, move);
    position.y = Math.max(position.y, Math.min(floor, author.position.y));
    const target = new Vector3().copy(position).addScaledVector(rig.forward, depth);
    return { position: position.toArray(), target: target.toArray(), fov: author.fov };
  });
}
