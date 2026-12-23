import { Box3, DoubleSide, Vector3 } from 'three';
import type { Object3D } from 'three';
import type { BakedScene } from '../core/types.ts';
import { isAllowed, isSubject, isSubjectAt, isVisible, materialsOf, meters, nameOf } from './shared.ts';
import type { Finding } from './shared.ts';
import { contactOf, createSolidReader } from './solids.ts';
import type { Solid } from './solids.ts';

/**
 * A moving subject that no physics places, against scenery that never moves. Everything here is
 * set to miss rather than to cry wolf: decorations overlap a little all the time.
 */
const TRAVEL = 0.5;
const MIN_DEPTH = 0.1;
/** Share of the subject's smallest dimension. */
const RELATIVE_DEPTH = 0.2;
/** Thinner scenery is trim: rails, road markings, blades of grass. */
const MIN_THICKNESS = 0.1;
const FLATNESS = 0.25;
/** A ground covers this share of the scenery's footprint. */
const GROUND_FOOTPRINT = 0.25;
/** Things are meant to sit in these. */
const LIQUID = /water|sea|lake|river|ocean|pool|pond|wave/i;

interface Traveller {
  subject: Object3D;
  /** Whether it goes somewhere sideways, not only up or down. */
  isDriving: boolean;
}

function hasBody(baked: BakedScene, object: Object3D): boolean {
  for (let node: Object3D | null = object; node; node = node.parent) {
    if (baked.bodies.has(node)) return true;
  }
  return [...baked.bodies.keys()].some((body) => {
    for (let node = body.parent; node; node = node.parent) if (node === object) return true;
    return false;
  });
}

function isOpaque({ mesh }: Solid): boolean {
  return !materialsOf(mesh).every((material) => material.transparent || !material.depthWrite);
}

function namedOf(object: Object3D): string {
  for (let node: Object3D | null = object; node; node = node.parent) if (node.name) return node.name;
  return nameOf(object);
}

function isUnder(node: Object3D, root: Object3D): boolean {
  for (let at: Object3D | null = node; at; at = at.parent) if (at === root) return true;
  return false;
}

/** Moving subjects, and the meshes outside subjects that changed place or size at some time. */
function survey(baked: BakedScene, frames: readonly number[], subjects: readonly Object3D[]): {
  travellers: Traveller[]; unsteady: Set<Object3D>;
} {
  const starts: Vector3[] = [];
  const travel = subjects.map(() => ({ far: 0, sideways: 0 }));
  const others: Object3D[] = [];
  baked.scene.traverse((node) => {
    if ((node as { isMesh?: boolean }).isMesh && !isSubject(baked, node)) others.push(node);
  });
  const first: number[][] = [];
  const unsteady = new Set<Object3D>();
  const position = new Vector3();
  frames.forEach((frame, at) => {
    baked.applyFrame(frame);
    subjects.forEach((subject, i) => {
      subject.getWorldPosition(position);
      const start = (starts[i] ??= position.clone());
      travel[i]!.far = Math.max(travel[i]!.far, position.distanceTo(start));
      travel[i]!.sideways = Math.max(travel[i]!.sideways, Math.hypot(position.x - start.x, position.z - start.z));
    });
    others.forEach((mesh, i) => {
      const { elements } = mesh.matrixWorld;
      if (at === 0) first[i] = [...elements];
      else if (elements.some((value, j) => Math.abs(value - first[i]![j]!) > 1e-4)) unsteady.add(mesh);
    });
  });
  const travellers = subjects.flatMap((subject, i) =>
    (travel[i]!.far >= TRAVEL ? [{ subject, isDriving: travel[i]!.sideways >= TRAVEL }] : []));
  return { travellers, unsteady };
}

function groundsAmong(scenery: readonly Solid[]): Set<Solid> {
  const all = new Box3();
  for (const solid of scenery) all.union(solid.bounds);
  const whole = all.getSize(new Vector3());
  return new Set(scenery.filter(({ bounds }) => {
    const size = bounds.getSize(new Vector3());
    return size.y <= FLATNESS * Math.min(size.x, size.z) && size.x * size.z >= GROUND_FOOTPRINT * whole.x * whole.z;
  }));
}

