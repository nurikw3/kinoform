import { Box3, Frustum, Matrix4, Raycaster, Vector3 } from 'three';
import type { Material, Mesh, MeshPhysicalMaterial, Object3D, PerspectiveCamera, Vector3Tuple } from 'three';
import type { BakedScene, Severity } from '../core/types.ts';
import { crowdsOf, stemOf } from './crowd.ts';
import { measure, MIN_VISIBLE } from './offscreen.ts';
import {
  dynamicBodyOf, isAllowed, isSubjectAt, isVisible, materialsOf, meshesOf, nameOf, pointText, subjectsAt,
  viewCameraOf,
} from './shared.ts';
import type { Finding } from './shared.ts';
import { surfaceOf } from './surface.ts';

const MIN_HIDDEN = 0.9;
const MIN_SECONDS = 1;
/** A surface this close in front of a point lies on the object rather than hides it. */
const SKIN = 0.03;
/** Fewer points facing the camera than this say nothing. */
const MIN_POINTS = 8;
/** Larger meshes are not tested: casting rays at them is too slow. */
const MAX_TRIANGLES = 20_000;

interface Occluder {
  mesh: Mesh;
  bounds: Box3;
  /** The crowd the mesh belongs to, whose members do not count as hiding each other. */
  crowd: string | null;
}

/** Glass, glows, cut-outs and custom shaders may be looked through. */
function isOpaque(material: Material): boolean {
  const { transmission, alphaMap } = material as MeshPhysicalMaterial;
  return material.visible && !material.transparent && material.depthWrite && material.colorWrite
    && !transmission && !alphaMap && !material.alphaTest && !material.type.endsWith('ShaderMaterial');
}

/** The crowd a subject or a mesh of one is part of. */
function crowdOf(baked: BakedScene, object: Object3D, crowds: ReadonlySet<string>): string | null {
  for (let node: Object3D | null = object; node; node = node.parent) {
    if (baked.tags.get(node)?.subject) return crowds.has(stemOf(nameOf(node))) ? stemOf(nameOf(node)) : null;
  }
  return null;
}

function occludersOf(baked: BakedScene, camera: PerspectiveCamera, crowds: ReadonlySet<string>): Occluder[] {
  return meshesOf(baked.scene).flatMap((mesh) => {
    const position = mesh.geometry.getAttribute('position');
    const corners = mesh.geometry.getIndex()?.count ?? position?.count ?? 0;
    if (!position || corners / 3 > MAX_TRIANGLES || !isVisible(mesh) || !mesh.layers.test(camera.layers)
      || !materialsOf(mesh).every(isOpaque)) return [];
    return [{ mesh, bounds: new Box3().setFromObject(mesh), crowd: crowdOf(baked, mesh, crowds) }];
  });
}

/** The subject itself, or a piece of the same named model. */
function isPartOf(baked: BakedScene, mesh: Object3D, subject: Object3D): boolean {
  const chain = new Set<Object3D>();
  for (let node: Object3D | null = subject; node && node !== baked.scene; node = node.parent) chain.add(node);
  for (let node: Object3D | null = mesh; node && node !== baked.scene; node = node.parent) {
    if (node === subject || (chain.has(node) && node.name)) return true;
  }
  return false;
}

function namedOf(mesh: Object3D): string {
  for (let node: Object3D | null = mesh; node; node = node.parent) {
    if (node.name) return node.name;
  }
  return nameOf(mesh);
}

/** Share of the subject's camera-facing points that other things cover, and what covers most. */
function hiddenShare(
  baked: BakedScene, subject: Object3D, camera: PerspectiveCamera, occluders: readonly Occluder[],
  crowd: string | null,
): { share: number; by: string; over: Box3 } | null {
  const eye = camera.getWorldPosition(new Vector3());
  const reach = new Box3().setFromObject(subject).expandByPoint(eye);
  const near = occluders.filter((o) => (crowd === null || o.crowd !== crowd)
    && o.bounds.intersectsBox(reach) && !isPartOf(baked, o.mesh, subject));
  if (near.length === 0) return null;
  const frustum = new Frustum().setFromProjectionMatrix(
    new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
  );
  const points = (surfaceOf(subject) ?? []).filter(({ position, normal }) =>
    frustum.containsPoint(position) && (!normal || normal.dot(new Vector3().subVectors(eye, position)) > 0));
  if (points.length < MIN_POINTS) return null;

  const raycaster = new Raycaster();
  raycaster.layers.mask = camera.layers.mask;
  raycaster.camera = camera;
  const blocks = new Map<Occluder, number>();
  let last: Occluder | undefined;
  let seen = 0;
  for (const { position } of points) {
    const direction = new Vector3().subVectors(position, eye);
    const distance = direction.length();
    raycaster.set(eye, direction.divideScalar(distance));
    raycaster.near = camera.near;
    raycaster.far = distance - SKIN;
    const hits = (o: Occluder): boolean =>
      raycaster.ray.intersectsBox(o.bounds) && raycaster.intersectObject(o.mesh, false).length > 0;
    // Neighbouring points are usually covered by the same thing.
    const blocker: Occluder | undefined = last && hits(last) ? last : near.find(hits);
    if (blocker) {
      last = blocker;
      blocks.set(blocker, (blocks.get(blocker) ?? 0) + 1);
    } else if (++seen > points.length * (1 - MIN_HIDDEN)) {
      return null;
    }
  }
  const [main] = [...blocks].sort((a, b) => b[1] - a[1]);
  return main
    ? { share: (points.length - seen) / points.length, by: namedOf(main[0].mesh), over: main[0].bounds }
    : null;
}

