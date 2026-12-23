import {
  AmbientLight, BoxGeometry, DirectionalLight, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene,
} from 'three';
import type { BufferGeometry, Object3D, Vector3Tuple } from 'three';
import type { BakedScene, BodyOptions, LintIssue, ObjectTag, RuleId } from '../../src/core/types.ts';
import { lint } from '../../src/lint/index.ts';

export interface TestScene {
  add: (object: Object3D, body?: BodyOptions['type'] | BodyOptions, tag?: ObjectTag) => Object3D;
  scene: Scene;
  camera: PerspectiveCamera;
  bodies: Map<Object3D, BodyOptions>;
  tags: Map<Object3D, ObjectTag>;
  bake: (pose?: (frame: number) => void, duration?: number) => BakedScene;
}

export function mesh(name: string, geometry: BufferGeometry, position: Vector3Tuple = [0, 0, 0]): Mesh {
  const result = new Mesh(geometry, new MeshStandardMaterial());
  result.name = name;
  result.position.set(...position);
  return result;
}

export function box(name: string, size: Vector3Tuple, position: Vector3Tuple): Mesh {
  return mesh(name, new BoxGeometry(...size), position);
}

export function testScene(options: { floor?: boolean; lights?: boolean } = {}): TestScene {
  const scene = new Scene();
  const camera = new PerspectiveCamera(50, 1, 0.1, 100);
  camera.position.set(0, 3, 9);
  camera.lookAt(0, 0.5, 0);
  const bodies = new Map<Object3D, BodyOptions>();
  const tags = new Map<Object3D, ObjectTag>();
  const add: TestScene['add'] = (object, body, tag) => {
    scene.add(object);
    if (body) bodies.set(object, typeof body === 'string' ? { type: body } : body);
    if (tag) tags.set(object, tag);
    return object;
  };
  if (options.lights !== false) {
    const sun = new DirectionalLight(0xffffff, 2);
    sun.position.set(3, 5, 4);
    scene.add(new AmbientLight(0xffffff, 0.5), sun);
  }
  if (options.floor !== false) add(box('floor', [10, 0.2, 10], [0, -0.1, 0]), 'fixed');
  const bake: TestScene['bake'] = (pose, duration = 2) => {
    const fps = 30;
    const applyFrame = (index: number): void => {
      pose?.(index);
      scene.updateMatrixWorld(true);
      camera.updateMatrixWorld(true);
    };
    applyFrame(0);
    return {
      definition: { id: 'test', title: 'test', prompt: '', duration, fps, aspect: 1, build: () => {} },
      scene, camera, bodies, tags, applyFrame,
      frameCount: Math.round(duration * fps) + 1,
    };
  };
  return { add, scene, camera, bodies, tags, bake };
}

export async function issuesOf(baked: BakedScene, rule: RuleId): Promise<LintIssue[]> {
  return (await lint(baked)).issues.filter((issue) => issue.rule === rule);
}

/** For test scenes that stand still on purpose: everything except the complaint about that. */
export async function issuesOfStill(baked: BakedScene): Promise<LintIssue[]> {
  return (await lint(baked)).issues.filter((issue) => issue.rule !== 'static');
}
