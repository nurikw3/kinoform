import type { Material, Mesh, Object3D, PerspectiveCamera, Vector3Tuple } from 'three';
import type { BakedScene, ObjectTag, RuleId, Severity } from '../core/types.ts';

/** One problem seen on one checked frame, before merging. */
export interface Finding {
  rule: RuleId;
  severity: Severity;
  objects: readonly string[];
  /** Index into the list of checked frames. */
  at: number;
  value: number;
  text: string;
  fix: string;
  /** Problems of one rule with the same cause and overlapping times are reported together. */
  cause?: string;
  /** The floor a fallen object left. */
  ground?: string;
  /** How far the camera is off on this frame. */
  miss?: { meters: number; degrees: number };
  /** World position of an object that physics places. */
  position?: Vector3Tuple;
  /** The object was given a starting velocity. */
  launched?: boolean;
  /** Set once the camera has driven past the object; replaces the usual message and fix. */
  overtaken?: { text: string; fix: string };
  /** Added to the fix: the object leaves while still rolling. */
  rolling?: string;
}

/** Whether the object or an ancestor is tagged a subject at any time of the scene. */
export function isSubject(baked: BakedScene, object: Object3D): boolean {
  for (let node: Object3D | null = object; node; node = node.parent) {
    if (baked.tags.get(node)?.subject) return true;
  }
  return false;
}

const TIME_SLACK = 1e-6;

export function isSubjectAt(tag: ObjectTag, time: number): boolean {
  const { subject } = tag;
  if (typeof subject !== 'object') return Boolean(subject);
  return time >= (subject.from ?? -Infinity) - TIME_SLACK && time <= (subject.to ?? Infinity) + TIME_SLACK;
}

export function subjectsAt(baked: BakedScene, time: number): Object3D[] {
  return [...baked.tags].filter(([, tag]) => isSubjectAt(tag, time)).map(([object]) => object);
}

/** The camera of the current frame at the aspect the scene declares. */
export function viewCameraOf(baked: BakedScene): PerspectiveCamera {
  const camera = baked.camera.clone();
  baked.camera.matrixWorld.decompose(camera.position, camera.quaternion, camera.scale);
  camera.matrixWorld.copy(baked.camera.matrixWorld);
  camera.matrixWorldInverse.copy(baked.camera.matrixWorld).invert();
  camera.aspect = baked.definition.aspect;
  camera.updateProjectionMatrix();
  return camera;
}

/** The dynamic body that moves this object, if one does. */
export function dynamicBodyOf(baked: BakedScene, object: Object3D): Object3D | null {
  for (let node: Object3D | null = object; node; node = node.parent) {
    const body = baked.bodies.get(node);
    if (body) return body.type === 'dynamic' ? node : null;
  }
  return null;
}

/** Whether the rule is allowed for the object or an ancestor at this time. */
export function isAllowed(baked: BakedScene, object: Object3D, rule: RuleId, time: number): boolean {
  for (let node: Object3D | null = object; node; node = node.parent) {
    const allowed = baked.tags.get(node)?.allow?.some((entry) => {
      if (typeof entry === 'string') return entry === rule;
      return entry.rule === rule && time >= (entry.from ?? -Infinity) - TIME_SLACK
        && time <= (entry.to ?? Infinity) + TIME_SLACK;
    });
    if (allowed) return true;
  }
  return false;
}

export function isVisible(object: Object3D): boolean {
  for (let node: Object3D | null = object; node; node = node.parent) {
    if (!node.visible) return false;
  }
  return true;
}

export function meshesOf(root: Object3D): Mesh[] {
  const meshes: Mesh[] = [];
  root.traverse((node) => {
    if ((node as Mesh).isMesh) meshes.push(node as Mesh);
  });
  return meshes;
}

export function materialsOf(mesh: Mesh): Material[] {
  return Array.isArray(mesh.material) ? mesh.material : [mesh.material];
}

export function nameOf(object: Object3D): string {
  return object.name || `${object.type}#${object.id}`;
}

export function meters(value: number): string {
  return `${value.toFixed(2)} m`;
}

export function pointText([x, y, z]: Vector3Tuple): string {
  return `(${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)})`;
}