/** What one checked frame showed of a hidden subject. */
interface Cover {
  at: number;
  share: number;
  by: string;
  isLow: boolean;
  position: Vector3Tuple | null;
}

export interface OcclusionRule {
  sample: (at: number) => void;
  finish: () => Finding[];
  /** Share of the subject's checked frames on which it was hidden. */
  hiddenTimeOf: (subject: Object3D) => number;
}

function coverOf(
  baked: BakedScene, subject: Object3D, camera: PerspectiveCamera, occluders: readonly Occluder[],
  crowd: string | null, at: number,
): Cover | null {
  if (!isVisible(subject)) return null;
  // Out of frame it is the offscreen rule's business.
  const framing = measure(subject, camera);
  if (!framing || framing.visible < MIN_VISIBLE) return null;
  const hidden = hiddenShare(baked, subject, camera, occluders, crowd);
  if (!hidden) return null;
  return {
    at, share: hidden.share, by: hidden.by,
    isLow: new Box3().setFromObject(subject).max.y <= hidden.over.max.y,
    position: dynamicBodyOf(baked, subject) ? subject.getWorldPosition(new Vector3()).toArray() : null,
  };
}

/** Stretches of consecutive checked frames. */
function runsOf(covers: readonly Cover[]): Cover[][] {
  const runs: Cover[][] = [];
  for (const cover of covers) {
    const run = runs.at(-1);
    if (run && cover.at - run.at(-1)!.at === 1) run.push(cover);
    else runs.push([cover]);
  }
  return runs;
}

function findingOf(name: string, cover: Cover, severity: Severity, run: readonly Cover[], times: readonly number[]): Finding {
  const { at, share, by, isLow, position } = cover;
  const where = position ? `; at ${times[at]!.toFixed(2)} s ${name} is at ${pointText(position)}` : '';
  const span = `from: ${times[run[0]!.at]!.toFixed(1)}, to: ${times[run.at(-1)!.at]!.toFixed(1)}`;
  const move = isLow ? `${name} lies below the top of ${by}. Move` : 'move';
  return {
    rule: 'occluded', severity, objects: [name, by], at, value: share,
    text: `${name} is hidden behind ${by}: up to ${Math.floor(share * 100)}% covered`,
    fix: `${move} the camera to where it sees ${name} past or into ${by}, or keep ${name} and ${by} apart${where}. `
      + `If hiding it is intended, tag ${name} allow: [{ rule: 'occluded', ${span} }]`,
  };
}

export function createOcclusionRule(baked: BakedScene, times: readonly number[]): OcclusionRule {
  const tagged = [...baked.tags].filter(([, tag]) => tag.subject);
  const crowds = crowdsOf(tagged.map(([object]) => nameOf(object)));
  const covered = new Map<Object3D, Cover[]>(tagged.map(([object]) => [object, []]));

  const sample = (at: number): void => {
    const subjects = subjectsAt(baked, times[at]!);
    const camera = viewCameraOf(baked);
    const occluders = subjects.length ? occludersOf(baked, camera, crowds) : [];
    const found = subjects.map((subject) => {
      const crowd = crowdOf(baked, subject, crowds);
      return { subject, crowd, cover: coverOf(baked, subject, camera, occluders, crowd, at) };
    });
    for (const { subject, cover } of found) if (cover) covered.get(subject)?.push(cover);
  };

  /** A crowd shows as long as most of it does: drop the frames on which only a few members are hidden. */
  const worthTelling = (subject: Object3D, covers: readonly Cover[]): readonly Cover[] => {
    const crowd = crowdOf(baked, subject, crowds);
    if (crowd === null) return covers;
    const members = tagged.filter(([object]) => crowdOf(baked, object, crowds) === crowd);
    return covers.filter(({ at }) => {
      const present = members.filter(([, tag]) => isSubjectAt(tag, times[at]!));
      const hidden = present.filter(([object]) => covered.get(object)!.some((cover) => cover.at === at));
      return hidden.length * 2 > present.length;
    });
  };

  const judge = (subject: Object3D): Finding[] => {
    const tag = baked.tags.get(subject)!;
    const isExcused = (at: number): boolean => isAllowed(baked, subject, 'occluded', times[at]!);
    const own = times.flatMap((time, at) => (isSubjectAt(tag, time) ? [at] : []));
    const covers = worthTelling(subject, covered.get(subject)!);
    const runs = runsOf(covers);
    const lasting = (run: readonly Cover[]): boolean =>
      times[run.at(-1)!.at]! - times[run[0]!.at]! >= MIN_SECONDS - 1e-6;
    const counted = own.filter((at) => !isExcused(at)).length;
    const unexcused = covers.filter((cover) => !isExcused(cover.at));
    const isMostly = unexcused.length * 2 >= counted && unexcused.length > 0
      && unexcused.length * (times[1]! - times[0]!) >= MIN_SECONDS - 1e-6;
    return runs.flatMap((run) => {
      if (!isMostly && !lasting(run)) return [];
      // Gone when its time is up: the viewer never gets it back.
      const isAtEnd = lasting(run) && run.at(-1)!.at === own.at(-1);
      const severity = isMostly || isAtEnd ? 'error' : 'warning';
      return run.filter((cover) => !isExcused(cover.at))
        .map((cover) => findingOf(nameOf(subject), cover, severity, run, times));
    });
  };

  const hiddenTimeOf = (subject: Object3D): number => {
    const tag = baked.tags.get(subject);
    const own = times.filter((time) => tag && isSubjectAt(tag, time)).length;
    return own ? (covered.get(subject)?.length ?? 0) / own : 0;
  };

  return { sample, finish: () => tagged.flatMap(([subject]) => judge(subject)), hiddenTimeOf };
}
