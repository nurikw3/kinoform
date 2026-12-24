import type { CameraFix, LintIssue, LintReport } from '../core/types.ts';
import { counted } from './format.ts';

/** Seconds of the original action shown before the repaired moment. */
const LEAD_IN = 1;

const isSame = (a: LintIssue, b: LintIssue) =>
  a.rule === b.rule && a.objects.join() === b.objects.join() && a.start <= b.end && b.start <= a.end;

export function fixedIssues(before: LintReport, after: LintReport): LintIssue[] {
  return before.issues.filter((issue) => !after.issues.some((other) => isSame(issue, other)));
}

export interface FixSummary {
  title: string;
  /** Messages of the errors that stay: the camera cannot fix them. */
  rest: string[];
}

export function fixSummary({ before, after }: Pick<CameraFix, 'before' | 'after'>): FixSummary {
  const errorsOf = (report: LintReport) => report.issues.filter((issue) => issue.severity === 'error');
  const left = errorsOf(after);
  return {
    title: `Camera fixed by Kinoform, ${counted(errorsOf(before).length, 'error')} → ${left.length}.`,
    rest: left.map((issue) => issue.message),
  };
}

/** Where playback restarts, and which frame stands in for it when motion is reduced. */
export function replayTimes(fixed: readonly LintIssue[]): { from: number; still: number } {
  const [first] = [...fixed].sort((a, b) => a.start - b.start);
  if (!first) return { from: 0, still: 0 };
  return { from: Math.max(0, first.start - LEAD_IN), still: (first.start + first.end) / 2 };
}
