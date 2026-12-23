import { Box3, Quaternion, Vector3 } from 'three';
import type { Object3D } from 'three';
import type { BakedScene } from '../core/types.ts';
import { isAllowed, isSubject, isVisible, meters, nameOf } from './shared.ts';
import type { Finding } from './shared.ts';
import { CONTACT_REACH, contactOf } from './solids.ts';
import type { Solid } from './solids.ts';

const SUPPORT_GAP = CONTACT_REACH;
const MIN_STILL_SECONDS = 0.5;
const STILL_DISTANCE = 0.005;
const STILL_ANGLE = 0.01;
const GROUND_MIN_FOOTPRINT = 0.25;
const GROUND_MAX_FLATNESS = 0.25;
const CAST_DISTANCE = 1000;
/** Slack for skipping a cast whose boxes cannot meet. */
const CAST_SLACK = 1e-3;

/** A thing that stands or falls as a whole. */
type Nodes = Map<Object3D, Solid[]>;

interface Pose {
  center: Vector3;
  size: Vector3;
  rotation: Quaternion;
}

interface Support {
  gap: number;
  /** Name of the surface below, if there is one. */
  below: string | null;
}

export interface FloatingRule {
  sample: (solids: readonly Solid[], at: number) => void;
  finish: () => Finding[];
}

function isEntity(baked: BakedScene, object: Object3D): boolean {
  return baked.bodies.has(object) || baked.tags.has(object);
}

/** Nearest body or tagged object, else the outermost named group, else the mesh. */
function nodeOf(baked: BakedScene, solid: Solid): Object3D {
  let named: Object3D = solid.mesh;
  for (let node: Object3D | null = solid.mesh; node && node !== baked.scene; node = node.parent) {
    if (isEntity(baked, node)) return node;
    if (node.name) named = node;
  }
  return named;
}

function isFixed(baked: BakedScene, node: Object3D): boolean {
  return baked.bodies.get(node)?.type === 'fixed';
}

function isDynamic(baked: BakedScene, node: Object3D): boolean {
  return baked.bodies.get(node)?.type === 'dynamic';
}

/**
 * Ground: fixed bodies that are not subjects, plus large flat meshes (a quarter of the scene's
 * footprint) that physics does not move.
 */
function groundOf(baked: BakedScene, nodes: Nodes): Set<Object3D> {
  const scene = new Box3();
  for (const solids of nodes.values()) for (const solid of solids) scene.union(solid.bounds);
  const size = scene.getSize(new Vector3());
  const ground = new Set<Object3D>();
  for (const [node, solids] of nodes) {
    const isLargeFloor = !isDynamic(baked, node) && solids.some(({ bounds }) => {
      const s = bounds.getSize(new Vector3());
      return s.y <= GROUND_MAX_FLATNESS * Math.min(s.x, s.z) && s.x * s.z >= GROUND_MIN_FOOTPRINT * size.x * size.z;
    });
    if ((isFixed(baked, node) && !isSubject(baked, node)) || isLargeFloor) ground.add(node);
  }
  return ground;
}

const unions = new WeakMap<readonly Solid[], Box3>();

function boundsOf(solids: readonly Solid[]): Box3 {
  let bounds = unions.get(solids);
  if (!bounds) {
    bounds = new Box3();
    for (const solid of solids) bounds.union(solid.bounds);
    unions.set(solids, bounds);
  }
  return bounds;
}

function isNear(a: Box3, b: Box3): boolean {
  return (['x', 'y', 'z'] as const).every(
    (axis) => a.min[axis] - SUPPORT_GAP <= b.max[axis] && b.min[axis] - SUPPORT_GAP <= a.max[axis],
  );
}

function touches(a: readonly Solid[], b: readonly Solid[]): boolean {
  if (!isNear(boundsOf(a), boundsOf(b))) return false;
  return a.some((first) => b.some((second) => isNear(first.bounds, second.bounds) && contactOf(first, second) !== null));
}

/** Whether `a`, cast straight down, can reach `b` sooner than `gap`. */
function canLandOn(a: Box3, b: Box3, gap: number): boolean {
  return a.min.x - CAST_SLACK <= b.max.x && b.min.x - CAST_SLACK <= a.max.x
    && a.min.z - CAST_SLACK <= b.max.z && b.min.z - CAST_SLACK <= a.max.z
    && b.min.y - CAST_SLACK <= a.max.y && a.min.y - b.max.y - CAST_SLACK < gap;
}

/** Everything connected to the seeds through chains of near contacts that `passes` accepts. */
function spread(
  nodes: Nodes, seeds: Iterable<Object3D>, passes: (node: Object3D, from: Object3D) => boolean,
): Set<Object3D> {
  const reached = new Set(seeds);
  const queue = [...reached];
  for (let from = queue.pop(); from; from = queue.pop()) {
    for (const [node, solids] of nodes) {
      if (reached.has(node) || !passes(node, from) || !touches(nodes.get(from)!, solids)) continue;
      reached.add(node);
      queue.push(node);
    }
  }
  return reached;
}

/** Which nodes are held by the ground, and which hang only because a hanging fixed body holds them. */
function analyse(baked: BakedScene, nodes: Nodes, ground: Set<Object3D>): { held: Set<Object3D>; hung: Set<Object3D> } {
  // Things leaning on a fixed body do not hold it up.
  const held = spread(nodes, ground, (node, from) => !(isFixed(baked, node) && isDynamic(baked, from)));
  const roots = [...nodes.keys()].filter((node) => isFixed(baked, node) && !held.has(node));
  const hung = spread(nodes, roots, (node) => !held.has(node) && !isFixed(baked, node));
  for (const root of roots) hung.delete(root);
  return { held, hung };
}

