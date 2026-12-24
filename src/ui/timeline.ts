import type { LintIssue, RuleId } from '../core/types.ts';
import { RULE_LABELS, element, seconds, span, subject } from './format.ts';

export interface Timeline {
  update(frame: number, time: number, selected: LintIssue | null): void;
}

interface Options {
  duration: number;
  fps: number;
  lastFrame: number;
  issues: readonly LintIssue[];
  /** Those among the issues that no longer happen. */
  fixed?: ReadonlySet<LintIssue>;
  isActive(issue: LintIssue, time: number): boolean;
  onScrub(frame: number): void;
  onPick(issue: LintIssue): void;
}

/** Share of the timeline a span needs to fit its label. */
const MIN_LABELLED = 0.15;

/** Puts overlapping issues of one rule on separate lanes. */
function lanes(issues: readonly LintIssue[]): LintIssue[][] {
  const result: LintIssue[][] = [];
  for (const issue of [...issues].sort((a, b) => a.start - b.start)) {
    const free = result.findIndex((lane) => lane.at(-1)!.end < issue.start);
    if (free < 0) result.push([issue]);
    else result[free] = [...result[free]!, issue];
  }
  return result;
}

/** Builds into a fresh element, so listeners of the previous scene go away with it. */
export function createTimeline(host: HTMLElement, options: Options): Timeline {
  const root = element('div', 'timeline');
  host.replaceChildren(root);
  const { duration, fps, lastFrame, issues } = options;
  const percent = (time: number) => `${(Math.min(time, duration) / duration) * 100}%`;
  const marks = new Map<LintIssue, HTMLButtonElement>();

  const range = element('input', 'scrubber');
  range.type = 'range';
  range.min = '0';
  range.max = String(lastFrame);
  range.step = '1';
  range.setAttribute('aria-label', 'Animation time');
  range.addEventListener('input', () => options.onScrub(Number(range.value)));

  const ticks = element('div', 'ticks');
  ticks.setAttribute('aria-hidden', 'true');
  // Long scenes would crowd the ruler on a phone.
  const every = Math.max(1, Math.ceil(duration / 8));
  for (let second = 0; second <= Math.floor(duration); second += every) {
    const tick = element('span', 'tick', `${second} s`);
    tick.style.left = percent(second);
    ticks.append(tick);
  }
  const ruler = element('div', 'ruler');
  ruler.append(ticks, range);

  const playhead = element('div', 'playhead');
  const overlay = element('div', 'overlay');
  overlay.setAttribute('aria-hidden', 'true');
  overlay.append(playhead);
  root.append(element('span', 'row-label row-label--ruler'), ruler);

  const rules = (Object.keys(RULE_LABELS) as RuleId[])
    .filter((rule) => issues.some((issue) => issue.rule === rule));
  rules.forEach((rule, index) => {
    const found = issues.filter((issue) => issue.rule === rule);
    const track = element('div', 'track');
    for (const lane of lanes(found)) {
      const line = element('div', 'lane');
      for (const issue of lane) {
        const isFixed = options.fixed?.has(issue) ?? false;
        const mark = element('button', `mark mark--${isFixed ? 'fixed' : issue.severity}`);
        mark.type = 'button';
        // One-frame issues still cover their frame, and the last one must stay inside the track.
        const width = Math.min(issue.end - issue.start + 1 / fps, duration);
        mark.style.left = percent(Math.min(issue.start, duration - width));
        mark.style.width = percent(width);
        // A truncated stub reads as noise, short spans stay blank.
        if (width >= duration * MIN_LABELLED) mark.textContent = isFixed ? `✓ ${subject(issue)}` : subject(issue);
        const kind = isFixed ? `${issue.severity}, fixed` : issue.severity;
        mark.title = `${isFixed ? 'Fixed: ' : ''}${issue.message} (${span(issue)})`;
        mark.setAttribute('aria-label', `${RULE_LABELS[rule]} ${kind}, ${span(issue)}: ${issue.message}`);
        mark.addEventListener('click', () => options.onPick(issue));
        marks.set(issue, mark);
        line.append(mark);
      }
      track.append(line);
    }
    const label = element('span', 'row-label', RULE_LABELS[rule]);
    label.style.gridRow = track.style.gridRow = String(index + 2);
    root.append(label, track);
  });
  overlay.style.gridRow = `1 / span ${rules.length + 1}`;
  root.append(overlay);

  // Dragging on empty track space scrubs, like on an editing desk.
  const scrubAt = (clientX: number) => {
    const box = overlay.getBoundingClientRect();
    options.onScrub(Math.round(((clientX - box.left) / box.width) * duration * fps));
  };
  root.addEventListener('pointerdown', (event) => {
    const target = event.target as HTMLElement;
    if (!target.matches('.track, .lane') || event.button !== 0) return;
    root.setPointerCapture(event.pointerId);
    scrubAt(event.clientX);
  });
  root.addEventListener('pointermove', (event) => {
    if (root.hasPointerCapture(event.pointerId)) scrubAt(event.clientX);
  });

  return {
    update(frame, time, selected) {
      range.value = String(frame);
      range.setAttribute('aria-valuetext', `${seconds(time)} of ${seconds(duration)} seconds`);
      playhead.style.left = percent(time);
      for (const [issue, mark] of marks) {
        mark.classList.toggle('is-active', options.isActive(issue, time));
        mark.setAttribute('aria-pressed', String(issue === selected));
      }
    },
  };
}
