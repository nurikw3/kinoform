import { Group, PlaneGeometry, SphereGeometry, BackSide } from 'three';
import { describe, expect, test } from 'vitest';
import { box, issuesOf, issuesOfStill, mesh, testScene } from './helpers/scene.ts';
import { lint } from '../src/lint/index.ts';

const cube = (name: string, x: number, y: number) => box(name, [0.5, 0.5, 0.5], [x, y, 0]);

describe('floating error', () => {
  test('reports a still object with the gap to the surface below', async () => {
    const t = testScene();
    t.add(cube('domino_3', 0, 0.55), undefined, { subject: true });
    const issues = await issuesOf(t.bake(), 'floating');
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ severity: 'error', objects: ['domino_3'], start: 0, end: 2 });
    expect(issues[0]?.value).toBeCloseTo(0.3, 3);
    expect(issues[0]?.message).toContain('domino_3 floats 0.30 m above floor');
    expect(issues[0]?.fix).toContain('lower domino_3 by 0.30 m along Y');
  });

  test('stays silent for a 1.5 cm gap', async () => {
    const t = testScene();
    t.add(cube('a', 0, 0.265), undefined, { subject: true });
    expect(await issuesOf(t.bake(), 'floating')).toEqual([]);
  });

  test('needs 0.5 s of stillness', async () => {
    for (const [stillFrames, expected] of [[12, 0], [18, 1]] as const) {
      const t = testScene();
      const a = cube('a', 0, 2);
      t.add(a, undefined, {});
      const baked = t.bake((k) => { a.position.x = Math.max(0, k - 30) * 0.05 + Math.max(0, 30 - stillFrames - k) * 0.05; });
      expect(await issuesOf(baked, 'floating')).toHaveLength(expected);
    }
  });

  test('two objects touching in mid-air are both floating', async () => {
    const t = testScene();
    t.add(cube('a', 0, 2), undefined, {});
    t.add(cube('b', 0.5, 2), undefined, {});
    const issues = await issuesOf(t.bake(), 'floating');
    expect(issues.map((i) => i.objects[0]).sort()).toEqual(['a', 'b']);
  });

  test('accepts a stack of resting boxes', async () => {
    const t = testScene();
    ['a', 'b', 'c'].forEach((name, i) => t.add(cube(name, 0, 0.249 + i * 0.499), 'dynamic'));
    expect(await issuesOfStill(t.bake())).toEqual([]);
  });

  test('accepts a shelf on a wall with a vase on it', async () => {
    const t = testScene();
    t.add(box('wall', [4, 3, 0.2], [0, 1.5, -1]));
    t.add(box('shelf', [1, 0.05, 0.3], [0, 1.5, -0.75]), undefined, {});
    t.add(box('vase', [0.1, 0.2, 0.1], [0, 1.625, -0.75]), undefined, { subject: true });
    expect(await issuesOf(t.bake(), 'floating')).toEqual([]);
  });

  test('accepts a box resting on a tilted ramp', async () => {
    const t = testScene();
    const angle = 0.35;
    const ramp = box('ramp', [3, 0.2, 1], [0, 0.8, 0]);
    ramp.rotation.z = angle;
    t.add(ramp, 'fixed');
    const block = cube('block', -Math.sin(angle) * 0.35, 0.8 + Math.cos(angle) * 0.35);
    block.rotation.z = angle;
    t.add(block, 'dynamic', { subject: true });
    expect(await issuesOfStill(t.bake())).toEqual([]);
  });

  test('accepts a moving orbiting drone', async () => {
    const t = testScene();
    const drone = cube('drone', 2, 2);
    t.add(drone, undefined, { subject: true });
    const baked = t.bake((k) => { drone.position.set(2 * Math.cos(k / 20), 2, 2 * Math.sin(k / 20)); });
    expect(await issuesOf(baked, 'floating')).toEqual([]);
  });

  test('respects allow', async () => {
    const t = testScene();
    t.add(cube('drone', 0, 2), 'dynamic', { allow: ['floating'] });
    expect(await issuesOf(t.bake(), 'floating')).toEqual([]);
  });

  test('ignores untagged decoration', async () => {
    const t = testScene();
    t.add(cube('cloud', 0, 3));
    expect(await issuesOf(t.bake(), 'floating')).toEqual([]);
  });

  test('reports nothing without a ground', async () => {
    const t = testScene({ floor: false });
    t.add(cube('a', -2, 2), undefined, {});
    t.add(cube('b', 2, 3), 'dynamic');
    expect(await issuesOf(t.bake(), 'floating')).toEqual([]);
  });

  test('takes a large flat mesh as ground and ignores a sky dome', async () => {
    const t = testScene({ floor: false });
    const ground = mesh('ground', new PlaneGeometry(10, 10));
    ground.rotation.x = -Math.PI / 2;
    t.add(ground);
    const sky = mesh('sky', new SphereGeometry(40));
    (sky.material as { side: number }).side = BackSide;
    t.add(sky);
    t.add(cube('a', 0, 1), undefined, {});
    const issues = await issuesOf(t.bake(), 'floating');
    expect(issues[0]?.message).toContain('a floats 0.75 m above ground');
  });

  test('treats a group body as one object', async () => {
    const t = testScene();
    const table = new Group();
    table.name = 'table';
    table.add(box('top', [1, 0.1, 1], [0, 0.55, 0]), box('leg', [0.1, 0.5, 0.1], [0, 0.25, 0]));
    t.add(table, 'dynamic');
    expect(await issuesOf(t.bake(), 'floating')).toEqual([]);
  });
});

describe('floating warning', () => {
  const falling = (velocity?: [number, number, number]) => {
    const t = testScene();
    const a = cube('a', 0, 1);
    t.add(a, { type: 'dynamic', ...(velocity && { velocity }) });
    return t.bake((k) => { a.position.y = Math.max(0.25, 1 - 4.9 * (k / 30) ** 2); });
  };

  test('warns about a dynamic body that starts unsupported, without failing', async () => {
    const report = await lint(falling());
    expect(report.ok).toBe(true);
    expect(report.issues).toHaveLength(1);
    expect(report.issues[0]).toMatchObject({ severity: 'warning', objects: ['a'], start: 0, end: 0 });
    expect(report.issues[0]?.value).toBeCloseTo(0.75, 3);
  });

  test('stays silent with an initial velocity', async () => {
    expect(await issuesOf(falling([1, 0, 0]), 'floating')).toEqual([]);
  });
});
