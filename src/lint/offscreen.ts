import { Box3, Matrix4, Vector3 } from 'three';
import type { Mesh, Object3D, PerspectiveCamera, Vector3Tuple } from 'three';
import type { BakedScene } from '../core/types.ts';
import { isInstanced, placementsOf } from './instances.ts';
import { judgeOpening } from './opening.ts';
import { averageSpeed, isOvertaking, isRound, poseOf, rollingSpeed } from './motion.ts';
import type { Pose } from './motion.ts';
import {
  dynamicBodyOf, isAllowed, isSubject, isSubjectAt, isVisible, meshesOf, meters, nameOf, pointText, viewCameraOf,
} from './shared.ts';
import type { Finding } from './shared.ts';

export const MIN_VISIBLE = 0.5;
const WHOLLY_VISIBLE = 0.95;
const SAMPLES_PER_AXIS = 8;
/** A start this close above the ground counts as standing on it. */
const ON_GROUND = 0.02;

const SIDES = {
  left: 'leaves the frame on the left', right: 'leaves the frame on the right',
  top: 'leaves the frame at the top', bottom: 'leaves the frame at the bottom',
  behind: 'ends up behind the camera', far: 'goes past the far plane of the camera',
} as const;
type Side = keyof typeof SIDES;

interface Framing {
  visible: number;
  side: Side;
}

/** The frustum is convex, so a box with all corners inside has every sample inside. */
function isWhollyInside(mesh: Mesh, camera: PerspectiveCamera, toView: Matrix4): boolean {
  const { min, max } = mesh.geometry.boundingBox!;
  const point = new Vector3();
  for (let corner = 0; corner < 8; corner++) {
    point.set(corner & 1 ? max.x : min.x, corner & 2 ? max.y : min.y, corner & 4 ? max.z : min.z).applyMatrix4(toView);
    if (point.z > -camera.near || point.z < -camera.far) return false;
    point.applyMatrix4(camera.projectionMatrix);
    if (Math.abs(point.x) > 1 || Math.abs(point.y) > 1) return false;
  }
  return true;
}

export function measure(subject: Object3D, camera: PerspectiveCamera): Framing | null {
  const meshes = meshesOf(subject).filter((mesh) => mesh.geometry.getAttribute('position'));
  if (meshes.length === 0) return null;
  const exits: Record<Side, number> = { left: 0, right: 0, top: 0, bottom: 0, behind: 0, far: 0 };
  let inside = 0;
  let total = 0;
  const point = new Vector3();
  const toView = new Matrix4();
  for (const mesh of meshes.filter(isVisible)) {
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    const { min, max } = mesh.geometry.boundingBox!;
    // Many instances need far fewer points each.
    const perAxis = isInstanced(mesh) ? 2 : SAMPLES_PER_AXIS;
    const samples = perAxis ** 3;
    for (const world of placementsOf(mesh)) {
    const size = new Box3().copy(mesh.geometry.boundingBox!).applyMatrix4(world).getSize(new Vector3());
    // Parts of one object count in proportion to their size.
    const weight = (size.x * size.y + size.y * size.z + size.x * size.z || 1) / samples;
    toView.multiplyMatrices(camera.matrixWorldInverse, world);
    if (isWhollyInside(mesh, camera, toView)) {
      inside += weight * samples;
      total += weight * samples;
      continue;
    }
    for (let i = 0; i < samples; i++) {
      const at = (axis: number): number => (Math.floor(i / perAxis ** axis) % perAxis + 0.5) / perAxis;
      point.set(min.x + (max.x - min.x) * at(0), min.y + (max.y - min.y) * at(1), min.z + (max.z - min.z) * at(2));
      point.applyMatrix4(toView);
      total += weight;
      if (point.z > -camera.near) {
        exits.behind += weight;
        continue;
      }
      if (point.z < -camera.far) {
        exits.far += weight;
        continue;
      }
      point.applyMatrix4(camera.projectionMatrix);
      const overX = Math.abs(point.x) - 1;
      const overY = Math.abs(point.y) - 1;
      if (overX <= 0 && overY <= 0) inside += weight;
      else if (overX > overY) exits[point.x < 0 ? 'left' : 'right'] += weight;
      else exits[point.y < 0 ? 'bottom' : 'top'] += weight;
    }
    }
  }
  const side = (Object.keys(exits) as Side[]).reduce((a, b) => (exits[b] > exits[a] ? b : a));
  return { visible: total ? inside / total : 0, side };
}

/** How far the subject's centre is beyond the comfortable part of the frame, sideways or vertically. */
function missOf(subject: Object3D, camera: PerspectiveCamera, side: Side): { meters: number; degrees: number } {
  const center = new Box3().setFromObject(subject).getCenter(new Vector3()).applyMatrix4(camera.matrixWorldInverse);
  const horizontal = side === 'left' || side === 'right';
  const depth = Math.abs(center.z);
  const half = (Math.tan((camera.fov * Math.PI) / 360) / camera.zoom) * (horizontal ? camera.aspect : 1);
  const offset = Math.abs(horizontal ? center.x : center.y);
  const angle = Math.atan2(offset, depth) - Math.atan(0.8 * half);
  return { meters: offset - 0.8 * half * depth, degrees: (angle * 180) / Math.PI };
}

