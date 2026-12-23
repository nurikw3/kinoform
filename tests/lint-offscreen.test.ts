import { describe, expect, test } from 'vitest';
import type { ObjectTag } from '../src/core/types.ts';
import { box, issuesOf, testScene } from './helpers/scene.ts';
import type { TestScene } from './helpers/scene.ts';

const HALF_WIDTH_AT_10 = 10 * Math.tan((25 * Math.PI) / 180);

function framed(x: number, y = 0, z = 0, tag: ObjectTag = { subject: true }): TestScene {
  const t = testScene({ floor: false });
  t.camera.position.set(0, 0, 10);
  t.camera.lookAt(0, 0, 0);
  t.add(box('drone', [1, 1, 0.01], [x, y, z]), undefined, { allow: ['floating'], ...tag });
  return t;
}

describe('offscreen', () => {
  test('reports a subject less than half visible, with the side and amount', async () => {
    const issues = await issuesOf(framed(HALF_WIDTH_AT_10 + 0.1).bake(), 'offscreen');
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ severity: 'error', objects: ['drone'], start: 0, end: 2 });
    expect(issues[0]?.value).toBeGreaterThan(0.5);
    expect(issues[0]?.message).toMatch(/drone is out of frame on the right.*%/);
  });

  test('stays silent when slightly more than half is visible', async () => {
    expect(await issuesOf(framed(HALF_WIDTH_AT_10 - 0.1).bake(), 'offscreen')).toEqual([]);
  });

  test('names the other sides', async () => {
    const sides = [[framed(-9), 'on the left'], [framed(0, 9), 'at the top'], [framed(0, -9), 'at the bottom'],
      [framed(0, 0, 20), 'behind the camera']] as const;
    for (const [t, side] of sides) {
      const issues = await issuesOf(t.bake(), 'offscreen');
      expect(issues[0]?.message).toContain(side);
    }
  });

  test('treats an invisible subject as fully outside', async () => {
    const t = framed(0);
    t.scene.getObjectByName('drone')!.visible = false;
    expect((await issuesOf(t.bake(), 'offscreen'))[0]?.value).toBe(1);
  });

  test('respects allow', async () => {
    const t = framed(9, 0, 0, { subject: true, allow: ['offscreen'] });
    expect(await issuesOf(t.bake(), 'offscreen')).toEqual([]);
  });

  test('merges neighbouring frames and tolerates a gap of one checked frame', async () => {
    const t = framed(0);
    const drone = t.scene.getObjectByName('drone')!;
    // Out on frames 15..30 except the checked frame 21, and again on 45..48.
    const baked = t.bake((k) => {
      drone.position.x = (k >= 15 && k <= 30 && k !== 21) || (k >= 45 && k <= 48) ? 9 : 0;
    });
    const issues = await issuesOf(baked, 'offscreen');
    expect(issues.map((i) => [i.start, i.end])).toEqual([[0.5, 1], [1.5, 1.6]]);
    expect(drone.position.x).toBe(0);
  });
});

describe('offscreen: falling past the floor', () => {
  function falling(path: (k: number) => [number, number]) {
    const t = testScene();
    const stone = t.add(box('stone', [0.5, 0.5, 0.5], [0, 0.25, 0]), 'dynamic', { subject: true });
    return t.bake((k) => stone.position.set(...path(k), 0));
  }

  test('keeps one issue when the camera overtakes an object', async () => {
    const t = framed(0, -3);
    const issues = await issuesOf(t.bake((k) => { t.camera.position.z = 10 - (8 * k) / 30; }), 'offscreen');
    expect(issues).toHaveLength(1);
    expect(issues[0]?.message).toContain('the camera overtakes drone');
    expect(issues[0]?.end).toBe(2);
  });

  test('blames the floor edge instead of the camera', async () => {
    const issues = await issuesOf(falling((k) => (k < 30 ? [0, 0.25] : [7, -5])), 'offscreen');
    expect(issues).toHaveLength(1);
    expect(issues[0]?.message).toContain('stone fell past the edge of floor');
    expect(issues[0]?.fix).toContain('make floor larger');
    expect(issues[0]?.fix).not.toMatch(/camera|velocity/);
  });

  test('keeps the camera advice while the object is still above the floor', async () => {
    const issues = await issuesOf(falling((k) => (k < 30 ? [0, 0.25] : [20, 0.25])), 'offscreen');
    expect(issues[0]?.fix).toContain('turn the camera right');
  });

  test('does not let a fallen object enlarge the camera shift for the others', async () => {
    const t = testScene();
    const [a, b] = ['a', 'b'].map((name) => t.add(box(name, [0.5, 0.5, 0.5], [0, 0.25, 0]), 'dynamic', { subject: true }));
    const issues = await issuesOf(t.bake((k) => {
      a!.position.set(k < 30 ? 0 : -8, 0.25, 0);
      b!.position.set(k < 30 ? 1 : -8, k < 30 ? 0.25 : -50, 0);
    }), 'offscreen');
    expect(issues.map((i) => i.objects)).toEqual([['a'], ['b']]);
    expect(issues[0]?.fix).toContain('turn the camera left');
  });
});
