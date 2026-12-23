import { Matrix4 } from 'three';
import type { InstancedMesh, Mesh } from 'three';

export function isInstanced(mesh: Mesh): mesh is InstancedMesh {
  return (mesh as InstancedMesh).isInstancedMesh === true;
}

/** Where the geometry is drawn in the world: once, or once per instance. Instances scaled to nothing are left out. */
export function placementsOf(mesh: Mesh): Matrix4[] {
  if (!isInstanced(mesh)) return [mesh.matrixWorld];
  const own = new Matrix4();
  return Array.from({ length: mesh.count }, (_, i) => {
    mesh.getMatrixAt(i, own);
    return new Matrix4().multiplyMatrices(mesh.matrixWorld, own);
  }).filter((matrix) => Math.abs(matrix.determinant()) > 1e-12);
}
