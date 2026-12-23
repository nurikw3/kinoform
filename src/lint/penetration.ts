import { Box3, Vector3 } from 'three';
import type { Object3D } from 'three';
import type { BakedScene } from '../core/types.ts';
import { isCarried, pairPoseOf } from './carried.ts';
import type { PairPose } from './carried.ts';
import { isAllowed, isSubject, isVisible, materialsOf, meters, nameOf } from './shared.ts';
import type { Finding } from './shared.ts';
import { contactOf } from './solids.ts';
import type { Solid } from './solids.ts';

const MAX_DEPTH = 0.02;
/**
 * Without bodies the poses are scripted by hand, where a hoof or a foot a few percent into the
 * floor cannot be seen. Capped so that a large object does not hide an overlap a person would see.
 */
const SCRIPTED_SHARE = 0.03;
const SCRIPTED_MAX = 0.1;

interface Part {
  solid: Solid;
  /** The body the mesh belongs to, else the mesh itself. */
  owner: Object3D;
  isFixed: boolean;
}

/** Only bodies and subjects are checked: everything else is decoration. */
function partOf(baked: BakedScene, solid: Solid): Part | null {
  let subject: Object3D | null = null;
  for (let node: Object3D | null = solid.mesh; node; node = node.parent) {
    const body = baked.bodies.get(node);
    if (body) return { solid, owner: node, isFixed: body.type === 'fixed' };
    if (!subject && baked.tags.get(node)?.subject) subject = node;
  }
  return subject && { solid, owner: subject, isFixed: false };
}

/** Glows, dust and glass are meant to be passed through. */
function isSeeThrough(solid: Solid): boolean {
  return materialsOf(solid.mesh).every((material) => material.transparent || !material.depthWrite);
}

function ancestors(baked: BakedScene, object: Object3D): Object3D[] {
  const chain: Object3D[] = [];
  for (let node = object.parent; node && node !== baked.scene; node = node.parent) chain.push(node);
  return chain;
}

/** Parts of one model, and static architecture, are built to overlap. */
function isIntended(baked: BakedScene, a: Part, b: Part): boolean {
  const isArchitecture = a.isFixed && b.isFixed && !isSubject(baked, a.owner) && !isSubject(baked, b.owner);
  if (a.owner === b.owner || isArchitecture) return true;
  const above = ancestors(baked, a.owner);
  const other = ancestors(baked, b.owner);
  if (above.includes(b.owner) || other.includes(a.owner)) return true;
  return above.some((node) => node.name && !baked.bodies.has(node) && other.includes(node));
}

function mayOverlap(a: Solid, b: Solid): boolean {
  if (a.plane || b.plane) return a.bounds.intersectsBox(b.bounds);
  return (['x', 'y', 'z'] as const).every(
    (axis) => Math.min(a.bounds.max[axis], b.bounds.max[axis]) - Math.max(a.bounds.min[axis], b.bounds.min[axis]) > MAX_DEPTH,
  );
}

function moveAlong(name: string, normal: Vector3, depth: number): string {
  const axis = (['y', 'x', 'z'] as const).reduce((best, next) =>
    (Math.abs(normal[next]) > Math.abs(normal[best]) + 1e-3 ? next : best));
  const sign = normal[axis] > 0 ? '−' : '+';
  return `move ${name} ${meters(depth / Math.abs(normal[axis]))} along ${sign}${axis.toUpperCase()}`;
}

/** A dynamic body can only be moved where it starts; later on physics places it. */
function fixFor(baked: BakedScene, a: Part, b: Part, normal: Vector3, depth: number, at: number): string {
  const name = nameOf(a.owner);
  const other = nameOf(b.owner);
  if (baked.bodies.get(a.owner)?.type !== 'dynamic') return moveAlong(name, normal, depth);
  if (at === 0) return `${moveAlong(name, normal, depth)} where it starts`;
  if (!baked.bodies.has(b.owner)) {
    return `give ${other} a body() so that physics keeps ${name} out of it, or move ${other}`;
  }
  return `physics places ${name}: change where it starts or lower its velocity so it does not hit ${other} this hard`;
}

/** How deep this pair may sit in each other before it shows. */
function allowedDepth(baked: BakedScene, a: Part, b: Part): number {
  if (baked.bodies.has(a.owner) || baked.bodies.has(b.owner)) return MAX_DEPTH;
  const largest = ({ owner }: Part): number =>
    Math.max(...new Box3().setFromObject(owner).getSize(new Vector3()).toArray());
  return Math.min(SCRIPTED_MAX, Math.max(MAX_DEPTH, SCRIPTED_SHARE * Math.min(largest(a), largest(b))));
}

