import { Frustum, Matrix4, Quaternion, Vector3 } from 'three';
import type { Object3D, PerspectiveCamera } from 'three';
import type { BakedScene, SubjectSummary } from '../core/types.ts';
import { measure, MIN_VISIBLE } from './offscreen.ts';
import { isSubjectAt, meshesOf, nameOf, viewCameraOf } from './shared.ts';

/** Change of a part's matrix, seen from its subject, that counts as moving. */
const PART_MOVED = 0.005;

/** Where each mesh of the subject sits, seen from the subject itself. */
function partsOf(subject: Object3D): number[] {
  const toSubject = subject.matrixWorld.clone().invert();
  return meshesOf(subject).filter((mesh) => mesh !== subject)
    .flatMap((mesh) => new Matrix4().multiplyMatrices(toSubject, mesh.matrixWorld).elements);
}

function isInFrame(subject: Object3D, camera: PerspectiveCamera): boolean {
  const framing = measure(subject, camera);
  if (framing) return framing.visible >= MIN_VISIBLE;
  // Nothing to measure, such as points or a sprite: its origin has to do.
  const view = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  return new Frustum().setFromProjectionMatrix(view).containsPoint(subject.getWorldPosition(new Vector3()));
}

interface Seen {
  from: Vector3;
  to: Vector3;
  up: Vector3;
  lastUp: Vector3;
  inside: number;
  checked: number;
  parts: number[];
  partsMoved: boolean;
}

export interface SummaryCollector {
  sample: (time: number) => void;
  finish: (hiddenTimeOf: (subject: Object3D) => number) => SubjectSummary[];
}

/** Frames must be passed in order, from the first to the last. */
export function createSummary(baked: BakedScene): SummaryCollector {
  const subjects = [...baked.tags].filter(([, tag]) => tag.subject);
  const seen = new Map<Object3D, Seen>();

  const sample = (time: number): void => {
    if (subjects.length === 0) return;
    const camera = viewCameraOf(baked);
    for (const [subject, tag] of subjects) {
      const position = subject.getWorldPosition(new Vector3());
      const up = new Vector3(0, 1, 0).applyQuaternion(subject.getWorldQuaternion(new Quaternion()));
      let entry = seen.get(subject);
      if (!entry) {
        const start = { from: position, to: position, up, lastUp: up, inside: 0, checked: 0 };
        seen.set(subject, (entry = { ...start, parts: partsOf(subject), partsMoved: false }));
      }
      const { parts } = entry;
      entry.partsMoved ||= partsOf(subject).some((value, i) => Math.abs(value - parts[i]!) > PART_MOVED);
      entry.to = position;
      entry.lastUp = up;
      if (!isSubjectAt(tag, time)) continue;
      entry.checked += 1;
      if (isInFrame(subject, camera)) entry.inside += 1;
    }
  };

  const finish = (hiddenTimeOf: (subject: Object3D) => number): SubjectSummary[] => subjects.map(([subject]) => {
    const { from, to, up, lastUp, inside, checked, partsMoved } = seen.get(subject)!;
    return {
      name: nameOf(subject),
      from: from.toArray(),
      to: to.toArray(),
      tilt: (up.angleTo(lastUp) * 180) / Math.PI,
      inFrame: checked ? inside / checked : 0,
      hidden: hiddenTimeOf(subject),
      partsMoved,
    };
  });

  return { sample, finish };
}
