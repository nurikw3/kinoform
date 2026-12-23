import { BoxGeometry, InstancedMesh, Matrix4, MeshStandardMaterial } from 'three';
import { describe, expect, test } from 'vitest';
import { lint } from '../src/lint/index.ts';
import { box, issuesOf, issuesOfStill, testScene } from './helpers/scene.ts';
import type { Vector3Tuple } from 'three';

function instances(name: string, size: Vector3Tuple, at: readonly Vector3Tuple[]): InstancedMesh {
  const result = new InstancedMesh(new BoxGeometry(...size), new MeshStandardMaterial(), at.length);
  result.name = name;
  at.forEach((p, i) => result.setMatrixAt(i, new Matrix4().makeTranslation(...p)));
  return result;
}

describe('instanced meshes', () => {
  test('do not overlap what stands at the origin, away from every instance', async () => {
    const t = testScene();
    t.add(instances('posts', [1, 1, 1], [[-3, 0.5, 0], [3, 0.5, 0]]), undefined, { subject: true });
    t.add(box('crate', [1, 1, 1], [0, 0.5, 0]), 'dynamic');
    expect(await issuesOfStill(t.bake())).toEqual([]);
  });

  test('support what rests on an instance', async () => {
    const t = testScene();
    t.add(instances('steps', [1, 1, 1], [[-3, 0.5, 0], [2, 0.5, 0]]));
    t.add(box('crate', [0.5, 0.5, 0.5], [2, 1.25, 0]), undefined, { subject: true });
    expect(await issuesOf(t.bake(), 'floating')).toEqual([]);
  });

  test('are off screen when their instances are', async () => {
    const t = testScene();
    t.add(instances('birds', [0.5, 0.5, 0.5], [[30, 0.25, 0], [32, 0.25, 0]]), undefined, { subject: true });
    expect((await lint(t.bake())).issues.map((i) => i.rule)).toContain('offscreen');
  });
});
