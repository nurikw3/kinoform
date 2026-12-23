import RAPIER from '@dimforge/rapier3d-compat';
import { Box3, InstancedMesh, Line3, Matrix4, Mesh, Plane, Quaternion, Vector3 } from 'three';
import type { BufferGeometry, CylinderGeometry, Material, Object3D, SphereGeometry } from 'three';

const EPSILON = 1e-6;

/** A child thinner than this has no volume to collide with. */
const FLAT = 1e-4;
/**
 * A child of a dynamic body that sticks out of the body's mesh by less than this fraction of the
 * mesh's smallest half size is surface detail. Kept, a stripe or a finger hole makes a ball limp.
 */
const DETAIL = 0.12;

/**
 * Colliders of a body: its own mesh and every solid descendant, in the body's local frame with
 * world scale already applied.
 */
export function collidersFor(
  body: Object3D,
  isBody: (object: Object3D) => boolean,
  dynamic: boolean,
): RAPIER.ColliderDesc[] {
  body.updateWorldMatrix(true, true);
  const core = body instanceof Mesh ? ownCollider(body) : null;
  const margin = dynamic && body instanceof Mesh ? DETAIL * smallestHalf(body) : 0;
  const parts = core ? [core] : [];
  // A real collider answers distance queries much faster than a bare shape, which rebuilds its hull each time.
  const scratch = core && body.children.length > 0 ? new RAPIER.World({ x: 0, y: 0, z: 0 }) : null;
  const frame = new Matrix4()
    .compose(body.getWorldPosition(new Vector3()), body.getWorldQuaternion(new Quaternion()), new Vector3(1, 1, 1))
    .invert();

  const visit = (object: Object3D, shell: RAPIER.Collider | null): void => {
    if (!object.visible || isBody(object)) return;
    if (isSolid(object)) {
      const matrix = new Matrix4().multiplyMatrices(frame, object.matrixWorld);
      const part = childCollider(object, matrix, (points) => shell !== null && isWithin(shell, points, margin));
      if (part) parts.push(part);
    }
    object.children.forEach((child) => visit(child, shell));
  };
  try {
    let shell: RAPIER.Collider | null = null;
    try {
      if (core && scratch) shell = scratch.createCollider(core);
    } catch (cause) {
      throw new Error(hullError(body.name), { cause });
    }
    if (body.visible) body.children.forEach((child) => visit(child, shell));
  } finally {
    scratch?.free();
  }
  if (parts.length === 0) {
    throw new Error(`bake: body "${body.name}" has no solid mesh, use a Mesh or a Group with solid child meshes`);
  }
  return parts;
}

function isSolid(object: Object3D): object is Mesh<BufferGeometry> {
  // Instances are placed by their own matrices, so the base geometry says nothing about where they are.
  if (!(object instanceof Mesh) || object instanceof InstancedMesh) return false;
  return [object.material].flat().some((m: Material) => m.visible && !m.transparent && m.depthWrite);
}

function ownCollider(mesh: Mesh): RAPIER.ColliderDesc {
  const geometry = mesh.geometry as BufferGeometry;
  const scale = mesh.getWorldScale(new Vector3());
  return primitive(geometry, scale) ?? hull(verticesOf(geometry, new Matrix4().makeScale(...scale.toArray())), mesh.name);
}

function smallestHalf(mesh: Mesh): number {
  const geometry = mesh.geometry as BufferGeometry;
  geometry.computeBoundingBox();
  const size = (geometry.boundingBox as Box3).getSize(new Vector3()).multiply(mesh.getWorldScale(new Vector3()));
  return Math.min(Math.abs(size.x), Math.abs(size.y), Math.abs(size.z)) / 2;
}

/** True when no point is farther than the margin outside the collider. */
function isWithin(shell: RAPIER.Collider, points: Float32Array, margin: number): boolean {
  for (let i = 0; i < points.length; i += 3) {
    const point = { x: points[i]!, y: points[i + 1]!, z: points[i + 2]! };
    const nearest = shell.projectPoint(point, true)?.point;
    if (!nearest || Math.hypot(nearest.x - point.x, nearest.y - point.y, nearest.z - point.z) > margin) return false;
  }
  return true;
}

