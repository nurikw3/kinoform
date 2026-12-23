import { describe, expect, test } from 'vitest';
import { bake } from '../src/core/bake.ts';
import { lint } from '../src/lint/index.ts';
import { scenes } from '../src/scenes/index.ts';

const report = async (id: string) => lint(await bake(scenes[id]!));
const errorsOf = async (id: string) => (await report(id)).issues.filter((i) => i.severity === 'error');

describe('demo scenes', () => {
  test('cup-before has three problems', async () => {
    const { issues } = await report('cup-before');
    expect(issues.map((i) => i.rule)).toEqual(['offscreen', 'offscreen', 'offscreen']);
  });

  test('cup-after is free of errors and the cup really ends on the floor', async () => {
    const { issues, subjects } = await report('cup-after');
    expect(issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect(subjects.find((s) => s.name === 'cup')?.to[1]).toBeLessThan(0.1);
  });

  test('bowling-before: the camera overtakes the ball, and a single hidden pin is not news', async () => {
    const { issues } = await report('bowling-before');
    expect(issues.map((i) => [i.severity, i.rule])).toEqual([['error', 'offscreen']]);
    expect(issues[0]?.message).toContain('the camera overtakes ball');
  });

  test('bowling-after is free of errors and all ten pins tip', async () => {
    const { issues, subjects } = await report('bowling-after');
    expect(issues).toEqual([]);
    const pins = subjects.filter((s) => s.name.startsWith('pin'));
    expect(pins).toHaveLength(10);
    for (const pin of pins) expect(pin.tilt, pin.name).toBeGreaterThan(45);
  });

  test('tower-before has one problem, tower-after no errors', async () => {
    expect((await report('tower-before')).issues).toHaveLength(1);
    expect(await errorsOf('tower-after')).toEqual([]);
  }, 30_000);

  test('domino-fixed is clean', async () => {
    expect((await report('domino-fixed')).issues).toEqual([]);
  });

  test('domino-broken shows all four problems, one issue per cause', async () => {
    const { issues, ok } = await report('domino-broken');
    expect(ok).toBe(false);
    expect(issues).toHaveLength(4);
    expect(new Set(issues.map((i) => i.rule))).toEqual(new Set(['offscreen', 'penetration', 'floating', 'lighting']));
    const floating = issues.find((i) => i.rule === 'floating');
    expect(floating).toMatchObject({ severity: 'error', objects: ['domino_9'], start: 0, end: 5 });
    expect(floating?.value).toBeCloseTo(0.3, 2);
    expect(floating?.message).toContain('domino_9 floats 0.30 m above floor');
    for (const issue of issues) expect(issue.message).not.toContain('\n');
  });
});
