import { describe, expect, test } from 'vitest';
import { bake } from '../src/core/bake.ts';
import type { CameraKey, LintIssue, LintReport } from '../src/core/types.ts';
import { withCamera } from '../src/camera/path.ts';
import { scenes } from '../src/scenes/index.ts';
import { subject, tone, verdict } from '../src/ui/format.ts';
import { fixedIssues, fixSummary, replayTimes } from '../src/ui/outcome.ts';
import { PAIRS, addressOf, pairFromSearch, wantsFixed } from '../src/ui/pairs.ts';
import { withKeys } from '../src/ui/refit.ts';
import type { Pair } from '../src/ui/pairs.ts';

const issue = (severity: LintIssue['severity'], objects: string[] = []): LintIssue =>
  ({ rule: 'static', severity, objects, start: 0, end: 1, value: 0, message: '', fix: '' });

const pair = (id: string): Pair => ({ id, before: id, after: id, beforeLabel: id, afterLabel: id });

describe('pairs', () => {
  test('every pair points at scenes in the registry and has a unique id', () => {
    for (const { before, after } of PAIRS) {
      expect(Object.keys(scenes)).toEqual(expect.arrayContaining([before, after]));
    }
    expect(new Set(PAIRS.map((entry) => entry.id)).size).toBe(PAIRS.length);
  });

  test.each([
    ['?scene=b', 'b'],
    ['?scene=nope', 'a'],
    ['?scene=', 'a'],
    ['', 'a'],
  ])('reads %s from the address', (search, expected) => {
    expect(pairFromSearch(search, [pair('a'), pair('b')]).id).toBe(expected);
  });
});

describe('report wording', () => {
  test('counts errors and warnings in English', () => {
    expect(verdict([])).toBe('no errors');
    expect(verdict([issue('error')])).toBe('1 error');
    expect(verdict([issue('error'), issue('error'), issue('warning')])).toBe('2 errors, 1 warning');
  });

  test('names what an issue is about', () => {
    expect(subject(issue('error'))).toBe('Motion');
    expect(subject(issue('error', ['cup']))).toBe('cup');
    expect(subject(issue('error', ['cup', 'ball']))).toBe('2 objects');
  });

  test('labels a hidden object by its name, not by the pair with what hides it', () => {
    expect(subject({ ...issue('warning', ['cup', 'box']), rule: 'occluded' })).toBe('cup');
  });

  test('is only clean without errors and warnings', () => {
    expect(tone([])).toBe('clean');
    expect(tone([issue('warning')])).toBe('warnings');
    expect(tone([issue('warning'), issue('error')])).toBe('errors');
  });
});

describe('address of the repaired state', () => {
  test('asks for the computed camera only by camera=fixed', () => {
    expect(wantsFixed('?scene=tower&camera=fixed')).toBe(true);
    expect(wantsFixed('?scene=tower')).toBe(false);
    expect(wantsFixed('?camera=author')).toBe(false);
  });

  test('adds and removes the camera without losing the scene or other parameters', () => {
    expect(addressOf('?scene=tower&x=1', true)).toBe('?scene=tower&x=1&camera=fixed');
    expect(addressOf('?camera=fixed', false)).toBe('?');
  });
});

describe('outcome of the computed camera', () => {
  const report = (...issues: LintIssue[]): LintReport =>
    ({ sceneId: 's', ok: !issues.some((entry) => entry.severity === 'error'), issues, subjects: [] });
  const found = (rule: LintIssue['rule'], start: number, end: number, message = ''): LintIssue =>
    ({ ...issue('error', ['ball']), rule, start, end, message });

  test('counts as fixed what no longer overlaps a finding of the same rule about the same objects', () => {
    const early = found('offscreen', 1, 2);
    const late = found('offscreen', 5, 7);
    expect(fixedIssues(report(early, late), report(found('offscreen', 5.5, 7)))).toEqual([early]);
    expect(fixedIssues(report(early), report(found('occluded', 1, 2)))).toEqual([early]);
    expect(fixedIssues(report(early), report(early))).toEqual([]);
  });

  test('states the error count before and after', () => {
    const fixed = fixSummary({ before: report(found('offscreen', 1, 2)), after: report() });
    expect(fixed).toEqual({ title: 'Camera fixed by Kinoform, 1 error → 0.', rest: [] });
  });

  test('says which errors the camera cannot fix', () => {
    const fall = found('offscreen', 5, 7, 'ball fell past the edge of floor');
    const summary = fixSummary({ before: report(found('offscreen', 1, 2), fall), after: report(fall) });
    expect(summary).toEqual({ title: 'Camera fixed by Kinoform, 2 errors → 1.', rest: ['ball fell past the edge of floor'] });
  });

  test('replays from a second before the first fixed mistake, and rests inside it', () => {
    const fixed = [found('offscreen', 4, 6), found('occluded', 2.5, 3.5)];
    expect(replayTimes(fixed)).toEqual({ from: 1.5, still: 3 });
    expect(replayTimes([found('offscreen', 0.4, 1)]).from).toBe(0);
    expect(replayTimes([])).toEqual({ from: 0, still: 0 });
  });
});

describe('computed camera over the baked scene', () => {
  const keys: CameraKey[] = [
    { time: 0, position: [0, 2, 5], target: [0, 0, 0], fov: 33 },
    { time: 2, position: [3, 2, 4], target: [1, 0, 0], fov: 55 },
  ];

  test('shows the same pictures as baking the repaired scene, and leaves the physics alone', async () => {
    const definition = scenes['tower-before']!;
    const baked = await bake(definition);
    const rebaked = await bake(withCamera(definition, keys));
    const fixed = withKeys(baked, keys);
    for (const frame of [0, 17, 60, baked.frameCount - 1]) {
      fixed.applyFrame(frame);
      rebaked.applyFrame(frame);
      expect(fixed.camera.position.toArray()).toEqual(rebaked.camera.position.toArray());
      expect(fixed.camera.quaternion.toArray()).toEqual(rebaked.camera.quaternion.toArray());
      expect(fixed.camera.fov).toBe(rebaked.camera.fov);
      expect(fixed.camera.projectionMatrix.toArray()).toEqual(rebaked.camera.projectionMatrix.toArray());
    }
    expect(fixed.scene).toBe(baked.scene);
    baked.applyFrame(0);
    expect(baked.camera.fov).not.toBe(33);
  });
});
