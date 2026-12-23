import { AmbientLight } from 'three';
import { describe, expect, test } from 'vitest';
import type { TimeRange } from '../src/core/types.ts';
import { box, issuesOf, testScene } from './helpers/scene.ts';

/** A cube that is out of frame during the second half, frames 30..60. */
function leaving(subject: boolean | TimeRange) {
  const t = testScene();
  const cube = t.add(box('cube', [0.5, 0.5, 0.5], [0, 0.25, 0]), 'dynamic', { subject });
  return t.bake((k) => { cube.position.x = k >= 30 ? 20 : 0; });
}

describe('subject for a time range', () => {
  test('ignores the object after it stops being a subject', async () => {
    expect(await issuesOf(leaving({ to: 0.9 }), 'offscreen')).toEqual([]);
  });

  test('reports only the part inside the range', async () => {
    const issues = await issuesOf(leaving({ from: 1.5, to: 1.8 }), 'offscreen');
    expect(issues.map((i) => [i.start, i.end])).toEqual([[1.5, 1.8]]);
  });

  test('checks lighting only inside the range', async () => {
    const t = testScene({ lights: false });
    t.scene.add(new AmbientLight(0xffffff, 0.04));
    t.add(box('cube', [0.5, 0.5, 0.5], [0, 0.25, 0]), 'dynamic', { subject: { from: 1 } });
    const issues = await issuesOf(t.bake(), 'lighting');
    expect(issues.map((i) => [i.start, i.end])).toEqual([[1, 2]]);
  });

  test('counts for penetration at any time', async () => {
    const t = testScene();
    t.add(box('statue', [1, 1, 1], [0, 0.5, 0]), undefined, { subject: { from: 1.9 } });
    t.add(box('crate', [1, 1, 1], [0.8, 0.5, 0]), 'dynamic');
    expect((await issuesOf(t.bake(), 'penetration'))[0]).toMatchObject({ start: 0, end: 2 });
  });
});

describe('advice for offscreen', () => {
  test('gives camera advice and the world position for a dynamic body', async () => {
    const issues = await issuesOf(leaving(true), 'offscreen');
    expect(issues[0]?.fix).toMatch(/turn the camera right by ≈\d+°.*cube is at \(20\.00, 0\.25, 0\.00\)/);
    expect(issues[0]?.fix).not.toContain('move cube');
  });

  test('offers to move an object that physics does not place', async () => {
    const t = testScene({ floor: false });
    t.add(box('sign', [0.5, 0.5, 0.5], [20, 0.5, 0]), undefined, { subject: true, allow: ['floating'] });
    expect((await issuesOf(t.bake(undefined), 'offscreen'))[0]?.fix).toMatch(/^move sign \d+\.\d\d m left/);
  });

  test('sizes the camera advice for the furthest moment, not the first', async () => {
    const t = testScene();
    const cube = t.add(box('cube', [0.5, 0.5, 0.5], [0, 0.25, 0]), 'dynamic', { subject: true });
    const issues = await issuesOf(t.bake((k) => { cube.position.x = k < 15 ? 0 : k / 3; }), 'offscreen');
    expect(issues[0]?.fix).toContain('at 2.00 s cube is at (20.00, 0.25, 0.00)');
  });
});
