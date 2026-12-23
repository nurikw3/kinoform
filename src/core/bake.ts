import RAPIER from '@dimforge/rapier3d-compat';
import { PerspectiveCamera, Quaternion, Scene, Vector3 } from 'three';
import type { Object3D } from 'three';
import { collidersFor, hullError } from './collider.ts';
import { assertBody, assertCamera, assertDefinition, assertPose, assertStage } from './validate.ts';
import type { BakedScene, BodyOptions, BuildContext, ObjectTag, SceneDefinition } from './types.ts';

const GRAVITY = { x: 0, y: -9.81, z: 0 };
const MAX_SUBSTEP = 1 / 240;
/** Position, quaternion, scale, visibility. */
const STRIDE = 11;

let ready: Promise<void> | undefined;

export async function bake(definition: SceneDefinition): Promise<BakedScene> {
  assertDefinition(definition);
  await (ready ??= RAPIER.init());
  const stage = await build(definition);

  const world = new RAPIER.World(GRAVITY);
  try {
    return simulate(definition, stage, world);
  } finally {
    world.free();
  }
}

type Stage = Pick<BakedScene, 'scene' | 'camera'> & {
  bodies: Map<Object3D, BodyOptions>;
  tags: Map<Object3D, ObjectTag>;
  updates: ((time: number) => void)[];
};

async function build(definition: SceneDefinition): Promise<Stage> {
  const scene = new Scene();
  const camera = new PerspectiveCamera(50, definition.aspect);
  const bodies = new Map<Object3D, BodyOptions>();
  const tags = new Map<Object3D, ObjectTag>();
  const updates: ((time: number) => void)[] = [];
  const context: BuildContext = {
    scene,
    camera,
    body: (object, options) => {
      assertBody(object, options, bodies);
      bodies.set(object, options);
    },
    tag: (object, tag) => void tags.set(object, { ...tags.get(object), ...tag }),
    onFrame: (update) => void updates.push(update),
  };
  // An async build is allowed: without the await, a half-built scene would be judged.
  await definition.build(context);
  assertStage(scene, camera, bodies, tags, definition.duration);
  return { scene, camera, bodies, tags, updates };
}

function simulate(definition: SceneDefinition, stage: Stage, world: RAPIER.World): BakedScene {
  const { duration, fps } = definition;
  const { scene, camera, bodies, tags, updates } = stage;
  scene.updateMatrixWorld(true);
  camera.updateWorldMatrix(true, false);

  const simulated = createBodies(world, bodies);
  const substeps = Math.ceil(1 / fps / MAX_SUBSTEP - 1e-9);
  world.timestep = 1 / fps / substeps;

  const objects: Object3D[] = [];
  scene.traverse((object) => void objects.push(object));
  if (!objects.includes(camera)) objects.push(camera);

  const frameCount = Math.round(duration * fps) + 1;
  const poses = new Float64Array(frameCount * objects.length * STRIDE);
  const fovs = new Float64Array(frameCount);
  /** Everything that was ever in the scene while baking. */
  const seen = new Set<Object3D>();

  for (let frame = 0; frame < frameCount; frame++) {
    if (frame > 0) {
      for (let step = 0; step < substeps; step++) world.step();
      for (const [object, body] of simulated) copyPose(object, body);
    }
    scene.updateMatrixWorld(true);
    for (const update of updates) update(frame / fps);
    if (updates.length > 0) scene.traverse((object) => void seen.add(object));
    assertCamera(camera, frame / fps);
    for (const object of objects) assertPose(object, frame / fps);
    record(objects, poses, frame * objects.length * STRIDE);
    fovs[frame] = camera.fov;
  }

  const pose = (frame: number): void => {
    restore(objects, poses, frame * objects.length * STRIDE);
    scene.updateMatrixWorld(true);
  };
  // Colours, lights, fog, materials and vertices are not recorded: the callbacks set them again.
  // They run on the recorded poses, and whatever they do to a pose is overwritten afterwards.
  const applyFrame = (index: number): void => {
    const frame = Math.min(frameCount - 1, Math.max(0, Math.round(index) || 0));
    pose(frame);
    if (updates.length > 0) {
      try {
        replay(scene, updates, frame / fps, seen);
      } finally {
        pose(frame);
      }
    }
    camera.fov = fovs[frame] as number;
    camera.updateProjectionMatrix();
    camera.updateWorldMatrix(true, false);
  };
  applyFrame(0);

  return { definition, scene, camera, frameCount, bodies, tags, applyFrame };
}

