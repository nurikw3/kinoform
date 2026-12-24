import type { LintIssue, RuleId } from '../core/types.ts';

export const RULE_LABELS: Record<RuleId, string> = {
  offscreen: 'Framing',
  occluded: 'Hidden',
  penetration: 'Overlap',
  floating: 'Support',
  lighting: 'Light',
  static: 'Motion',
};

export const seconds = (value: number) => value.toFixed(2);

export const span = ({ start, end }: LintIssue) => `${seconds(start)}–${seconds(end)} s`;

export const counted = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

/** An issue may name any number of objects, including none. */
export function subject({ objects, rule }: LintIssue): string {
  if (objects.length === 0) return RULE_LABELS[rule];
  // The second object of a hidden subject is what hides it, not another subject.
  if (objects.length === 1 || rule === 'occluded') return objects[0]!;
  return counted(objects.length, 'object');
}

export function verdict(issues: readonly LintIssue[]): string {
  const errors = issues.filter((issue) => issue.severity === 'error').length;
  const warnings = issues.length - errors;
  const parts: string[] = [];
  if (errors) parts.push(counted(errors, 'error'));
  if (warnings) parts.push(counted(warnings, 'warning'));
  return parts.join(', ') || 'no errors';
}

export function tone(issues: readonly LintIssue[]): 'clean' | 'warnings' | 'errors' {
  if (issues.some((issue) => issue.severity === 'error')) return 'errors';
  return issues.length ? 'warnings' : 'clean';
}

export const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export function showFailure(error: unknown): void {
  document.body.dataset.state = 'error';
  const reason = error instanceof Error ? error.message : String(error);
  byId('status').textContent = /webgl/i.test(reason)
    ? 'WebGL could not start, so the 3D scenes cannot be shown. Turn on hardware acceleration or open the page in another browser.'
    : `The scenes could not be loaded: ${reason}. Reload the page to try again.`;
}

export function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
