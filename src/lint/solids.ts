import { Ball, Cuboid, ConvexPolyhedron, Cylinder } from '@dimforge/rapier3d-compat';
import type { Shape } from '@dimforge/rapier3d-compat';
import { BackSide, Box3, Matrix4, Quaternion, Vector3 } from 'three';
import type { BufferGeometry, Mesh } from 'three';
import { placementsOf } from './instances.ts';
import { materialsOf, meshesOf } from './shared.ts';
import type { BakedScene } from '../core/types.ts';

const PLANE_HALF_THICKNESS = 1e-5;
const MIN_ROUND_SEGMENTS = 16;
const CONVEX_TOLERANCE = 1e-3;
/** Triangles × vertices above which a mesh is assumed concave rather than tested. */
const CONVEX_TEST_BUDGET = 5e6;
/** The widest gap any rule asks about. */
export const CONTACT_REACH = 0.02;
/** Matrix element change below which a mesh has not moved. */
const UNMOVED = 1e-6;

export interface Solid {
  mesh: Mesh;
  /** False when the hull overstates the volume: good enough as a support, not for overlaps. */
  convex: boolean;
  plane: boolean;
  shape: Shape;
  position: Vector3;
  rotation: Quaternion;
  bounds: Box3;
}

type Parameters = Record<string, number | boolean | undefined>;
type Kind = 'box' | 'ball' | 'cylinder' | 'plane' | 'hull' | 'concave';

const convexity = new WeakMap<BufferGeometry, boolean>();

function testConvex(geometry: BufferGeometry): boolean {
  const position = geometry.getAttribute('position');
  const index = geometry.getIndex();
  const corners = index ? index.count : position.count;
  if ((corners / 3) * position.count > CONVEX_TEST_BUDGET) return false;
  const points = Array.from({ length: position.count }, (_, i) => new Vector3().fromBufferAttribute(position, i));
  const limit = CONVEX_TOLERANCE * geometry.boundingBox!.getSize(new Vector3()).length();
  const edge = new Vector3();
  const normal = new Vector3();
  for (let i = 0; i < corners; i += 3) {
    const [a, b, c] = [0, 1, 2].map((j) => points[index ? index.getX(i + j) : i + j]!) as [Vector3, Vector3, Vector3];
    normal.subVectors(b, a).cross(edge.subVectors(c, a));
    if (normal.lengthSq() < 1e-20) continue;
    normal.normalize();
    const offset = normal.dot(a);
    let above = false;
    let below = false;
    for (const point of points) {
      const distance = normal.dot(point) - offset;
      above ||= distance > limit;
      below ||= distance < -limit;
      if (above && below) return false;
    }
  }
  return true;
}

/** Primitive parameters stop describing a geometry once it is rotated in place. */
function fits(geometry: BufferGeometry, size: Vector3, round: boolean): boolean {
  const box = geometry.boundingBox!;
  const actual = box.getSize(new Vector3());
  if (actual.distanceTo(size) > 0.02 * size.length()) return false;
  if (!round) return true;
  const position = geometry.getAttribute('position');
  const center = box.getCenter(new Vector3());
  const point = new Vector3();
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i).sub(center);
    if (Math.hypot(point.x, point.z) > (size.x / 2) * 1.01) return false;
  }
  return true;
}

function isFull(angle: number | boolean | undefined, full: number): boolean {
  return angle === undefined || (angle as number) >= full - 1e-3;
}

function kindOf(geometry: BufferGeometry, scale: Vector3): Kind {
  const p = (geometry as { parameters?: Parameters }).parameters ?? {};
  const n = (key: string): number => p[key] as number;
  const even = (a: number, b: number): boolean => Math.abs(a - b) <= 0.01 * Math.max(a, b);
  const [sx, sy, sz] = [Math.abs(scale.x), Math.abs(scale.y), Math.abs(scale.z)];
  if (geometry.type === 'PlaneGeometry') return 'plane';
  if (geometry.type === 'BoxGeometry' && fits(geometry, new Vector3(n('width'), n('height'), n('depth')), false)) {
    return 'box';
  }
  if (geometry.type === 'SphereGeometry') {
    if (!isFull(p.phiLength, Math.PI * 2) || !isFull(p.thetaLength, Math.PI)) return 'concave';
    if (n('widthSegments') >= MIN_ROUND_SEGMENTS && even(sx, sy) && even(sx, sz)) return 'ball';
  }
  if (geometry.type === 'CylinderGeometry' || geometry.type === 'ConeGeometry') {
    if (p.openEnded || !isFull(p.thetaLength, Math.PI * 2)) return 'concave';
    const d = 2 * n('radiusTop');
    if (n('radiusTop') === n('radiusBottom') && n('radialSegments') >= MIN_ROUND_SEGMENTS && even(sx, sz)
      && fits(geometry, new Vector3(d, n('height'), d), true)) return 'cylinder';
  }
  let convex = convexity.get(geometry);
  if (convex === undefined) convexity.set(geometry, (convex = testConvex(geometry)));
  return convex ? 'hull' : 'concave';
}

