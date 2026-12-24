import {
  AmbientLight, BufferAttribute, BufferGeometry, Color, DirectionalLight, HemisphereLight, InstancedMesh, Matrix4,
  Mesh, MeshBasicMaterial, Object3D, PerspectiveCamera, PointLight, RectAreaLight, Scene, SpotLight, Texture,
} from 'three';
import type { Light, Material, MeshStandardMaterial } from 'three';
import type { BakedScene, ObjectTag } from '../core/types.ts';
import type { PageGeometry, PageLight, PageMaterial, PageNode, Recording, Track } from './recording.ts';

const LIGHTS: Record<string, () => Light> = {
  AmbientLight: () => new AmbientLight(), DirectionalLight: () => new DirectionalLight(),
  HemisphereLight: () => new HemisphereLight(), PointLight: () => new PointLight(), SpotLight: () => new SpotLight(),
  RectAreaLight: () => new RectAreaLight(),
};
/** Kinds whose real shape was not brought over: they are framed, never collided with or hidden behind. */
const APPROXIMATE = new Set(['skinned', 'batched']);

function geometryOf(data: PageGeometry): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(data.positions), 3));
  if (data.index) geometry.setIndex(data.index);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return Object.assign(geometry, { type: data.type, parameters: data.parameters });
}

function materialOf(data: PageMaterial): Material {
  const material = new MeshBasicMaterial();
  const { color, emissive, envMap, alphaMap, type, ...flags } = data;
  for (const [key, value] of Object.entries(flags)) {
    if (value !== undefined && value !== null) Object.assign(material, { [key]: value });
  }
  if (color) material.color.fromArray(color);
  return Object.assign(material, {
    // A reflecting material shows up without any light.
    type: envMap ? 'MeshBasicMaterial' : type,
    emissive: new Color().fromArray(emissive ?? [0, 0, 0]),
    emissiveIntensity: emissive ? (data.emissiveIntensity ?? 1) : 0,
    alphaMap: alphaMap ? new Texture() : null,
  });
}

function objectOf(node: PageNode, geometries: BufferGeometry[], materials: Material[], isRough: boolean): Object3D {
  if (node.light) return LIGHTS[node.type]?.() ?? Object.assign(new AmbientLight(), { type: node.type });
  if (node.geometry === undefined) {
    const flag = { line: 'isLine', points: 'isPoints', sprite: 'isSprite', object: '' }[node.kind as 'line'];
    return Object.assign(new Object3D(), flag ? { [flag]: true } : {});
  }
  const own = (node.materials ?? []).map((at) => materials[at]!);
  const approximate = isRough || APPROXIMATE.has(node.kind);
  const used = (own.length ? own : [new MeshBasicMaterial()]).map((material) => {
    if (!approximate) return material;
    // clone() keeps only what a basic material has.
    const { type, emissive, emissiveIntensity } = material as MeshStandardMaterial;
    return Object.assign(material.clone(), { type, emissive, emissiveIntensity, transparent: true });
  });
  const material = used.length === 1 ? used[0]! : used;
  const geometry = geometries[node.geometry]!;
  if (node.instances) return new InstancedMesh(geometry, material, node.count!);
  return Object.assign(new Mesh(geometry, material), approximate ? { isSkinnedMesh: true } : {});
}

/** The value that holds on this frame: the last change at or before it. */
function at<T>(track: Track<T>, frame: number): T {
  let low = 0;
  let high = track.length - 1;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (track[middle]![0] <= frame) low = middle;
    else high = middle - 1;
  }
  return track[low]![1];
}

function poseLight(light: Light, data: PageLight): void {
  const { color, groundColor, target, ...numbers } = data;
  light.color.fromArray(color ?? [1, 1, 1]);
  if (groundColor) (light as HemisphereLight).groundColor.fromArray(groundColor);
  for (const [key, value] of Object.entries(numbers)) {
    if (Number.isFinite(value)) Object.assign(light, { [key]: value });
  }
  const aim = (light as DirectionalLight).target;
  if (target && aim) {
    aim.position.fromArray(target);
    aim.updateMatrixWorld(true);
  }
}

export function rebuild(recording: Recording, tags: ReadonlyMap<number, ObjectTag>, id: string): BakedScene {
  const geometries = recording.geometries.map(geometryOf);
  const materials = recording.materials.map(materialOf);
  const scene = new Scene();
  if (recording.environment) scene.environment = new Texture();
  const objects = recording.nodes.map((node, i) => {
    const rough = node.geometry !== undefined && Boolean(recording.geometries[node.geometry]!.simplified);
    const object = i === 0 ? scene : objectOf(node, geometries, materials, rough);
    object.name = node.name;
    Object.assign(object, { type: node.type });
    object.matrixAutoUpdate = false;
    return object;
  });
  recording.nodes.forEach((node, i) => void (i > 0 && objects[node.parent]!.add(objects[i]!)));

  const [, first] = recording.camera[0]!;
  const camera = new PerspectiveCamera(first.fov, first.aspect);
  const matrix = new Matrix4();
  const applyFrame = (index: number): void => {
    const frame = Math.min(recording.frames - 1, Math.max(0, Math.round(index) || 0));
    recording.nodes.forEach((node, i) => {
      const object = objects[i]!;
      object.matrix.fromArray(at(node.matrices, frame));
      object.matrix.decompose(object.position, object.quaternion, object.scale);
      object.visible = at(node.visible, frame) === true;
      if (node.light) poseLight(object as Light, at(node.light, frame));
      if (node.instances) {
        const values = at(node.instances, frame);
        const mesh = object as InstancedMesh;
        for (let j = 0; j < node.count!; j++) mesh.setMatrixAt(j, matrix.fromArray(values, j * 16));
        mesh.instanceMatrix.needsUpdate = true;
      }
    });
    scene.updateMatrixWorld(true);
    const view = at(recording.camera, frame);
    matrix.fromArray(view.matrix).decompose(camera.position, camera.quaternion, camera.scale);
    const { fov, aspect, near, far, zoom } = view;
    Object.assign(camera, { fov, aspect, near, far, zoom });
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
  };
  applyFrame(0);

  const duration = (recording.frames - 1) / recording.fps;
  const definition = { id, title: id, prompt: '', duration, fps: recording.fps, aspect: first.aspect, build: () => {} };
  return {
    definition, scene, camera, applyFrame, frameCount: recording.frames, bodies: new Map(),
    tags: new Map([...tags].map(([i, tag]) => [objects[i]!, tag])),
  };
}
