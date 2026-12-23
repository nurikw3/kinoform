import { Group } from 'three';
import { describe, expect, test } from 'vitest';
import { happened } from '../cli/happened.ts';
import { lint } from '../src/lint/index.ts';
import { box, testScene } from './helpers/scene.ts';

const cube = (name: string, x = 0) => box(name, [0.5, 0.5, 0.5], [x, 0.25, 0]);

async function told(t: ReturnType<typeof testScene>, pose?: (k: number) => void) {
  const baked = t.bake(pose);
  const { subjects } = await lint(baked);
  return { subjects, lines: happened(subjects, baked) };
}

describe('subject summaries', () => {
  test('gives start, end, tilt and time in frame, in tag order', async () => {
    const t = testScene();
    const b = t.add(cube('b'), 'dynamic', { subject: true });
    t.add(cube('a', 1), 'dynamic', { subject: true });
    t.add(cube('scenery', -1));
    const { subjects } = await told(t, (k) => {
      b.position.x = k >= 30 ? 20 : 0;
      b.rotation.z = k >= 30 ? Math.PI / 2 : 0;
    });
    expect(subjects.map((s) => s.name)).toEqual(['b', 'a']);
    expect(subjects[0]).toMatchObject({ from: [0, 0.25, 0], to: [20, 0.25, 0] });
    expect(subjects[0]?.tilt).toBeCloseTo(90, 3);
    expect(subjects[0]?.inFrame).toBeCloseTo(10 / 21, 3);
  });

  test('counts time in frame only inside the range', async () => {
    const t = testScene();
    const a = t.add(cube('a'), 'dynamic', { subject: { to: 0.9 } });
    const { subjects } = await told(t, (k) => { a.position.x = k >= 30 ? 20 : 0; });
    expect(subjects[0]?.inFrame).toBe(1);
  });
});

describe('what happened', () => {
  test('says what moved and what did not', async () => {
    const t = testScene();
    const a = t.add(cube('cup'), 'dynamic', { subject: true });
    t.add(cube('saucer', 1), 'dynamic', { subject: true });
    const { lines } = await told(t, (k) => { a.position.x = -k / 60; });
    expect(lines[0]).toBe('cup ended 1.00 m from its start, (0.00, 0.25, 0.00) → (-1.00, 0.25, 0.00), in frame 100% of the time');
    expect(lines[1]).toBe('saucer did not move');
    expect(lines.at(-1)).toContain('Compare this with the request');
  });

  test('does not claim that an object which came back never moved', async () => {
    const t = testScene();
    const a = t.add(cube('cup'), 'dynamic', { subject: true });
    const { lines } = await told(t, (k) => { a.position.x = k === 60 ? 0 : k / 60; });
    expect(lines[0]).toBe('cup moved and returned to its start');
  });

  test('tells about a crowd in one line', async () => {
    const t = testScene();
    const cubes = Array.from({ length: 8 }, (_, i) => t.add(cube(`cube-${i}`, (i - 4) / 2), 'dynamic', { subject: true }));
    const { lines } = await told(t, (k) => { cubes[0]!.position.y = 0.25 + k / 60; });
    expect(lines[0]).toBe('8 "cube" objects: 1 ended away from its start (up to 1.00 m), 0 tipped over 45°, in frame 100% of the time on average');
  });

  test('stays short with many different subjects', async () => {
    const t = testScene();
    const names = [...Array.from({ length: 40 }, (_, i) => `cube-${i}`), 'ball', 'roof', 'a', 'b', 'c', 'd', 'e'];
    names.forEach((name, i) => t.add(cube(name, (i % 9) - 4), 'dynamic', { subject: true }));
    const { lines } = await told(t);
    expect(lines.length).toBeLessThanOrEqual(7);
    expect(lines.at(-2)).toMatch(/\d+ more subjects left out; --json has them all/);
  });
});

describe('parts and still subjects', () => {
  const arm = () => {
    const t = testScene();
    const root = new Group();
    root.name = 'arm';
    const joint = cube('joint');
    root.add(joint);
    t.add(root, undefined, { subject: true, allow: ['floating'] });
    return { t, joint };
  };

  test('says that the parts of a standing subject moved', async () => {
    const { t, joint } = arm();
    const { subjects, lines } = await told(t, (k) => { joint.rotation.z = k / 60; });
    expect(subjects[0]?.partsMoved).toBe(true);
    expect(lines[0]).toBe('arm stayed in place, its parts moved');
  });

  test('does not count a root that carries its parts along', async () => {
    const { t, joint } = arm();
    const { subjects } = await told(t, (k) => { joint.parent!.position.x = k / 60; });
    expect(subjects[0]?.partsMoved).toBe(false);
  });

  test('puts still subjects last, on one line', async () => {
    const t = testScene();
    t.add(cube('wall', -1), 'dynamic', { subject: true });
    t.add(cube('shelf', 1), 'dynamic', { subject: true });
    const a = t.add(cube('book'), 'dynamic', { subject: true });
    const { lines } = await told(t, (k) => { a.position.y = 0.25 + k / 60; });
    expect(lines[0]).toMatch(/^book ended \d/);
    expect(lines[1]).toBe('wall, shelf did not move');
  });
});