/** A box around the subject that wholly surrounds it is a room, not an obstacle. */
function isRoom(solid: Solid, bounds: Box3): boolean {
  return solid.bounds.containsBox(bounds) && materialsOf(solid.mesh).some((material) => material.side === DoubleSide);
}

function judge(
  { subject, isDriving }: Traveller, solids: readonly Solid[], scenery: readonly Solid[],
  grounds: ReadonlySet<Solid>, at: number,
): Finding[] {
  const parts = solids.filter((s) => isUnder(s.mesh, subject) && s.convex && isVisible(s.mesh) && isOpaque(s));
  if (parts.length === 0) return [];
  const bounds = new Box3();
  for (const part of parts) bounds.union(part.bounds);
  const size = bounds.getSize(new Vector3());
  const limit = Math.max(MIN_DEPTH, RELATIVE_DEPTH * Math.min(size.x, size.y, size.z));
  const center = bounds.getCenter(new Vector3());
  const name = nameOf(subject);
  const found = (other: Solid, value: number, text: string, fix: string): Finding => ({
    rule: 'penetration', severity: 'error', objects: [name, namedOf(other.mesh)], at, value, text,
    fix: `${fix}; if it is intended, tag ${name} allow: ['penetration']`,
  });

  return scenery.flatMap((other): Finding[] => {
    const thing = namedOf(other.mesh);
    if (grounds.has(other)) {
      const top = other.bounds.max.y;
      const depth = top - bounds.min.y;
      const isOver = center.x >= other.bounds.min.x && center.x <= other.bounds.max.x
        && center.z >= other.bounds.min.z && center.z <= other.bounds.max.z;
      if (!isDriving || !isOver || depth <= limit || bounds.max.y <= top) return [];
      return [found(other, depth, `${name} is sunk ${meters(depth)} into ${thing}`, `raise ${name} by ${meters(depth)}`)];
    }
    const thickness = Math.min(...other.bounds.getSize(new Vector3()).toArray());
    if (thickness < MIN_THICKNESS || !other.bounds.intersectsBox(bounds) || isRoom(other, bounds)) return [];
    let depth = 0;
    for (const part of parts) {
      if (!part.bounds.intersectsBox(other.bounds)) continue;
      depth = Math.max(depth, -(contactOf(part, other)?.distance ?? 0));
    }
    if (depth <= limit) return [];
    return [found(other, depth, `${name} goes ${meters(depth)} into ${thing}`, `move ${thing} out of the way of ${name}, or steer ${name} around it`)];
  });
}

/** Poses the scene at the frames it needs; the caller restores the pose. */
export function checkScenery(baked: BakedScene, frames: readonly number[], times: readonly number[]): Finding[] {
  const subjects = [...baked.tags]
    .filter(([object, tag]) => tag.subject && !hasBody(baked, object))
    .map(([object]) => object);
  if (subjects.length === 0) return [];
  const { travellers, unsteady } = survey(baked, frames, subjects);
  if (travellers.length === 0) return [];

  // Smoke and the like change on every frame and would cost a new shape each time.
  const read = createSolidReader(baked, (mesh) => (isSubject(baked, mesh)
    ? travellers.some(({ subject }) => isUnder(mesh, subject))
    : !unsteady.has(mesh) && !hasBody(baked, mesh)));
  const findings = frames.flatMap((frame, at) => {
    baked.applyFrame(frame);
    const solids = read();
    const scenery = solids.filter((solid) => !isSubject(baked, solid.mesh) && solid.convex && isVisible(solid.mesh) && isOpaque(solid)
      && !LIQUID.test(namedOf(solid.mesh)));
    const grounds = groundsAmong(scenery);
    return travellers
      .filter(({ subject }) => isSubjectAt(baked.tags.get(subject)!, times[at]!)
        && !isAllowed(baked, subject, 'penetration', times[at]!))
      .flatMap((traveller) => judge(traveller, solids, scenery, grounds, at));
  });
  // One checked frame of overlap is a graze.
  const key = (finding: Finding): string => finding.objects.join('|');
  const seenAt = new Set(findings.map((finding) => `${key(finding)}@${finding.at}`));
  return findings.filter((f) => seenAt.has(`${key(f)}@${f.at - 1}`) || seenAt.has(`${key(f)}@${f.at + 1}`));
}
