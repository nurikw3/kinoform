import RAPIER from '@dimforge/rapier3d-compat';
import type { BakedScene, LintIssue, LintOptions, LintReport } from '../core/types.ts';
import { createFloatingRule } from './floating.ts';
import { checkLighting } from './lighting.ts';
import { merge } from './merge.ts';
import { createOcclusionRule } from './occluded.ts';
import { createOffscreenRule } from './offscreen.ts';
import { createPenetrationRule } from './penetration.ts';
import { checkScenery } from './scenery.ts';
import type { Finding } from './shared.ts';
import { createSolidReader } from './solids.ts';
import { checkStatic } from './static.ts';
import { createSummary } from './summary.ts';

const DEFAULT_FRAME_STEP = 3;

function framesToCheck(count: number, step: number): number[] {
  const frames: number[] = [];
  for (let index = 0; index < count; index += step) frames.push(index);
  if (count > 0 && frames.at(-1) !== count - 1) frames.push(count - 1);
  return frames;
}

export async function lint(baked: BakedScene, options: LintOptions = {}): Promise<LintReport> {
  await RAPIER.init();
  const step = Math.max(1, Math.floor(options.frameStep ?? DEFAULT_FRAME_STEP));
  const frames = framesToCheck(baked.frameCount, step);
  const times = frames.map((frame) => frame / baked.definition.fps);
  const readSolids = createSolidReader(baked);
  const offscreen = createOffscreenRule(baked, times);
  const occlusion = createOcclusionRule(baked, times);
  const penetration = createPenetrationRule(baked, times);
  const floating = createFloatingRule(baked, times);
  const summary = createSummary(baked);
  const findings: Finding[] = [];
  let still: LintIssue[] = [];
  let intruding: Finding[] = [];
  try {
    frames.forEach((frame, at) => {
      baked.applyFrame(frame);
      const solids = readSolids();
      floating.sample(solids, at);
      penetration.sample(solids, at);
      occlusion.sample(at);
      offscreen.sample(at);
      summary.sample(times[at]!);
      findings.push(...checkLighting(baked, at, times[at]!));
    });
    still = checkStatic(baked);
    intruding = checkScenery(baked, frames, times);
  } finally {
    baked.applyFrame(0);
  }
  findings.push(...intruding, ...offscreen.finish(), ...penetration.finish(), ...occlusion.finish(), ...floating.finish());
  // Rules report frame by frame; finished stretches have to go back into frame order before merging.
  findings.sort((a, b) => a.at - b.at);
  const issues = [...still, ...merge(findings, times)];
  return {
    sceneId: baked.definition.id, ok: issues.every((issue) => issue.severity !== 'error'),
    issues, subjects: summary.finish(occlusion.hiddenTimeOf),
  };
}
