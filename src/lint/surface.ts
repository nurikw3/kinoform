import { BackSide, DoubleSide, Matrix3, Vector3 } from 'three';
import type { BufferGeometry, Mesh, Object3D } from 'three';
import { isVisible, materialsOf, meshesOf } from './shared.ts';

const SAMPLES = 96;

interface Triangles {
  corners: Vector3[];
  /** Running total of the areas, in local units. */
  areas: number[];
}

export interface SurfacePoint {
  position: Vector3;
  /** Outward; null for a surface seen from both sides. */
  normal: Vector3 | null;
}

const cache = new WeakMap<BufferGeometry, Triangles>();

function trianglesOf(geometry: BufferGeometry): Triangles {
  let found = cache.get(geometry);
  if (found) return found;
  const position = geometry.getAttribute('position');
  const index = geometry.getIndex();
  const count = index ? index.count : position.count;
  found = { corners: [], areas: [] };
  let total = 0;
  const edge = new Vector3();
  for (let i = 0; i + 2 < count; i += 3) {
    const [a, b, c] = [0, 1, 2].map((j) =>
      new Vector3().fromBufferAttribute(position, index ? index.getX(i + j) : i + j)) as [Vector3, Vector3, Vector3];
    const area = new Vector3().subVectors(b, a).cross(edge.subVectors(c, a)).length() / 2;
    if (!(area > 0)) continue;
    found.corners.push(a, b, c);
    found.areas.push((total += area));
  }
  cache.set(geometry, found);
  return found;
}

/** The first triangle whose running area reaches the target. */
function pick(areas: readonly number[], target: number): number {
  let low = 0;
  let high = areas.length - 1;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (areas[middle]! < target) low = middle + 1;
    else high = middle;
  }
  return low;
}

function areaScale(mesh: Mesh): number {
  const scale = mesh.getWorldScale(new Vector3());
  const [x, y, z] = [Math.abs(scale.x), Math.abs(scale.y), Math.abs(scale.z)];
  return (x * y + y * z + x * z) / 3;
}

function sampleMesh(mesh: Mesh, count: number): SurfacePoint[] {
  const { corners, areas } = trianglesOf(mesh.geometry);
  if (areas.length === 0) return [];
  const side = materialsOf(mesh)[0]!.side;
  const normals = new Matrix3().getNormalMatrix(mesh.matrixWorld);
  return Array.from({ length: count }, (_, i) => {
    const t = pick(areas, ((i + 0.5) / count) * areas.at(-1)!);
    const [a, b, c] = [corners[t * 3]!, corners[t * 3 + 1]!, corners[t * 3 + 2]!];
    // A low-discrepancy sequence spreads the points evenly inside the triangles.
    let u = (i * 0.7548776662) % 1;
    let v = (i * 0.5698402909) % 1;
    if (u + v > 1) [u, v] = [1 - u, 1 - v];
    const position = a.clone().multiplyScalar(1 - u - v).addScaledVector(b, u).addScaledVector(c, v)
      .applyMatrix4(mesh.matrixWorld);
    if (side === DoubleSide) return { position, normal: null };
    const normal = new Vector3().subVectors(b, a).cross(new Vector3().subVectors(c, a));
    normal.applyMatrix3(normals).normalize();
    return { position, normal: side === BackSide ? normal.negate() : normal };
  });
}

/** Points spread over the visible surface by area. Null when the surface cannot be read from the geometry. */
export function surfaceOf(object: Object3D): SurfacePoint[] | null {
  const meshes = meshesOf(object).filter((mesh) => isVisible(mesh) && mesh.geometry.getAttribute('position'));
  const isDeformed = (mesh: Mesh): boolean => 'isInstancedMesh' in mesh || 'isSkinnedMesh' in mesh;
  if (meshes.length === 0 || meshes.some(isDeformed)) return null;
  const areas = meshes.map((mesh) => (trianglesOf(mesh.geometry).areas.at(-1) ?? 0) * areaScale(mesh));
  const total = areas.reduce((sum, area) => sum + area, 0);
  if (!(total > 0)) return null;
  return meshes.flatMap((mesh, i) => sampleMesh(mesh, Math.round((areas[i]! / total) * SAMPLES)));
}