/** Shape in world units, centred on the geometry's bounding box centre. */
function shapeOf(geometry: BufferGeometry, kind: Kind, scale: Vector3): Shape | null {
  const box = geometry.boundingBox!;
  const half = box.getSize(new Vector3()).multiply(scale).multiplyScalar(0.5);
  const [x, y, z] = [Math.abs(half.x), Math.abs(half.y), Math.abs(half.z)];
  if (kind === 'box') return new Cuboid(x, y, z);
  if (kind === 'plane') {
    return new Cuboid(x || PLANE_HALF_THICKNESS, y || PLANE_HALF_THICKNESS, z || PLANE_HALF_THICKNESS);
  }
  const radius = (geometry as { parameters?: Parameters }).parameters?.radius as number;
  if (kind === 'ball') return new Ball(radius * Math.abs(scale.x));
  if (kind === 'cylinder') return new Cylinder(y, x);
  const position = geometry.getAttribute('position');
  const center = box.getCenter(new Vector3());
  const points = new Float32Array(position.count * 3);
  const point = new Vector3();
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i).sub(center).multiply(scale).toArray(points, i * 3);
  }
  return position.count >= 3 ? new ConvexPolyhedron(points, null) : null;
}

/** Returns a function that reads the current pose of every solid mesh in the scene. */
export function createSolidReader(baked: BakedScene, wanted: (mesh: Mesh) => boolean = () => true): () => Solid[] {
  // Inward facing shells (sky domes, room boxes) enclose everything and are not solids.
  const meshes = meshesOf(baked.scene).filter((mesh) => {
    const position = mesh.geometry.getAttribute('position');
    return position && position.count > 0 && wanted(mesh) && !materialsOf(mesh).every((m) => m.side === BackSide);
  });
  const cache = new Map<Mesh, Map<string, { kind: Kind; shape: Shape | null }>>();
  const scale = new Vector3();
  const poses = new Map<Mesh, { matrix: Matrix4; solid: Solid }[]>();

  const solidOf = (mesh: Mesh, world: Matrix4, i: number): Solid[] => {
    let known = poses.get(mesh);
    if (!known) poses.set(mesh, (known = []));
    const pose = known[i];
    if (pose && isUnmoved(pose.matrix, world)) return [pose.solid];
    const { geometry } = mesh;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const position = new Vector3();
    const rotation = new Quaternion();
    world.decompose(position, rotation, scale);
    const key = `${geometry.id}:${scale.x.toFixed(3)}:${scale.y.toFixed(3)}:${scale.z.toFixed(3)}`;
    let shapes = cache.get(mesh);
    if (!shapes) cache.set(mesh, (shapes = new Map()));
    let entry = shapes.get(key);
    if (!entry) {
      const kind = kindOf(geometry, scale);
      // A mesh that keeps changing size would otherwise hoard shapes.
      if (shapes.size > 64) shapes.clear();
      shapes.set(key, (entry = { kind, shape: shapeOf(geometry, kind, scale) }));
    }
    if (!entry.shape) return [];
    const center = geometry.boundingBox!.getCenter(new Vector3()).applyMatrix4(world);
    const bounds = new Box3().copy(geometry.boundingBox!).applyMatrix4(world);
    const solid: Solid = {
      mesh, shape: entry.shape, rotation, bounds, position: center,
      convex: entry.kind !== 'concave', plane: entry.kind === 'plane',
    };
    known[i] = { matrix: world.clone(), solid };
    return [solid];
  };

  // An unmoved mesh yields the very same Solid, so that contacts between resting things are computed once.
  return () => meshes.flatMap((mesh) => placementsOf(mesh).flatMap((world, i) => solidOf(mesh, world, i)));
}

function isUnmoved(a: Matrix4, b: Matrix4): boolean {
  return a.elements.every((value, i) => Math.abs(value - b.elements[i]!) <= UNMOVED);
}

export interface Contact {
  distance: number;
  normal: Vector3;
}

const contacts = new WeakMap<Solid, WeakMap<Solid, Contact | null>>();

/** Signed distance between two solids, or null when farther apart than CONTACT_REACH. */
export function contactOf(a: Solid, b: Solid): Contact | null {
  let known = contacts.get(a);
  if (!known) contacts.set(a, (known = new WeakMap()));
  let result = known.get(b);
  if (result === undefined) {
    const found = a.shape.contactShape(a.position, a.rotation, b.shape, b.position, b.rotation, CONTACT_REACH);
    result = found && { distance: found.distance, normal: new Vector3().copy(found.normal1) };
    known.set(b, result);
  }
  return result;
}
