import type { LintIssue } from '../core/types.ts';
import { RULE_LABELS, element, span } from './format.ts';

export interface IssueList {
  update(time: number, selected: LintIssue | null): void;
}

export function createIssueList(
  list: HTMLElement,
  issues: readonly LintIssue[],
  isActive: (issue: LintIssue, time: number) => boolean,
  onPick: (issue: LintIssue) => void,
): IssueList {
  const buttons = new Map<LintIssue, HTMLButtonElement>();
  for (const issue of issues) {
    const button = element('button', `issue issue--${issue.severity}`);
    button.type = 'button';
    const kind = issue.severity === 'error' ? '● Error' : '▲ Warning';
    const meta = element('span', 'issue-meta');
    meta.append(
      element('span', 'issue-time', span(issue)),
      element('span', 'issue-rule', `${kind} · ${RULE_LABELS[issue.rule]}`),
    );
    const body = element('span', 'issue-body');
    body.append(
      element('span', 'issue-message', issue.message),
      element('span', 'issue-fix', `Fix: ${issue.fix}`),
    );
    button.append(meta, body);
    button.addEventListener('click', () => onPick(issue));
    buttons.set(issue, button);
    const item = element('li', '');
    item.append(button);
    list.append(item);
  }

  return {
    update(time, selected) {
      for (const [issue, button] of buttons) {
        button.classList.toggle('is-active', isActive(issue, time));
        button.setAttribute('aria-pressed', String(issue === selected));
      }
    },
  };
}
