import { describe, expect, test } from 'vitest';
import type { ObjectTag, RuleId } from '../src/core/types.ts';
import { box, issuesOf, testScene } from './helpers/scene.ts';

const during = (rule: RuleId): ObjectTag => ({ subject: true, allow: [{ rule, from: 0.5, to: 1.2 }] });
const spans = async (baked: Parameters<typeof issuesOf>[0], rule: RuleId) =>
  (await issuesOf(baked, rule)).map((issue) => [issue.start, issue.end]);

describe('timed allowances', () => {
  test('offscreen', async () => {
    const t = testScene();
    const cube = t.add(box('cube', [0.5, 0.5, 0.5], [0, 0.25, 0]), 'dynamic', during('offscreen'));
    expect(await spans(t.bake((k) => { cube.position.x = k >= 15 ? 20 : 0; }), 'offscreen')).toEqual([[1.3, 2]]);
  });

  test('floating', async () => {
    const t = testScene();
    t.add(box('sign', [0.5, 0.5, 0.5], [0, 1, 0]), undefined, during('floating'));
    expect(await spans(t.bake(), 'floating')).toEqual([[0, 0.4], [1.3, 2]]);
  });

  test('penetration', async () => {
    const t = testScene();
    t.add(box('a', [1, 1, 1], [0, 0.5, 0]), 'dynamic', during('penetration'));
    t.add(box('b', [1, 1, 1], [0.8, 0.5, 0]), 'dynamic');
    expect(await spans(t.bake(), 'penetration')).toEqual([[0, 0.4], [1.3, 2]]);
  });

  test('static is excused only by an allowance that covers the whole scene', async () => {
    const t = testScene();
    t.add(box('a', [1, 1, 1], [0, 0.5, 0]), 'dynamic', during('static'));
    expect(await issuesOf(t.bake(), 'static')).toHaveLength(1);
  });
});
