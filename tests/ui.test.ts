import { describe, expect, test } from 'vitest';
import type { LintIssue } from '../src/core/types.ts';
import { scenes } from '../src/scenes/index.ts';
import { subject, tone, verdict } from '../src/ui/format.ts';
import { PAIRS, pairFromSearch } from '../src/ui/pairs.ts';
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
