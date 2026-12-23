import type { Object3D, PerspectiveCamera, Scene } from 'three';
import type { BodyOptions, ObjectTag, SceneDefinition, TimeRange } from './types.ts';

const MAX_FRAMES = 20_000;

export function assertDefinition({ duration, fps, aspect }: SceneDefinition): void {
  for (const [field, value] of Object.entries({ duration, fps, aspect })) {
    if (!(Number.isFinite(value) && value > 0)) {
      throw new Error(`bake: ${field} must be a positive number, got ${value}`);
    }
  }
  const frames = Math.round(duration * fps) + 1;
  if (frames > MAX_FRAMES) {
    throw new Error(`bake: duration ${duration} s at ${fps} fps is ${frames} frames, use at most ${MAX_FRAMES}`);
  }
}

export function assertBody(
  object: Object3D,
  options: BodyOptions,
  bodies: ReadonlyMap<Object3D, BodyOptions>,
): void {
  const { name } = object;
  if (!name) throw new Error('bake: a body has no name, give the object a unique name');
  for (const other of bodies.keys()) {
    if (other.name === name) throw new Error(`bake: two bodies are named "${name}", names must be unique`);
  }

  const fail = (rule: string, value: unknown): never => {
    throw new Error(`bake: body "${name}": ${rule}, got ${String(value)}`);
  };
  const { type, mass, velocity } = options;
  if (type !== 'dynamic' && type !== 'fixed') fail("type must be 'dynamic' or 'fixed'", type);
  // Fixed bodies ignore mass, and 0 is a common way to write them.
  if (type === 'dynamic' && mass !== undefined && !(Number.isFinite(mass) && mass > 0)) {
    fail('mass must be a positive number', mass);
  }
  for (const field of ['friction', 'restitution', 'angularDamping'] as const) {
    const value = options[field];
    if (value !== undefined && !(Number.isFinite(value) && value >= 0)) fail(`${field} must be zero or more`, value);
  }
  if (velocity && !(velocity.length === 3 && velocity.every(Number.isFinite))) {
    fail('velocity must be three finite numbers', velocity);
  }
}

/** Mistakes that would leave the linter judging something other than what was meant. */
export function assertStage(
  scene: Scene,
  camera: PerspectiveCamera,
  bodies: ReadonlyMap<Object3D, BodyOptions>,
  tags: ReadonlyMap<Object3D, ObjectTag>,
  duration: number,
): void {
  for (const object of new Set([...bodies.keys(), ...tags.keys()])) {
    if (object !== camera && !isInside(object, scene)) {
      throw new Error(`bake: ${describe(object)} is not in the scene after build, call scene.add for it or its parent`);
    }
  }

  const names = new Set<string>();
  for (const [object, { subject, allow }] of tags) {
    if (object.name && names.has(object.name)) {
      throw new Error(`bake: two tagged objects are named "${object.name}", reports need unique names`);
    }
    names.add(object.name);
    if (typeof subject === 'object') assertRange(object, 'subject', subject, duration);
    for (const entry of allow ?? []) {
      if (typeof entry === 'object') assertRange(object, `allow ${entry.rule}`, entry, duration);
    }
  }

  // Physics cannot start from a broken pose; everything else is checked frame by frame.
  for (const body of bodies.keys()) {
    for (let object: Object3D | null = body.parent; object; object = object.parent) assertPose(object, 0);
    body.traverse((object) => assertPose(object, 0));
  }
}

function isInside(object: Object3D, scene: Scene): boolean {
  return object === scene || (object.parent !== null && isInside(object.parent, scene));
}

function assertRange(object: Object3D, label: string, { from, to }: TimeRange, duration: number): void {
  const start = from ?? 0;
  const end = to ?? duration;
  // Written so that NaN fails too.
  if (start <= end && start <= duration && end >= 0) return;
  const range = `${from === undefined ? '' : ` from ${from}`}${to === undefined ? '' : ` to ${to}`}`;
  throw new Error(`bake: ${describe(object)}: ${label}${range} s never applies, the scene runs from 0 to ${duration} s`);
}

function describe(object: Object3D): string {
  if (object.name) return `"${object.name}"`;
  const parent = object.parent?.name ? ` in "${object.parent.name}"` : '';
  return `unnamed ${object.type}${parent}`;
}

function fail(subject: string, field: string, value: number, time: number): never {
  throw new Error(`bake: ${subject}: ${field} is ${value} at t = ${time.toFixed(2)} s, it must be a finite number`);
}

export function assertPose(object: Object3D, time: number, label?: string): void {
  const { position: p, quaternion: q, scale: s } = object;
  // One sum first: this runs for every object on every frame.
  if (Number.isFinite(p.x + p.y + p.z + q.x + q.y + q.z + q.w + s.x + s.y + s.z)) return;
  const values = {
    'position.x': p.x, 'position.y': p.y, 'position.z': p.z,
    'quaternion.x': q.x, 'quaternion.y': q.y, 'quaternion.z': q.z, 'quaternion.w': q.w,
    'scale.x': s.x, 'scale.y': s.y, 'scale.z': s.z,
  };
  for (const [field, value] of Object.entries(values)) {
    if (!Number.isFinite(value)) fail(label ?? describe(object), field, value, time);
  }
}

export function assertCamera(camera: PerspectiveCamera, time: number): void {
  assertPose(camera, time, 'camera');
  for (const field of ['fov', 'zoom'] as const) {
    if (!Number.isFinite(camera[field])) fail('camera', field, camera[field], time);
  }
}
