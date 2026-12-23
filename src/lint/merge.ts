import type { LintIssue } from '../core/types.ts';
import { WAYS } from './offscreen.ts';
import { meters, pointText } from './shared.ts';
import type { Finding } from './shared.ts';

/** Checked frames without the problem that still count as the same issue. */
const MERGE_GAP = 1;
const NAMED_IN_MESSAGE = 3;

/** One problem of the same objects over a continuous stretch of checked frames. */
interface Span {
  first: number;
  last: number;
  worst: Finding;
  /** The frame on which the camera is furthest off. */
  furthest: Finding;
  overtaken?: Finding['overtaken'];
  rolling?: string | undefined;
}

/** For lighting the lower level is the worse one. */
function isWorse(a: Finding, b: Finding): boolean {
  return a.rule === 'lighting' ? a.value < b.value : a.value > b.value;
}

function spansOf(findings: readonly Finding[]): Span[] {
  const spans: Span[] = [];
  const open = new Map<string, Span>();
  for (const finding of [...findings].sort((a, b) => a.at - b.at)) {
    // Which of a pair moves can change between frames, so the order of names is not part of the key.
    const key = [finding.rule, finding.severity, finding.cause, ...[...finding.objects].sort()].join('|');
    const span = open.get(key);
    if (span && finding.at - span.last <= MERGE_GAP + 1) {
      span.last = finding.at;
      if (isWorse(finding, span.worst)) span.worst = finding;
      span.overtaken ??= finding.overtaken;
      span.rolling ??= finding.rolling;
      if ((finding.miss?.meters ?? 0) > (span.furthest.miss?.meters ?? 0)) span.furthest = finding;
    } else {
      const next: Span = { first: finding.at, last: finding.at, worst: finding, furthest: finding };
      next.overtaken = finding.overtaken;
      next.rolling = finding.rolling;
      spans.push(next);
      open.set(key, next);
    }
  }
  return spans;
}

/** Spans sharing a cause and overlapping in time; spans without a cause stay alone. */
function groupsOf(spans: readonly Span[]): Span[][] {
  const groups: Span[][] = [];
  const open = new Map<string, { members: Span[]; last: number }>();
  // Spans arrive ordered by their first frame.
  for (const span of spans) {
    const { rule, cause } = span.worst;
    const key = `${rule}|${cause}`;
    const group = cause === undefined ? undefined : open.get(key);
    if (group && span.first <= group.last) {
      group.members.push(span);
      group.last = Math.max(group.last, span.last);
    } else {
      const members = [span];
      groups.push(members);
      open.set(key, { members, last: span.last });
    }
  }
  return groups;
}

function listed(names: readonly string[]): string {
  const rest = names.length - NAMED_IN_MESSAGE;
  const head = names.slice(0, NAMED_IN_MESSAGE).join(', ');
  return rest > 0 ? `${head} and ${rest} more` : head;
}

function furthestOf(members: readonly Span[]): Finding {
  return members.reduce((a, b) =>
    ((b.furthest.miss?.meters ?? 0) > (a.furthest.miss?.meters ?? 0) ? b : a)).furthest;
}

function cameraFix(side: string, members: readonly Span[], times: readonly number[]): string {
  if (side === 'hidden') return 'set visible = true on these objects and their parents';
  if (side === 'behind') return 'turn the camera toward these objects with camera.lookAt, or move the camera';
  if (side === 'far') return 'raise camera.far or move the camera closer to these objects';
  const furthest = furthestOf(members);
  const { meters: distance, degrees } = furthest.miss!;
  if (distance <= 0) return 'move the camera back: the objects do not fit in the frame';
  const way = WAYS[side as keyof typeof WAYS];
  const where = furthest.position
    ? `; the furthest one, ${furthest.objects[0]}, is at ${pointText(furthest.position)}`
    : '';
  return `by ${times[furthest.at]!.toFixed(2)} s turn the camera ${way} by ≈${Math.max(1, Math.round(degrees))}°, `
    + `or move camera.position and the lookAt point ${way} by ≈${meters(distance)}, or move the camera back${where}`;
}

function describeGroup(members: readonly Span[], names: readonly string[], times: readonly number[]): {
  text: string; fix: string; value: number;
} {
  const { worst } = members.reduce((a, b) => (isWorse(b.worst, a.worst) ? b : a));
  const subject = `${names.length} objects`;
  if (worst.rule === 'lighting') {
    return {
      value: worst.value,
      text: `${subject} are barely lit: ${listed(names)}; darkest brightness ${worst.value.toFixed(3)}`,
      fix: 'the lights are too weak: add AmbientLight(0xffffff, 0.5) and DirectionalLight(0xffffff, 2), '
        + 'or raise the intensity of the existing lights (check distance on a PointLight)',
    };
  }
  if (worst.cause === 'fell') {
    const launched = members.some((span) => span.worst.launched);
    return {
      value: worst.value,
      text: `${subject} fell past the edge of ${worst.ground} and keep falling: ${listed(names)}`,
      fix: `make ${worst.ground} larger, or keep them on it: add a stop at the edge, `
        + `${launched ? 'lower their velocity, ' : ''}or set angularDamping on body() so they stop rolling`,
    };
  }
  const where = {
    left: 'leave the frame on the left', right: 'leave the frame on the right', top: 'leave the frame at the top',
    bottom: 'leave the frame at the bottom', behind: 'end up behind the camera',
    far: 'go past the far plane of the camera', hidden: 'are hidden (visible = false)',
  }[worst.cause!];
  return {
    value: worst.value,
    text: `${subject} ${where}: ${listed(names)}; at worst ${Math.floor((1 - worst.value) * 100)}% visible`,
    fix: members.find((span) => span.overtaken)?.overtaken?.fix ?? cameraFix(worst.cause!, members, times),
  };
}

/** The message shows the worst moment; camera advice has to cover the frame where the miss is largest. */
function describeOne(members: readonly Span[]): Finding {
  const worst = members.reduce((a, b) => (isWorse(b.worst, a.worst) ? b : a)).worst;
  const furthest = furthestOf(members);
  const overtaken = members.find((span) => span.overtaken)?.overtaken;
  if (overtaken) {
    const percent = worst.text.slice(worst.text.lastIndexOf(': '));
    return { ...worst, text: overtaken.text + percent, fix: overtaken.fix };
  }
  return furthest.miss ? { ...worst, fix: furthest.fix } : worst;
}

function withRolling(fix: string, members: readonly Span[]): string {
  // When the camera drives past, stopping the object is not the cure.
  const rolling = members.some((span) => span.overtaken) ? undefined : members.find((span) => span.rolling)?.rolling;
  return rolling ? `${fix}. ${rolling}` : fix;
}

export function merge(findings: readonly Finding[], times: readonly number[]): LintIssue[] {
  return groupsOf(spansOf(findings))
    .map((members) => {
      const { worst } = members[0]!;
      const names = [...new Set(members.flatMap((span) => span.worst.objects))];
      // A group is several objects; one object seen in several spans keeps its own wording.
      const isGroup = members.length > 1 && names.length > worst.objects.length;
      const { text, fix, value } = isGroup
        ? describeGroup(members, names, times)
        : describeOne(members);
      const start = times[members[0]!.first]!;
      const end = times[Math.max(...members.map((span) => span.last))]!;
      return {
        rule: worst.rule, severity: worst.severity, objects: isGroup ? names : worst.objects,
        start, end, value, message: text, fix: withRolling(fix, members),
      };
    })
    .sort((a, b) => a.start - b.start);
}
