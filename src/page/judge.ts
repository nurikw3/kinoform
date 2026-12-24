import { lint } from '../lint/index.ts';
import type { Allowance, BakedScene, LintIssue, LintReport, ObjectTag, RuleId, TimeRange } from '../core/types.ts';
import { rebuild } from './rebuild.ts';
import type { PageNode, Recording } from './recording.ts';

const RULES: readonly RuleId[] = ['offscreen', 'occluded', 'penetration', 'floating', 'lighting', 'static'];
const LISTED = 15;

const NOTES: Record<string, string> = {
  skinned: 'SkinnedMesh: only its framing is checked, as a box around the posed bones; not overlaps, hiding or light on it.',
  batched: 'BatchedMesh: not checked for overlaps or hiding.',
  simplified: 'Very large geometry was reduced to its bounding box and only framed.',
  instances: 'Only the first 2000 instances of an InstancedMesh are checked.',
  vertices: 'Vertex animation is not followed: shapes are checked as first drawn.',
  copies: 'The page loads two copies of three.js, which often breaks instanceof checks: keep one.',
};

export interface Verdict {
  report: LintReport;
  baked: BakedScene;
  note: string | undefined;
}

function rangeOf(value: unknown): TimeRange {
  const { from, to } = (value ?? {}) as TimeRange;
  return { ...(Number.isFinite(from) && { from }), ...(Number.isFinite(to) && { to }) };
}

/** `object.userData.kinoform`, keeping only what the lint understands. */
function declared({ userData }: PageNode): ObjectTag {
  const { subject, allow } = (userData ?? {}) as { subject?: unknown; allow?: unknown };
  const allowed = (Array.isArray(allow) ? allow : []).flatMap((entry): (RuleId | Allowance)[] => {
    if (RULES.includes(entry)) return [entry as RuleId];
    const rule = (entry as Allowance | null)?.rule;
    return rule && RULES.includes(rule) ? [{ rule, ...rangeOf(entry) }] : [];
  });
  return {
    ...(subject === true && { subject: true }),
    ...(typeof subject === 'object' && subject && { subject: rangeOf(subject) }),
    ...(allowed.length && { allow: allowed }),
  };
}

function tagsOf({ nodes, fps }: Recording, subjects: readonly string[]): Map<number, ObjectTag> {
  const tags = new Map<number, ObjectTag>();
  nodes.forEach((node, i) => {
    const tag: ObjectTag = { ...declared(node), ...(subjects.includes(node.name) && { subject: true }) };
    // What the page has not created yet cannot be expected in the frame.
    if (tag.subject === true && node.born) tag.subject = { from: node.born / fps };
    if (Object.keys(tag).length) tags.set(i, tag);
  });
  return tags;
}

/** Names worth offering as subjects: what moves first, then other named meshes. */
function candidates({ nodes }: Recording): string {
  const moves = (i: number): boolean => i > 0 && (nodes[i]!.matrices.length > 1 || moves(nodes[i]!.parent));
  const drawn = new Set<number>();
  for (let i = nodes.length - 1; i > 0; i--) {
    if (nodes[i]!.geometry !== undefined || drawn.has(i)) drawn.add(i).add(nodes[i]!.parent);
  }
  const named = (isMoving: boolean): string[] => [...new Set(nodes
    .filter((node, i) => node.name && drawn.has(i) && moves(i) === isMoving).map((node) => node.name))];
  const list = (names: string[]): string =>
    names.slice(0, LISTED).join(', ') + (names.length > LISTED ? ` and ${names.length - LISTED} more` : '');
  const moving = named(true);
  const unnamed = nodes.filter((node, i) => !node.name && node.geometry !== undefined && moves(i)).length;
  const parts = [
    moving.length ? `Moving named objects: ${list(moving)}.` : 'No named object moves.',
    named(false).length ? `Other named objects: ${list(named(false))}.` : '',
    unnamed ? `${unnamed} moving meshes have no name: set mesh.name in the page.` : '',
  ];
  return parts.filter(Boolean).join(' ');
}

/** The lint words its advice for Kinoform scenes; a page has no body(), tag() or onFrame. */
function reword(issue: LintIssue): LintIssue {
  const fix = issue.fix
    .replace(/tag (.+?) allow: (\[.*?\])/, 'set $1.userData.kinoform = { allow: $2 }')
    .replaceAll('in onFrame', 'in the animation loop');
  if (issue.rule === 'static') return { ...issue, fix: 'animate an object, the camera, a light or a material in the render loop' };
  if (issue.rule !== 'floating') return { ...issue, fix };
  // Without physics a subject that hangs still may well be meant to.
  const hover = `${fix}. If it is meant to hover, set userData.kinoform = { allow: ['floating'] }`;
  return { ...issue, severity: 'warning', fix: hover };
}

export async function judge(recording: Recording, options: { id: string; subjects: readonly string[] }): Promise<Verdict> {
  const names = new Set(recording.nodes.map((node) => node.name));
  const unknown = options.subjects.filter((name) => !names.has(name));
  if (unknown.length) {
    throw new Error(`no object is named ${unknown.map((n) => `"${n}"`).join(', ')}. ${candidates(recording)}`);
  }
  const tags = tagsOf(recording, options.subjects);
  const baked = rebuild(recording, tags, options.id);
  const found = await lint(baked);
  // Shaders, textures and the like change the picture without moving anything.
  const issues = found.issues.filter((issue) => issue.rule !== 'static' || !recording.pictureChanged).map(reword);
  const isStill = issues.some((issue) => issue.rule === 'static');
  if (!isStill && ![...tags.values()].some((tag) => tag.subject)) {
    throw new Error(`which object is the camera meant to show? Pass --subject name, or set `
      + `object.userData.kinoform = { subject: true } in the page. ${candidates(recording)}`);
  }
  const notes = recording.notes.flatMap((note) => NOTES[note] ?? []);
  if (recording.errors.length) notes.push(`The page raised errors: ${recording.errors.join('; ')}`);
  const report = { ...found, issues, ok: issues.every((issue) => issue.severity !== 'error') };
  return { report, baked, note: notes.join('\n') || undefined };
}