function childCollider(
  mesh: Mesh<BufferGeometry>,
  matrix: Matrix4,
  isDetail: (points: Float32Array) => boolean,
): RAPIER.ColliderDesc | null {
  if (!mesh.geometry.getAttribute('position')) return null;
  const points = verticesOf(mesh.geometry, matrix);
  if (isFlat(points) || isDetail(points)) return null;

  const position = new Vector3();
  const rotation = new Quaternion();
  const scale = new Vector3();
  matrix.decompose(position, rotation, scale);
  // A rotated child of an unevenly scaled parent is sheared: no primitive can describe it.
  const sheared = !new Matrix4().compose(position, rotation, scale).elements
    .every((value, i) => Math.abs(value - matrix.elements[i]!) < EPSILON);
  const desc = sheared ? null : primitive(mesh.geometry, scale);
  if (!desc) return hull(points, mesh.name);

  const { x, y, z } = desc.translation;
  const offset = new Vector3(x, y, z).applyQuaternion(rotation).add(position);
  return desc.setTranslation(offset.x, offset.y, offset.z).setRotation(rotation);
}

/** True when all points lie within FLAT of one plane. */
function isFlat(points: Float32Array): boolean {
  if (points.length < 12) return true;
  const all = Array.from({ length: points.length / 3 }, (_, i) => new Vector3().fromArray(points, i * 3));
  const farthest = (distance: (point: Vector3) => number): Vector3 =>
    all.reduce((best, point) => (distance(point) > distance(best) ? point : best));
  const a = all[0]!;
  const b = farthest((p) => p.distanceToSquared(a));
  const line = new Line3(a, b);
  const c = farthest((p) => line.closestPointToPoint(p, false, new Vector3()).distanceToSquared(p));
  const plane = new Plane().setFromCoplanarPoints(a, b, c);
  return all.every((p) => Math.abs(plane.distanceToPoint(p)) < FLAT);
}

function verticesOf(geometry: BufferGeometry, matrix: Matrix4): Float32Array {
  const position = geometry.getAttribute('position');
  const points = new Float32Array(position.count * 3);
  const point = new Vector3();
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i).applyMatrix4(matrix).toArray(points, i * 3);
  }
  return points;
}

/** An exact shape for an unmodified box, sphere or cylinder, offset to the geometry's centre. */
function primitive(geometry: BufferGeometry, scale: Vector3): RAPIER.ColliderDesc | null {
  geometry.computeBoundingBox();
  const bounds = geometry.boundingBox as Box3;
  const size = new Vector3(Math.abs(scale.x), Math.abs(scale.y), Math.abs(scale.z));
  const center = bounds.getCenter(new Vector3()).multiply(scale);
  const desc = shapeFor(geometry, bounds, size);
  return desc && desc.setTranslation(center.x, center.y, center.z);
}

function shapeFor(geometry: BufferGeometry, bounds: Box3, scale: Vector3): RAPIER.ColliderDesc | null {
  const half = bounds.getSize(new Vector3()).divideScalar(2);
  const round = Math.abs(scale.x - scale.z) < EPSILON;

  if (geometry.type === 'BoxGeometry' && isAxisAligned(geometry, bounds)) {
    half.multiply(scale);
    return RAPIER.ColliderDesc.cuboid(half.x, half.y, half.z);
  }
  if (geometry.type === 'SphereGeometry' && round && Math.abs(scale.x - scale.y) < EPSILON) {
    const { radius, phiLength, thetaLength } = (geometry as SphereGeometry).parameters;
    const full = phiLength >= Math.PI * 2 - EPSILON && thetaLength >= Math.PI - EPSILON;
    return full ? RAPIER.ColliderDesc.ball(radius * scale.x) : null;
  }
  if (geometry.type === 'CylinderGeometry' && round) {
    const { radiusTop, radiusBottom, height, thetaLength } = (geometry as CylinderGeometry).parameters;
    // A height mismatch means the geometry was rotated off the Y axis.
    const upright = Math.abs(half.y * 2 - height) < EPSILON;
    const full = thetaLength >= Math.PI * 2 - EPSILON;
    return upright && full && radiusTop === radiusBottom
      ? RAPIER.ColliderDesc.cylinder((height / 2) * scale.y, radiusTop * scale.x)
      : null;
  }
  return null;
}

function isAxisAligned(geometry: BufferGeometry, bounds: Box3): boolean {
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    for (let axis = 0; axis < 3; axis++) {
      const value = position.getComponent(i, axis);
      const toMin = Math.abs(value - bounds.min.getComponent(axis));
      const toMax = Math.abs(value - bounds.max.getComponent(axis));
      if (Math.min(toMin, toMax) > EPSILON) return false;
    }
  }
  return true;
}

function hull(points: Float32Array, name: string): RAPIER.ColliderDesc {
  const desc = RAPIER.ColliderDesc.convexHull(points);
  if (!desc) throw new Error(hullError(name));
  return desc;
}

export function hullError(name: string): string {
  return `bake: cannot build a convex hull for "${name}": all its vertices lie on one point or one line`;
}