/** Which way the camera has to turn when the object left by this side. */
export const WAYS = { left: 'left', right: 'right', top: 'up', bottom: 'down' } as const;

interface Advice {
  name: string;
  side: Side | 'hidden';
  miss: { meters: number; degrees: number };
  /** Where physics has put the object; its own position cannot be edited then. */
  position?: Vector3Tuple | undefined;
  time: number;
  /** How far the camera can come down before it is under the floor. */
  headroom: number;
}

function fixFor({ name, side, miss, position, time, headroom }: Advice): string {
  if (side === 'hidden') return `set ${name}.visible = true (and on its parents)`;
  const where = position ? `; at ${time.toFixed(2)} s ${name} is at ${pointText(position)}` : '';
  if (side === 'behind') return `turn the camera toward ${name} with camera.lookAt, or move the camera${where}`;
  if (side === 'far') return `raise camera.far or move the camera closer to ${name}${where}`;
  if (miss.meters <= 0) return `move the camera back from ${name}: it does not fit in the frame${where}`;
  const way = WAYS[side];
  const degrees = Math.max(1, Math.round(miss.degrees));
  const distance = meters(miss.meters);
  if (position) {
    if (side === 'bottom' && miss.meters >= headroom) return `turn the camera ${way} by ≈${degrees}°${where}`;
    return `turn the camera ${way} by ≈${degrees}°, or move camera.position and the lookAt point ${way} `
      + `by ≈${distance}${where}`;
  }
  const opposite = { left: 'right', right: 'left', top: 'down', bottom: 'up' }[side];
  return `move ${name} ${distance} ${opposite} relative to the camera, or turn the camera ${way} by ≈${degrees}°`;
}

interface Ground {
  name: string;
  top: number;
  /** Lowest top among fixed bodies: wholly under it there is nothing left to land on. */
  lowest: number;
}

/** The widest fixed body that is not a subject. */
function groundOf(baked: BakedScene): Ground | null {
  let ground: { name: string; top: number; area: number } | null = null;
  let lowest = Infinity;
  for (const [object, body] of baked.bodies) {
    if (body.type !== 'fixed') continue;
    const bounds = new Box3().setFromObject(object);
    lowest = Math.min(lowest, bounds.max.y);
    const area = (bounds.max.x - bounds.min.x) * (bounds.max.z - bounds.min.z);
    if (!isSubject(baked, object) && area > (ground?.area ?? 0)) ground = { name: nameOf(object), top: bounds.max.y, area };
  }
  return ground && { name: ground.name, top: ground.top, lowest };
}

interface Exit {
  side: Side;
  miss: { meters: number; degrees: number };
  at: number;
  /** First checked frame of this stretch out of the frame. */
  since: number;
  overtaken?: Finding['overtaken'];
}

export interface OffscreenRule {
  sample: (at: number) => void;
  finish: () => Finding[];
}

