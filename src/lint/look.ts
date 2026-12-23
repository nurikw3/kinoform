import type { BufferAttribute, InstancedMesh, Material, Mesh, MeshStandardMaterial, Object3D, Scene, ShaderMaterial } from 'three';
import { materialsOf } from './shared.ts';

type Value = { toArray?: (target: number[]) => unknown; id?: number } | number | null | undefined;

/** Colours, vectors and numbers as plain numbers; textures by identity. */
function numbersOf(value: Value): number[] {
  if (typeof value === 'number') return [value];
  if (typeof value?.toArray === 'function') {
    const list: number[] = [];
    value.toArray(list);
    return list;
  }
  return typeof value?.id === 'number' ? [value.id] : [];
}

function materialLook(material: Material): number[] {
  const { color, emissive, emissiveIntensity, map } = material as MeshStandardMaterial;
  const uniforms = Object.values((material as ShaderMaterial).uniforms ?? {});
  return [
    material.id, material.opacity, Number(material.visible),
    ...[color, emissive, emissiveIntensity, map, map?.offset, map?.repeat].flatMap((value) => numbersOf(value as Value)),
    ...uniforms.flatMap((uniform) => numbersOf(uniform.value as Value)),
  ];
}

const sums = new WeakMap<BufferAttribute, { version: number; sum: number }>();

/** A fingerprint of the vertices, computed anew only when they were marked as changed. */
function vertexSum(attribute: BufferAttribute): number {
  const known = sums.get(attribute);
  if (known?.version === attribute.version) return known.sum;
  let sum = 0;
  const { array } = attribute;
  for (let i = 0; i < array.length; i++) sum += array[i]! * ((i % 97) + 1);
  sums.set(attribute, { version: attribute.version, sum });
  return sum;
}

/** What can change the picture of an object that stays where it is. */
export function lookOf(object: Object3D): number[] {
  const { isLight, color, intensity, groundColor } = object as unknown as {
    isLight?: boolean; color: Value; intensity: number; groundColor: Value;
  };
  if (isLight) return [...numbersOf(color), intensity, ...numbersOf(groundColor)];
  const mesh = object as Mesh;
  if (!mesh.material) return [];
  const position = mesh.geometry.getAttribute('position') as BufferAttribute | undefined;
  const vertices = position?.array ? [position.count, vertexSum(position)] : [];
  const { instanceMatrix } = mesh as InstancedMesh;
  const instances = instanceMatrix ? [(mesh as InstancedMesh).count, vertexSum(instanceMatrix)] : [];
  return [...materialsOf(mesh).flatMap(materialLook), ...vertices, ...instances];
}

export function surroundingsOf({ fog, background }: Scene): number[] {
  const { color, near, far, density } = (fog ?? {}) as { color?: Value; near?: number; far?: number; density?: number };
  return [color, near, far, density, background as Value].flatMap((value) => numbersOf(value as Value));
}
