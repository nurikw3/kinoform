import { describe, expect, test } from 'vitest';
import { bake } from '../src/core/bake.ts';
import type { LintIssue, SceneDefinition } from '../src/core/types.ts';
import { lint } from '../src/lint/index.ts';

/** The fixtures are loose AI code: the computed path keeps tsc from type-checking them. */
async function errorsOf(name: string): Promise<LintIssue[]> {
  const module = (await import(`./fixtures/${name}.ts`)) as { default: SceneDefinition };
  const report = await lint(await bake(module.default));
  return report.issues.filter((issue) => issue.severity === 'error');
}

const rulesOf = (issues: readonly LintIssue[]): string[] => [...new Set(issues.map((issue) => issue.rule))];

describe('fixtures written without the linter in mind', () => {
  test.each(['planets', 'car', 'room', 'marble', 'robot', 'rocket', 'books'])('%s has no errors', async (name) => {
    expect(await errorsOf(name)).toEqual([]);
  }, 30_000);

  test.each(['cat', 'elevator', 'pool', 'drawbridge'])('%s is clean', async (name) => {
    const module = (await import(`./fixtures/${name}.ts`)) as { default: SceneDefinition };
    expect((await lint(await bake(module.default))).issues).toEqual([]);
  }, 30_000);

  test('stairs reports only the balls that lag behind the shot', async () => {
    const errors = await errorsOf('stairs');
    expect(rulesOf(errors)).toEqual(['offscreen']);
    expect(new Set(errors.flatMap((issue) => issue.objects)).size).toBeLessThanOrEqual(3);
  }, 30_000);

  test('table only loses the cup and the ball from the frame', async () => {
    const errors = await errorsOf('table');
    expect(rulesOf(errors)).toEqual(['offscreen']);
    expect(new Set(errors.flatMap((issue) => issue.objects))).toEqual(new Set(['cup', 'ball']));
  }, 30_000);

  test('bowling reports once that the camera overtakes the ball', async () => {
    const errors = await errorsOf('bowling');
    expect(errors.map(({ rule, objects }) => [rule, objects])).toEqual([['offscreen', ['ball']]]);
  }, 30_000);

  // The drone is tagged a subject for the whole scene and flies away at the end.
  test('drone is not blamed for the parcel it carries', async () => {
    expect((await errorsOf('drone')).map(({ rule, objects }) => [rule, objects])).toEqual([['offscreen', ['drone']]]);
  }, 30_000);

  test('tower only has subjects leaving the frame', async () => {
    expect(rulesOf(await errorsOf('tower'))).toEqual(['offscreen']);
  }, 30_000);
});
