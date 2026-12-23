import { parseArgs } from 'node:util';
import type { LintIssue, LintReport } from '../src/core/types.ts';
import { happened } from './happened.ts';
import { inspectScene, noteOn, runCli, SceneError } from './scene.ts';

const USAGE = 'usage: node cli/lint.ts <scene id or path to .ts> [--json [--compact]]';

function block({ severity, rule, start, end, message, fix }: LintIssue): string {
  return `${severity.toUpperCase()} ${rule} ${start.toFixed(2)}–${end.toFixed(2)} s\n  ${message}\n  fix: ${fix}\n`;
}

function format({ sceneId, ok, issues }: LintReport, story: readonly string[], note?: string): string {
  const errors = issues.filter((issue) => issue.severity === 'error').length;
  const summary = `${sceneId}: ${ok ? 'OK' : 'FAILED'}. Errors: ${errors}, warnings: ${issues.length - errors}\n`;
  const told = story.length ? `What happened:\n${story.map((line) => `  ${line}\n`).join('')}` : '';
  return issues.map(block).join('') + summary + (note ? `${note}\n` : '') + told;
}

await runCli(async () => {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { json: { type: 'boolean' }, compact: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } },
  });
  if (values.help) return { output: `${USAGE}\n`, code: 0 };
  const [spec] = positionals;
  if (!spec || positionals.length > 1) throw new SceneError(USAGE);
  const { baked, report } = await inspectScene(spec);
  const code = report.ok ? 0 : 1;
  const note = noteOn(baked);
  if (values.json && !values.compact) return { output: `${JSON.stringify({ ...report, note })}\n`, code };
  const story = happened(report.subjects, baked);
  if (!values.json) return { output: format(report, story, note), code };
  // For readers that pay for every line: the story instead of the raw subjects.
  const { sceneId, ok, issues } = report;
  return { output: `${JSON.stringify({ sceneId, ok, issues, note, whatHappened: story })}\n`, code };
});
