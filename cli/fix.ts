import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import type { LintReport } from '../src/core/types.ts';
import { inspectScene, isSameFile, noteOn, runCli, SceneError } from './scene.ts';

const USAGE = 'usage: node cli/fix.ts <scene id or path to .ts> [--json] [--out file.js]';

const CAMERA_RULES = ['offscreen', 'occluded'];

const errorsOf = (report: LintReport) => report.issues.filter((issue) => issue.severity === 'error');

function whatIsLeft(report: LintReport): string {
  return errorsOf(report)
    .map(({ rule, start, end, message }) => `  ERROR ${rule} ${start.toFixed(2)}–${end.toFixed(2)} s: ${message}\n`)
    .join('');
}

await runCli(async () => {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { json: { type: 'boolean' }, out: { type: 'string' }, help: { type: 'boolean', short: 'h' } },
  });
  if (values.help) return { output: `${USAGE}\n`, code: 0 };
  const [spec] = positionals;
  if (!spec || positionals.length > 1) throw new SceneError(USAGE);
  const { source, baked, report } = await inspectScene(spec);
  const out = values.out === undefined ? undefined : resolve(values.out);
  if (out !== undefined && source.kind === 'file' && await isSameFile(out, source.file)) {
    throw new SceneError('--out must not be the scene file: fix never edits it');
  }
  const { fixCamera } = await import('../src/camera/index.ts');
  const fix = await fixCamera(baked.definition);
  const after = fix?.after ?? report;
  const before = errorsOf(report).length;
  const left = errorsOf(after).length;
  const code = after.ok ? 0 : 1;
  if (fix && out !== undefined) await writeFile(out, fix.code);

  if (values.json) {
    const fixed = fix !== null && after.ok;
    return { output: `${JSON.stringify({ fixed, before: report, after, code: fix?.code ?? null })}\n`, code };
  }
  const note = noteOn(baked);
  const lines = [`${report.sceneId}: errors ${before} → ${left}\n`];
  if (note) lines.push(`${note}\n`);
  if (!fix) {
    const blamed = errorsOf(report).some((issue) => CAMERA_RULES.includes(issue.rule));
    if (before === 0) lines.push('The camera causes no problem.\n');
    else if (blamed) lines.push('No camera path found that reduces the errors:\n', whatIsLeft(report));
    else lines.push('None of the errors can be fixed with the camera:\n', whatIsLeft(report));
    return { output: lines.join(''), code };
  }
  if (left) lines.push('The camera alone cannot fix:\n', whatIsLeft(after));
  lines.push(out === undefined ? `\n${fix.code}` : `Camera code written to ${out}\n`);
  return { output: lines.join(''), code };
});
