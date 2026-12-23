import { BackSide, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import type { Object3D, Scene } from 'three';
import type { Severity } from '../core/types.ts';

/** Metres the outline sticks out from the surface. */
const WIDTH = 0.022;

const material = (color: number) => new MeshBasicMaterial({ color, side: BackSide, fog: false });
const MATERIALS: Record<Severity, MeshBasicMaterial> = {
  error: material(0xf0240f),
  warning: material(0xf2a900),
};

/** Outlines the named objects. The returned function removes the outlines. */
export function highlight(scene: Scene, names: readonly string[], severity: Severity): () => void {
  const meshes: Mesh[] = [];
  for (const name of names) {
    scene.getObjectByName(name)?.traverse((child: Object3D) => {
      if (child instanceof Mesh) meshes.push(child);
    });
  }
  const size = new Vector3();
  const outlines = meshes.map((mesh) => {
    mesh.geometry.computeBoundingBox();
    mesh.geometry.boundingBox?.getSize(size);
    const outline = new Mesh(mesh.geometry, MATERIALS[severity]);
    const grow = (length: number) => 1 + (2 * WIDTH) / Math.max(length, WIDTH);
    outline.scale.set(grow(size.x), grow(size.y), grow(size.z));
    mesh.add(outline);
    return outline;
  });
  return () => outlines.forEach((outline) => outline.removeFromParent());
}