/** Movable things first, then the smaller one: that is what the author should move. */
function mover(a: Part, b: Part): number {
  const volume = (part: Part): number => part.solid.bounds.getSize(new Vector3()).toArray().reduce((x, y) => x * y, 1);
  return Number(a.isFixed) - Number(b.isFixed) || volume(a) - volume(b);
}

/** Pairs whose bounds meet on X, found by sweeping; each pair keeps the order of the list. */
function neighbours(parts: readonly Part[]): [Part, Part][] {
  const order = parts.map((_, i) => i).sort((i, j) => parts[i]!.solid.bounds.min.x - parts[j]!.solid.bounds.min.x);
  const pairs: [number, number][] = [];
  order.forEach((i, at) => {
    const reach = parts[i]!.solid.bounds.max.x;
    for (let next = at + 1; next < order.length && parts[order[next]!]!.solid.bounds.min.x <= reach; next++) {
      const j = order[next]!;
      if (mayOverlap(parts[i]!.solid, parts[j]!.solid)) pairs.push(i < j ? [i, j] : [j, i]);
    }
  });
  return pairs.sort(([a, b], [c, d]) => a - c || b - d).map(([i, j]) => [parts[i]!, parts[j]!]);
}

interface Overlap {
  finding: Finding;
  /** Absent when physics places one of the two: such a pair is never "carried". */
  pose: PairPose | null;
  /** Both are bodies, so physics itself keeps them apart. */
  isSimulated: boolean;
  isExcused: boolean;
}

function overlapsOn(baked: BakedScene, solids: readonly Solid[], at: number, time: number): Overlap[] {
  const parts = solids
    .filter((solid) => solid.convex && isVisible(solid.mesh) && !isSeeThrough(solid))
    .flatMap((solid) => partOf(baked, solid) ?? []);
  return neighbours(parts).flatMap(([first, second]): Overlap[] => {
    if (isIntended(baked, first, second)) return [];
    const [a, b] = mover(first, second) <= 0 ? [first, second] : [second, first];
    const contact = contactOf(a.solid, b.solid);
    if (!contact || -contact.distance <= MAX_DEPTH || -contact.distance <= allowedDepth(baked, a, b)) return [];
    const depth = -contact.distance;
    const names = [nameOf(a.owner), nameOf(b.owner)] as const;
    const kinds = [a, b].map((part) => baked.bodies.get(part.owner)?.type);
    const isMoved = kinds.includes('dynamic');
    const [one, two] = a.owner.id < b.owner.id ? [a, b] : [b, a];
    const isExcused = [a, b].some((part) => isAllowed(baked, part.solid.mesh, 'penetration', time));
    return [{
      isExcused,
      pose: isMoved ? null : pairPoseOf(one.owner, two.owner),
      isSimulated: isMoved && !kinds.includes(undefined),
      finding: {
        rule: 'penetration', severity: 'error', objects: names, at, value: depth,
        text: `${names[0]} and ${names[1]} overlap by ${meters(depth)}`,
        fix: fixFor(baked, a, b, contact.normal, depth, at),
      },
    }];
  });
}

/** Checked frames without overlap that do not end a stretch of it. */
const RUN_GAP = 2;

/** Physics lets hard hits sink in for a moment; nothing the author writes can prevent that. */
const IMPACT_SECONDS = 0.25;

/** A stretch of checked frames where one pair overlaps. */
interface Run {
  findings: Finding[];
  poses: PairPose[];
  first: number;
  last: number;
  /** Both are bodies and physics moves at least one of them. */
  isSimulated: boolean;
}

export interface PenetrationRule {
  sample: (solids: readonly Solid[], at: number) => void;
  finish: () => Finding[];
}

export function createPenetrationRule(baked: BakedScene, times: readonly number[]): PenetrationRule {
  const runs: Run[] = [];
  const open = new Map<string, Run>();
  const sample = (solids: readonly Solid[], at: number): void => {
    for (const { finding, pose, isSimulated, isExcused } of overlapsOn(baked, solids, at, times[at]!)) {
      const key = [...finding.objects].sort().join('|');
      let run = open.get(key);
      if (!run || at - run.last > RUN_GAP) {
        run = { findings: [], poses: [], first: at, last: at, isSimulated };
        runs.push(run);
        open.set(key, run);
      }
      // Several meshes of one pair can overlap on the same frame.
      if (pose && (run.poses.length === 0 || at > run.last)) run.poses.push(pose);
      run.last = at;
      if (!isExcused) run.findings.push(finding);
    }
  };
  const isImpact = (run: Run): boolean =>
    run.isSimulated && run.first > 0 && times[run.last]! - times[run.first]! < IMPACT_SECONDS;
  const finish = (): Finding[] => runs
    .filter((run) => !isImpact(run) && !isCarried(run.poses))
    .flatMap((run) => run.findings);
  return { sample, finish };
}
