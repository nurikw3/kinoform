import { describe, expect, test } from 'vitest';
import { correlation, extractCode, isUnchanged, kappa, paired, parseVerdict, scoreOf, screen, summarise } from '../bench/lib.ts';
import type { Cell, Condition, Verdict } from '../bench/lib.ts';

const verdict = (score: number, yes = true): Verdict => ({ event: yes, visible: yes, camera: yes, looks_right: yes, score, note: '' });

const cell = (condition: Condition, over: Partial<Cell> = {}): Cell => ({
  task: 't', model: 'm', condition, hash: 'h', rounds: 0, crashed: false, errors: 0, warnings: 0,
  verdicts: { a: verdict(6), b: verdict(8) }, ...over,
});

describe('parsing answers', () => {
  test('takes the longest fenced block with a default export', () => {
    const text = 'Plan:\n```ts\nconst a = 1;\n```\n```typescript\nimport * as THREE from "three";\nexport default { id: "x" };\n```\n';
    expect(extractCode(text)).toBe('import * as THREE from "three";\nexport default { id: "x" };\n');
  });

  test('accepts bare code and rejects prose', () => {
    expect(extractCode('export default {};')).toBe('export default {};\n');
    expect(extractCode('I wrote the file.')).toBeNull();
  });

  test('sees UNCHANGED only when no file came with it', () => {
    expect(isUnchanged('UNCHANGED')).toBe(true);
    expect(isUnchanged('```ts\n// UNCHANGED parts\nexport default {};\n```')).toBe(false);
  });

  test('holds back code that reaches outside the scene', () => {
    expect(screen("import * as THREE from 'three';\n// fetch() in a comment\nexport default {};")).toEqual([]);
    expect(screen("import { x } from 'node:fs';")).toContain('import "node:fs"');
    expect(screen('const p = process.env;')).not.toEqual([]);
    expect(screen("await import('fs');")).not.toEqual([]);
  });

  test('reads a verdict out of surrounding text and refuses a malformed one', () => {
    const line = '{"event":true,"visible":false,"camera":true,"looks_right":true,"score":5,"note":"gone"}';
    expect(parseVerdict(`Here:\n\`\`\`json\n${line}\n\`\`\``)).toMatchObject({ visible: false, score: 5 });
    expect(parseVerdict('{"event":true,"score":5}')).toBeNull();
    expect(parseVerdict(line.replace('5', '11'))).toBeNull();
  });
});

describe('scoring', () => {
  test('averages the judges and gives a crash zero', () => {
    expect(scoreOf(cell('A'))).toBe(7);
    expect(scoreOf(cell('A', { crashed: true, verdicts: {} }))).toBe(0);
  });

  test('counts yes only when every judge said yes', () => {
    const s = summarise([
      cell('A', { errors: 2 }),
      cell('A', { verdicts: { a: verdict(5), b: verdict(3, false) } }),
      cell('A', { crashed: true, verdicts: {} }),
    ]);
    expect(s).toMatchObject({ n: 3, errors: 2, crashes: 1, yes: { visible: 1 } });
    expect(s.score).toBeCloseTo((7 + 4 + 0) / 3);
    expect(s.scoreRan).toBeCloseTo(5.5);
  });

  test('pairs conditions on the same task and model', () => {
    const cells = [cell('B'), cell('C', { verdicts: { a: verdict(3) } }), cell('C', { model: 'other' })];
    expect(paired(cells, 'B', 'C')).toEqual({ n: 1, wins: 0, ties: 0, losses: 1, clearWins: 0, clearLosses: 1, meanDifference: -4 });
  });

  test('measures agreement beyond chance', () => {
    expect(kappa([[true, true], [false, false]])).toBe(1);
    expect(kappa([[true, true], [true, false], [false, true], [false, false]])).toBe(0);
    expect(kappa([[true, true]])).toBeNaN();
    expect(correlation([[1, 2], [2, 4], [3, 6]])).toBeCloseTo(1);
  });
});
