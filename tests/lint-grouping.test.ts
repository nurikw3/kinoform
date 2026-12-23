import { AmbientLight } from 'three';
import { describe, expect, test } from 'vitest';
import { lint } from '../src/lint/index.ts';
import { box, issuesOf, testScene } from './helpers/scene.ts';

const cube = (name: string, x: number, y: number) => box(name, [0.5, 0.5, 0.5], [x, y, 0]);
const SUBJECT = { subject: true };

describe('fixed subjects and the ground', () => {
  test('checks a fixed subject hanging in the air', async () => {
    const t = testScene();
    t.add(cube('sign', 0, 0.55), 'fixed', SUBJECT);
    const issues = await issuesOf(t.bake(), 'floating');
    expect(issues.map((i) => [i.severity, i.objects])).toEqual([['error', ['sign']]]);
    expect(issues[0]?.value).toBeCloseTo(0.3, 3);
  });

  test('keeps a fixed shelf that is not a subject silent', async () => {
    const t = testScene();
    t.add(box('shelf', [1, 0.05, 0.3], [0, 1.5, 0]), 'fixed');
    expect(await issuesOf(t.bake(), 'floating')).toEqual([]);
  });

  test('keeps a large flat fixed subject as ground', async () => {
    const t = testScene({ floor: false });
    t.add(box('stage', [10, 0.2, 10], [0, -0.1, 0]), 'fixed', SUBJECT);
    t.add(cube('a', 0, 0.25), 'dynamic', SUBJECT);
    expect(await issuesOf(t.bake(), 'floating')).toEqual([]);
  });

  test('reports only the hanging body, not what rests or leans on it', async () => {
    const t = testScene();
    t.add(cube('root', 0, 1), 'fixed', SUBJECT);
    t.add(cube('rider', 0, 1.5), 'dynamic', SUBJECT);
    t.add(cube('neighbour', 0.5, 1), 'dynamic', SUBJECT);
    const issues = await issuesOf(t.bake(), 'floating');
    expect(issues.map((i) => i.objects)).toEqual([['root']]);
  });

  test('is not held up by a grounded dynamic body leaning on it', async () => {
    const t = testScene();
    t.add(cube('root', 0, 0.6), 'fixed', SUBJECT);
    t.add(cube('leaner', 0.5, 0.25), 'dynamic', SUBJECT);
    const issues = await issuesOf(t.bake(), 'floating');
    expect(issues.map((i) => i.objects)).toEqual([['root']]);
    expect(issues[0]?.message).toContain('above floor');
  });

  test('checks overlapping fixed bodies when one is a subject', async () => {
    const t = testScene();
    t.add(cube('statue', 0, 0.2), 'fixed', SUBJECT);
    expect(await issuesOf(t.bake(), 'penetration')).toHaveLength(1);
  });
});

describe('grouping', () => {
  const framed = (names: readonly string[]) => {
    const t = testScene();
    const objects = names.map((name, i) => t.add(cube(name, i - 1, 0.25), 'dynamic', SUBJECT));
    return { t, objects };
  };

  test('lists dark subjects in one issue', async () => {
    const t = testScene({ lights: false });
    t.scene.add(new AmbientLight(0xffffff, 0.04));
    ['a', 'b', 'c', 'd', 'e'].forEach((name, i) => t.add(cube(name, i - 2, 0.25), 'dynamic', SUBJECT));
    const issues = await issuesOf(t.bake(), 'lighting');
    expect(issues).toHaveLength(1);
    expect(issues[0]?.objects).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(issues[0]?.message).toContain('5 objects are barely lit: a, b, c and 2 more');
  });

  test('joins subjects leaving by one side, in order of exit, with a camera fix', async () => {
    const { t, objects } = framed(['a', 'b']);
    const baked = t.bake((k) => {
      objects[0]!.position.x = k >= 30 ? -20 : -1;
      objects[1]!.position.x = k >= 15 ? -20 : 0;
    });
    const issues = await issuesOf(baked, 'offscreen');
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ objects: ['b', 'a'], start: 0.5, end: 2 });
    expect(issues[0]?.message).toContain('2 objects leave the frame on the left: b, a');
    expect(issues[0]?.fix).toMatch(/camera left by ≈\d/);
  });

  test('keeps different sides apart', async () => {
    const { t, objects } = framed(['a', 'b']);
    const baked = t.bake((k) => {
      objects[0]!.position.x = k >= 15 ? -20 : -1;
      objects[1]!.position.x = k >= 15 ? 20 : 0;
    });
    const issues = await issuesOf(baked, 'offscreen');
    expect(issues.map((i) => i.objects)).toEqual([['a'], ['b']]);
    expect(issues[0]?.fix).toContain('turn the camera left');
  });

  test('merges a pair whose order swaps between frames', async () => {
    const t = testScene();
    const a = t.add(cube('a', 0, 0.25), 'dynamic');
    const b = t.add(cube('b', 0.45, 0.25), 'dynamic');
    const report = await lint(t.bake((k) => {
      // The smaller of the two is listed first, so changing sizes swaps the order.
      a.scale.z = k < 30 ? 1 : 1.2;
      b.scale.z = k < 30 ? 1.1 : 1;
    }));
    expect(report.issues).toHaveLength(1);
  });
});
