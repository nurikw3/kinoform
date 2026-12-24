import { bake } from '../core/bake.ts';
import type { CameraFix, LintReport, SceneDefinition } from '../core/types.ts';
import { lint } from '../lint/index.ts';
import { readShot } from './author.ts';
import { fitKeys } from './keys.ts';
import { codeOf, withCamera } from './path.ts';
import { planPath } from './plan.ts';

export { withCamera };

/** Tried in turn while errors remain: the first changes the shot least. */
const EFFORTS = [{ margin: 0.9, maxBack: 1.8 }, { margin: 0.7, maxBack: 1.8 }, { margin: 0.7, maxBack: 3 }];
const CAMERA_RULES = ['offscreen', 'occluded'];

const errorsOf = (report: LintReport) => report.issues.filter((issue) => issue.severity === 'error');

/** What is wrong with whom. */
const troublesOf = (report: LintReport) =>
  new Set(errorsOf(report).flatMap((issue) => issue.objects.map((name) => `${issue.rule}:${name}`)));

/** Seconds of failure, counted per object. */
const weightOf = (report: LintReport) => errorsOf(report)
  .reduce((sum, issue) => sum + (issue.end - issue.start + 0.1) * issue.objects.length, 0);

function isBetter(after: LintReport, before: LintReport): boolean {
  const known = troublesOf(before);
  return errorsOf(after).length < errorsOf(before).length && [...troublesOf(after)].every((t) => known.has(t));
}

/**
 * A camera path that shows the subjects while keeping as much of the author's shot as it can.
 * Null when the camera causes no problem, or when moving it does not reduce the errors.
 */
export async function fixCamera(definition: SceneDefinition): Promise<CameraFix | null> {
  const baked = await bake(definition);
  const before = await lint(baked);
  if (!errorsOf(before).some((issue) => CAMERA_RULES.includes(issue.rule))) return null;
  const shot = readShot(baked, before);
  const { fps } = definition;
  const hasParent = baked.camera.parent !== null && baked.camera.parent !== baked.scene;

  let best: CameraFix | null = null;
  for (const effort of EFFORTS) {
    const keys = fitKeys(planPath(baked, shot, effort), shot.cuts, fps);
    baked.applyFrame(0);
    const after = await lint(await bake(withCamera(definition, keys)));
    if (isBetter(after, before) && (!best || weightOf(after) < weightOf(best.after))) {
      best = { keys, code: codeOf(keys, fps, hasParent), before, after };
    }
    if (best?.after.ok) break;
  }
  return best;
}