/** Frames must be passed in order, starting with the first. */
export function createOffscreenRule(baked: BakedScene, times: readonly number[]): OffscreenRule {
  const subjects = [...baked.tags].filter(([, tag]) => tag.subject);
  const startedAbove = new Set<Object3D>();
  const exits = new Map<Object3D, Exit>();

  const tracks = new Map<Object3D, Pose[]>(subjects.map(([subject]) => [subject, []]));
  const eyes: Vector3[] = [];
  const forwards: Vector3[] = [];
  const found: { finding: Finding; subject: Object3D; since: number }[] = [];
  /** Subjects that have been wholly in the frame at some time. */
  const revealed = new Set<Object3D>();
  /** Subjects that have been at least half in the frame at some time. */
  const shownOnce = new Set<Object3D>();

  const overtakenBy = (subject: Object3D, exit: Exit, at: number): Finding['overtaken'] => {
    const path = tracks.get(subject)!.map((pose) => pose.position);
    const stretch = (list: readonly Vector3[]) => [list[exit.since]!, list[at]!] as const;
    if (!isOvertaking(stretch(eyes), stretch(path), forwards[exit.since]!)) return undefined;
    const name = nameOf(subject);
    const speeds = `${name} averages ${averageSpeed(path, times, at).toFixed(1)} m/s and the camera `
      + `${averageSpeed(eyes, times, at).toFixed(1)} m/s up to ${times[at]!.toFixed(1)} s`;
    return {
      text: `the camera overtakes ${name} at about ${times[at]!.toFixed(1)} s`,
      fix: `slow the camera down, or move it from ${name}'s real position in onFrame so it stays behind: ${speeds}`,
    };
  };

  const sample = (at: number): void => {
    if (subjects.length === 0) return;
    const camera = viewCameraOf(baked);
    eyes[at] = camera.getWorldPosition(new Vector3());
    forwards[at] = camera.getWorldDirection(new Vector3());
    const ground = groundOf(baked);
    const time = times[at]!;

    for (const [subject, tag] of subjects) {
      tracks.get(subject)![at] = poseOf(subject);
      const body = dynamicBodyOf(baked, subject);
      const bounds = ground && body && new Box3().setFromObject(body);
      if (bounds && at === 0 && bounds.min.y >= ground.top - ON_GROUND) startedAbove.add(subject);
      if (!isSubjectAt(tag, time)) continue;
      const framing = measure(subject, camera);
      if (framing && framing.visible >= MIN_VISIBLE) {
        shownOnce.add(subject);
        if (framing.visible >= WHOLLY_VISIBLE) revealed.add(subject);
        continue;
      }
      if (!framing) continue;
      const name = nameOf(subject);
      const shown = isVisible(subject) && meshesOf(subject).some(isVisible);
      const percent = `${Math.floor(framing.visible * 100)}% visible, ${MIN_VISIBLE * 100}% needed`;
      const base = { rule: 'offscreen', severity: 'error', objects: [name], at, value: 1 - framing.visible } as const;
      if (shown && bounds && startedAbove.has(subject) && bounds.max.y < ground.lowest) {
        const velocity = baked.bodies.get(body!)?.velocity;
        const launched = Boolean(velocity?.some((v) => v !== 0));
        found.push({ subject, since: -1, finding: {
          ...base, cause: 'fell', ground: ground.name, launched,
          text: `${name} fell past the edge of ${ground.name} and keeps falling: ${percent}`,
          fix: `make ${ground.name} larger, or keep ${name} on it: add a stop at the edge, `
            + `${launched ? 'lower its velocity, ' : ''}or set angularDamping on body() so it stops rolling`,
        } });
        continue;
      }
      // Out of frame an object drifts from "below" to "behind"; the cause is still the side it left by.
      const left = exits.get(subject);
      const isOngoing = shown && left !== undefined && at - left.at <= 1;
      const isSameExit = isOngoing && left.side !== framing.side;
      const since = isOngoing ? left.since : at;
      const exit: Exit = isSameExit
        ? { ...left, at }
        : { side: framing.side, miss: missOf(subject, camera, framing.side), at, since };
      const isPast = framing.side === 'behind' && exit.side !== 'behind' && exit.side !== 'far';
      if (isPast && !exit.overtaken) exit.overtaken = overtakenBy(subject, exit, at);
      if (shown) exits.set(subject, exit);
      const side = shown ? exit.side : 'hidden';
      const reason = side === 'hidden' ? 'is hidden (visible = false)' : SIDES[side];
      const { miss } = exit;
      const position = body ? subject.getWorldPosition(new Vector3()).toArray() : undefined;
      const headroom = ground ? eyes[at]!.y - ground.top : Infinity;
      found.push({ subject, since: exit.since, finding: {
        ...base, cause: side, miss, ...(position && { position }), ...(exit.overtaken && { overtaken: exit.overtaken }),
        text: `${name} ${reason}: ${percent}`,
        fix: fixFor({ name, side, miss, position, time, headroom }),
      } });
    }
  };

  /** Said only of a round dynamic body that is rolling as it leaves, or still is when the scene ends. */
  const rollingOf = (subject: Object3D, since: number): string | undefined => {
    const body = dynamicBodyOf(baked, subject);
    if (since < 0 || !body || !isRound(body)) return undefined;
    const track = tracks.get(subject)!;
    const leaving = rollingSpeed(track, times, since);
    const speed = leaving ?? rollingSpeed(track, times, track.length - 1);
    if (speed === null) return undefined;
    const when = leaving === null ? 'at the end' : 'as it leaves';
    return `${nameOf(subject)} is still rolling at ${speed.toFixed(1)} m/s ${when}: `
      + 'angularDamping on its body() lets it stop in view';
  };

  const judged = (): Finding[] => found.flatMap(({ finding, subject, since }) => {
    // Out of the frame from the very first frame on: it may only be waiting to be shown.
    if (since === 0 && finding.cause !== 'hidden') {
      const opening = found.filter((other) => other.subject === subject && other.since === 0);
      const judged = judgeOpening(finding, {
        name: nameOf(subject),
        track: tracks.get(subject)!.slice(0, opening.at(-1)!.finding.at + 1),
        isShownLater: shownOnce.has(subject),
        isRevealed: revealed.has(subject),
      });
      return judged ? [judged] : [];
    }
    const rolling = rollingOf(subject, since);
    return [rolling ? { ...finding, rolling } : finding];
  });

  // Judged on everything that was seen, then the allowed moments are dropped.
  const finish = (): Finding[] => {
    const allowed = new Set(found
      .filter(({ finding, subject }) => isAllowed(baked, subject, 'offscreen', times[finding.at]!))
      .map(({ finding }) => `${finding.objects[0]}@${finding.at}`));
    return judged().filter((finding) => !allowed.has(`${finding.objects[0]}@${finding.at}`));
  };

  return { sample, finish };
}