/**
 * Runs the callbacks, then removes objects they have just created and added on top of what was
 * there: those would pile up with every call. Replacing children is left alone.
 */
function replay(
  scene: Scene,
  updates: readonly ((time: number) => void)[],
  time: number,
  seen: ReadonlySet<Object3D>,
): void {
  const before: [Object3D, Object3D[]][] = [];
  scene.traverse((object) => void before.push([object, object.children.slice()]));
  for (const update of updates) update(time);
  for (const [parent, children] of before) {
    if (children.some((child) => child.parent !== parent)) continue;
    const added = parent.children.filter((child) => !seen.has(child));
    if (added.length > 0) parent.remove(...added);
  }
}

/** Returns dynamic bodies, parents before children so local poses resolve correctly. */
function createBodies(
  world: RAPIER.World,
  bodies: ReadonlyMap<Object3D, BodyOptions>,
): [Object3D, RAPIER.RigidBody][] {
  const dynamic: [Object3D, RAPIER.RigidBody][] = [];
  for (const [object, options] of bodies) {
    const position = object.getWorldPosition(new Vector3());
    const isDynamic = options.type === 'dynamic';
    const description = isDynamic ? RAPIER.RigidBodyDesc.dynamic().setCcdEnabled(true) : RAPIER.RigidBodyDesc.fixed();
    description
      .setTranslation(position.x, position.y, position.z)
      .setRotation(object.getWorldQuaternion(new Quaternion()));
    if (options.velocity) description.setLinvel(...options.velocity);
    if (options.angularDamping !== undefined) description.setAngularDamping(options.angularDamping);

    const body = world.createRigidBody(description);
    const mass = isDynamic ? options.mass : undefined;
    attach(world, body, object.name, collidersFor(object, (other) => bodies.has(other), isDynamic), options, mass);
    if (isDynamic) dynamic.push([object, body]);
  }
  return dynamic.sort(([a], [b]) => depth(a) - depth(b));
}

/** Colliders of one body never touch each other, so overlapping parts are harmless. */
function attach(
  world: RAPIER.World,
  body: RAPIER.RigidBody,
  name: string,
  parts: readonly RAPIER.ColliderDesc[],
  { friction, restitution }: BodyOptions,
  mass: number | undefined,
): void {
  const colliders = parts.map((part) => {
    if (friction !== undefined) part.setFriction(friction);
    if (restitution !== undefined) part.setRestitution(restitution);
    if (mass !== undefined && parts.length === 1) part.setMass(mass);
    try {
      return world.createCollider(part, body);
    } catch (cause) {
      // Rapier rejects degenerate hulls only here, with an unreadable message.
      throw new Error(hullError(name), { cause });
    }
  });
  if (mass === undefined || colliders.length === 1) return;
  const volume = colliders.reduce((sum, collider) => sum + collider.volume(), 0);
  for (const collider of colliders) collider.setMass((mass * collider.volume()) / volume);
}

function depth(object: Object3D): number {
  return object.parent ? 1 + depth(object.parent) : 0;
}

function copyPose(object: Object3D, body: RAPIER.RigidBody): void {
  const { x, y, z } = body.translation();
  const rotation = body.rotation();
  object.position.set(x, y, z);
  object.quaternion.set(rotation.x, rotation.y, rotation.z, rotation.w);
  const parent = object.parent;
  if (!parent) return;
  parent.updateWorldMatrix(true, false);
  parent.worldToLocal(object.position);
  object.quaternion.premultiply(parent.getWorldQuaternion(new Quaternion()).invert());
}

function record(objects: readonly Object3D[], poses: Float64Array, offset: number): void {
  for (const [i, { position, quaternion, scale, visible }] of objects.entries()) {
    const at = offset + i * STRIDE;
    position.toArray(poses, at);
    poses.set([quaternion.x, quaternion.y, quaternion.z, quaternion.w], at + 3);
    scale.toArray(poses, at + 7);
    poses[at + 10] = visible ? 1 : 0;
  }
}

function restore(objects: readonly Object3D[], poses: Float64Array, offset: number): void {
  for (const [i, object] of objects.entries()) {
    const at = offset + i * STRIDE;
    object.position.fromArray(poses, at);
    object.quaternion.fromArray(poses, at + 3);
    object.scale.fromArray(poses, at + 7);
    object.visible = poses[at + 10] === 1;
  }
}
