import type { LintIssue, LintReport } from '../src/core/types.ts';

function block({ severity, rule, start, end, message, fix }: LintIssue): string {
  return `${severity.toUpperCase()} ${rule} ${start.toFixed(2)}–${end.toFixed(2)} s\n  ${message}\n  fix: ${fix}\n`;
}

/** The report as a person reads it in a terminal. */
export function format({ sceneId, ok, issues }: LintReport, story: readonly string[], note?: string): string {
  const errors = issues.filter((issue) => issue.severity === 'error').length;
  const summary = `${sceneId}: ${ok ? 'OK' : 'FAILED'}. Errors: ${errors}, warnings: ${issues.length - errors}\n`;
  const told = story.length ? `What happened:\n${story.map((line) => `  ${line}\n`).join('')}` : '';
  return issues.map(block).join('') + summary + (note ? `${note}\n` : '') + told;
}