function measureSupport(baked: BakedScene, node: Object3D, nodes: Nodes, ground: Set<Object3D>): Support {
  const down = { x: 0, y: -1, z: 0 };
  const still = { x: 0, y: 0, z: 0 };
  let gap = Infinity;
  let below: string | null = null;
  let bottom = Infinity;
  for (const a of nodes.get(node)!) {
    bottom = Math.min(bottom, a.bounds.min.y);
    for (const [other, solids] of nodes) {
      if (other === node || (isFixed(baked, node) && isDynamic(baked, other))) continue;
      for (const b of solids) {
        if (!canLandOn(a.bounds, b.bounds, gap)) continue;
        const hit = a.shape.castShape(a.position, a.rotation, down, b.shape, b.position, b.rotation, still, 0, CAST_DISTANCE, false);
        if (hit && hit.time_of_impact < gap) {
          gap = hit.time_of_impact;
          below = nameOf(other);
        }
      }
    }
  }
  if (below) return { gap, below };
  const floor = Math.min(...[...ground].flatMap((other) => nodes.get(other)!.map((s) => s.bounds.max.y)));
  return { gap: Math.max(0, bottom - floor), below: null };
}

function poseOf(node: Object3D, solids: readonly Solid[]): Pose {
  const bounds = new Box3();
  for (const solid of solids) bounds.union(solid.bounds);
  return {
    center: bounds.getCenter(new Vector3()),
    size: bounds.getSize(new Vector3()),
    rotation: node.getWorldQuaternion(new Quaternion()),
  };
}

function isSame(a: Pose, b: Pose): boolean {
  return a.center.distanceTo(b.center) <= STILL_DISTANCE && a.size.distanceTo(b.size) <= STILL_DISTANCE
    && a.rotation.angleTo(b.rotation) <= STILL_ANGLE;
}

function describe(name: string, { gap, below }: Support): { text: string; fix: string } {
  // A gap below the support threshold means the neighbour underneath is itself unsupported.
  if (below && gap > SUPPORT_GAP) {
    return { text: `${name} floats ${meters(gap)} above ${below}`, fix: `lower ${name} by ${meters(gap)} along Y` };
  }
  if (below) {
    return {
      text: `${name} floats together with ${below}: neither is connected to a support`,
      fix: `lower ${name} and ${below} along Y onto a support`,
    };
  }
  const drop = gap > 0 ? `lower ${name} by ${meters(gap)} along Y, or ` : '';
  return { text: `${name} floats with no surface below it`, fix: `${drop}put a support under ${name}` };
}

export function createFloatingRule(baked: BakedScene, times: readonly number[]): FloatingRule {
  const findings: Finding[] = [];
  /**
   * Current stretch of checked frames where an object is both still and unsupported. Support is
   * measured only once the stretch is long enough to report, as most objects are just passing by.
   */
  const runs = new Map<Object3D, { pose: Pose; frames: { at: number; measure: () => Finding }[] }>();
  const isExcused = (node: Object3D, at: number): boolean => isAllowed(baked, node, 'floating', times[at]!);

  const close = (node: Object3D): void => {
    const frames = runs.get(node)?.frames ?? [];
    runs.delete(node);
    if (frames.length === 0) return;
    const seconds = times[frames.at(-1)!.at]! - times[frames[0]!.at]!;
    if (seconds < MIN_STILL_SECONDS - 1e-6) return;
    findings.push(...frames.filter((frame) => !isExcused(node, frame.at)).map((frame) => frame.measure()));
  };

  const sample = (solids: readonly Solid[], at: number): void => {
    const nodes: Nodes = new Map();
    for (const solid of solids) {
      const node = nodeOf(baked, solid);
      const list = nodes.get(node);
      if (list) list.push(solid);
      else nodes.set(node, [solid]);
    }
    const ground = groundOf(baked, nodes);
    if (ground.size === 0) return;
    const { held, hung } = analyse(baked, nodes, ground);

    for (const [node, parts] of nodes) {
      const body = baked.bodies.get(node);
      const isChecked = isEntity(baked, node) && isVisible(node);
      if (!isChecked) continue;
      if (held.has(node) || hung.has(node)) {
        close(node);
        continue;
      }
      const name = nameOf(node);
      const base = { rule: 'floating', objects: [name], at } as const;
      const isAtRest = !body?.velocity?.some((v) => v !== 0);
      if (at === 0 && body?.type === 'dynamic' && isAtRest && !isExcused(node, at)) {
        const support = measureSupport(baked, node, nodes, ground);
        const { text } = describe(name, support);
        findings.push({
          ...base, severity: 'warning', value: support.gap,
          text: `${text} at the start and has no velocity`,
          fix: `put ${name} on a support or give it a velocity in body(); if the fall is intended, tag it allow: ['floating']`,
        });
      }
      const pose = poseOf(node, parts);
      let run = runs.get(node);
      if (run && !isSame(run.pose, pose)) close(node);
      run = runs.get(node);
      if (!run) runs.set(node, (run = { pose, frames: [] }));
      const measure = (): Finding => {
        const support = measureSupport(baked, node, nodes, ground);
        const { text, fix } = describe(name, support);
        const pinned = body?.type === 'fixed' ? `; its body is type 'fixed', it needs 'dynamic' to fall` : '';
        return { ...base, severity: 'error', value: support.gap, text, fix: fix + pinned };
      };
      run.frames.push({ at, measure });
    }
  };

  const finish = (): Finding[] => {
    for (const node of [...runs.keys()]) close(node);
    return findings;
  };
  return { sample, finish };
}
