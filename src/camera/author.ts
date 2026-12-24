import { Box3, Matrix4, Vector3 } from 'three';
import type { Object3D } from 'three';
import type { BakedScene, LintReport, RuleId } from '../core/types.ts';
import { measure, MIN_VISIBLE } from '../lint/offscreen.ts';
import { dynamicBodyOf, isSubjectAt, isVisible, meshesOf, nameOf, viewCameraOf } from '../lint/shared.ts';

/** Every Nth frame is planned, as the linter checks every third. */
const STEP = 3;
/** Seconds added on both sides of an issue: its ends lie between checked frames. */
const PADDING = 0.2;

/** The camera as the author placed it on one frame. */
export interface Rig {
  position: Vector3;
  right: Vector3;
  up: Vector3;
  forward: Vector3;
  fov: number;
  /** Half the frame at distance 1. */
  tx: number;
  ty: number;
  near: number;
}

export interface Target {
  object: Object3D;
  box: Box3;
  center: Vector3;
  /** The linter says the camera misses it here. */
  isMissed: boolean;
  isHidden: boolean;
  /** About the closest the author comes to it while showing it; 0 when never. */
  nearDepth: number;
}

export interface Sample {
  frame: number;
  time: number;
  rig: Rig;
  /** Subjects the camera should keep or bring into the frame. */
  targets: Target[];
}

export interface Shot {
  samples: Sample[];
  rigs: Rig[];
  /** First frame of every stretch between cuts. */
  cuts: number[];
  /** The camera may not go below this height. */
  floor: number;
}

function rigOf(baked: BakedScene): Rig {
  const camera = viewCameraOf(baked);
  const matrix: Matrix4 = camera.matrixWorld;
  const ty = Math.tan((camera.fov * Math.PI) / 360) / camera.zoom;
  return {
    position: new Vector3().setFromMatrixPosition(matrix),
    right: new Vector3().setFromMatrixColumn(matrix, 0).normalize(),
    up: new Vector3().setFromMatrixColumn(matrix, 1).normalize(),
    forward: new Vector3().setFromMatrixColumn(matrix, 2).normalize().negate(),
    fov: camera.fov, tx: ty * camera.aspect, ty, near: camera.near,
  };
}

/** Frames on which the author's camera jumps: a move far larger than those around it. */
function cutsOf(rigs: readonly Rig[]): number[] {
  const turn = (i: number) => rigs[i]!.forward.angleTo(rigs[i - 1]!.forward);
  const move = (i: number) => rigs[i]!.position.distanceTo(rigs[i - 1]!.position);
  const isJump = (step: (i: number) => number, i: number, least: number): boolean => {
    const around = [i - 2, i - 1, i + 1, i + 2].filter((j) => j > 0 && j < rigs.length).map(step);
    return step(i) > least && step(i) > 5 * Math.max(0, ...around);
  };
  const cuts = [0];
  for (let i = 1; i < rigs.length; i++) {
    if (isJump(turn, i, 0.14) || isJump(move, i, 0.5)) cuts.push(i);
  }
  return cuts;
}

interface Ground {
  top: number;
  lowest: number;
}

function groundOf(baked: BakedScene): Ground {
  let top = 0;
  let area = 0;
  let lowest = Infinity;
  for (const [object, body] of baked.bodies) {
    if (body.type !== 'fixed') continue;
    const bounds = new Box3().setFromObject(object);
    lowest = Math.min(lowest, bounds.max.y);
    const size = (bounds.max.x - bounds.min.x) * (bounds.max.z - bounds.min.z);
    if (size > area) [area, top] = [size, bounds.max.y];
  }
  return { top, lowest };
}

function isNamed(report: LintReport, rule: RuleId, name: string, time: number): boolean {
  return report.issues.some((issue) => issue.rule === rule && issue.severity === 'error'
    && issue.objects[0] !== undefined && (rule === 'occluded' ? issue.objects[0] === name : issue.objects.includes(name))
    && time >= issue.start - PADDING && time <= issue.end + PADDING);
}

function targetsOf(baked: BakedScene, report: LintReport, time: number, ground: Ground): Target[] {
  const camera = viewCameraOf(baked);
  return [...baked.tags].flatMap(([object, tag]) => {
    if (!isSubjectAt(tag, time) || !isVisible(object)) return [];
    const box = new Box3();
    for (const mesh of meshesOf(object).filter(isVisible)) box.expandByObject(mesh);
    if (box.isEmpty()) return [];
    // Fallen past everything it could land on: no camera should chase it.
    if (dynamicBodyOf(baked, object) && box.max.y < ground.lowest) return [];
    const name = nameOf(object);
    const isMissed = isNamed(report, 'offscreen', name, time);
    const isShown = (measure(object, camera)?.visible ?? 0) >= MIN_VISIBLE;
    // Out of frame without a complaint is the author's choice, such as a reveal.
    if (!isShown && !isMissed) return [];
    return [{
      object, box, center: box.getCenter(new Vector3()), isMissed, isHidden: isNamed(report, 'occluded', name, time),
      nearDepth: 0,
    }];
  });
}

function addNearDepths(samples: readonly Sample[]): void {
  const depths = new Map<Object3D, number[]>();
  const depthOf = (rig: Rig, target: Target) => target.center.clone().sub(rig.position).dot(rig.forward);
  for (const { rig, targets } of samples) {
    for (const target of targets.filter((t) => !t.isMissed)) {
      depths.set(target.object, [...(depths.get(target.object) ?? []), depthOf(rig, target)]);
    }
  }
  for (const target of samples.flatMap((s) => s.targets)) {
    const seen = depths.get(target.object)?.sort((a, b) => a - b);
    target.nearDepth = seen?.[Math.floor(seen.length * 0.15)] ?? 0;
  }
}

/** What the author's camera and the subjects do over time. Leaves the scene on frame 0. */
export function readShot(baked: BakedScene, report: LintReport): Shot {
  const { fps } = baked.definition;
  const rigs: Rig[] = [];
  for (let frame = 0; frame < baked.frameCount; frame++) {
    baked.applyFrame(frame);
    rigs.push(rigOf(baked));
  }
  const cuts = cutsOf(rigs);
  const frames = new Set([baked.frameCount - 1]);
  for (let frame = 0; frame < baked.frameCount; frame += STEP) frames.add(frame);
  for (const cut of cuts.slice(1)) frames.add(cut - 1).add(cut);
  baked.applyFrame(0);
  const ground = groundOf(baked);
  const samples = [...frames].sort((a, b) => a - b).map((frame) => {
    baked.applyFrame(frame);
    const time = frame / fps;
    return { frame, time, rig: rigs[frame]!, targets: targetsOf(baked, report, time, ground) };
  });
  baked.applyFrame(0);
  addNearDepths(samples);
  return { samples, rigs, cuts, floor: ground.top + 0.15 };
}
