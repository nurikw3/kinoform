import { Group, MeshStandardMaterial } from 'three';
import type { Mesh, Object3D, Vector3Tuple } from 'three';
import { describe, expect, test } from 'vitest';
import { box, issuesOf, testScene } from './helpers/scene.ts';

/** A train of 1 x 0.6 x 0.6 driving along X from -4 to 4, above a ground that is only scenery. */
function train(obstacle?: Mesh, drive?: (root: Object3D, k: number) => void) {
  const t = testScene({ floor: false });
  t.add(box('ground', [20, 0.2, 8], [0, -0.1, 0]));
  if (obstacle) t.add(obstacle);
  const root = new Group();
  root.name = 'train';
  root.add(box('body', [1, 0.6, 0.6], [0, 0.35, 0]));
  t.add(root, undefined, { subject: true, allow: ['floating', 'offscreen'] });
  const pose = (k: number) => (drive ? drive(root, k) : void (root.position.x = -4 + (8 * k) / 60));
  return { t, root, bake: () => t.bake(pose) };
}

const house = (size: Vector3Tuple = [1.5, 1.4, 0.8], z = 0) => box('house', size, [1, 0.7, z]);
const found = async (scene: ReturnType<typeof train>) => issuesOf(scene.bake(), 'penetration');

describe('penetration: moving subject against scenery', () => {
  test('reports a subject that drives through a house', async () => {
    const [issue, ...rest] = await found(train(house()));
    expect(rest).toEqual([]);
    expect(issue).toMatchObject({ severity: 'error', objects: ['train', 'house'] });
    expect(issue?.message).toMatch(/train goes 0\.\d\d m into house/);
  });

  test('reports a subject sunk into the ground', async () => {
    const scene = train(undefined, (root, k) => root.position.set(-4 + (8 * k) / 60, -0.35, 0));
    const [issue] = await found(scene);
    expect(issue?.message).toBe('train is sunk 0.30 m into ground');
  });

  test.each([
    ['the obstacle only grazes it', train(house([1.5, 1.4, 0.8], 0.62))],
    ['the obstacle is thin trim', train(box('rail', [20, 0.08, 0.08], [0, 0.3, 0]))],
    ['the obstacle is see-through', (() => {
      const glass = house();
      glass.material = new MeshStandardMaterial({ transparent: true, opacity: 0.4 });
      return train(glass);
    })()],
    ['the subject does not travel', train(house(), (root) => void (root.position.x = 1))],
  ])('stays silent when %s', async (_, scene) => {
    expect(await found(scene)).toEqual([]);
  });

  test('stays silent for scenery that moves or grows, such as smoke', async () => {
    const smoke = house();
    const scene = train(smoke, (root, k) => {
      root.position.x = -4 + (8 * k) / 60;
      smoke.scale.setScalar(1 + k / 100);
    });
    expect(await found(scene)).toEqual([]);
  });

  test('honours a timed allowance and still reports outside it', async () => {
    const scene = train(house());
    scene.t.tags.set(scene.root, { subject: true, allow: ['floating', { rule: 'penetration', to: 1.2 }] });
    const [issue] = await found(scene);
    expect(issue?.start).toBeGreaterThan(1.2);
  });
});
