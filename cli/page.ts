import { existsSync, realpathSync, statSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { capture } from '../src/page/capture.ts';
import type { Target } from '../src/page/capture.ts';
import { judge } from '../src/page/judge.ts';
import { happened } from './happened.ts';
import { format } from './report.ts';
import { messageOf, runCli, SceneError } from './scene.ts';

const USAGE = 'usage: node cli/page.ts <http(s) url or .html file> [--subject name[,name]] [--duration 6] [--fps 30] [--json [--compact]]';
const MAX_DURATION = 60;
const MAX_FPS = 60;

function targetOf(spec: string): [Target, string] {
  if (/^https?:\/\//i.test(spec)) {
    // The query may hold tokens: it stays out of the report's id.
    const { host, pathname } = new URL(spec);
    return [{ location: spec, isFile: false }, `${host}${pathname}`];
  }
  const path = /^file:\/\//i.test(spec) ? fileURLToPath(spec) : resolve(spec);
  if (!/\.html?$/i.test(path) || !existsSync(path) || !statSync(path).isFile()) {
    throw new SceneError(`not an http(s) address and not an .html file: ${spec}`);
  }
  return [{ location: realpathSync(path), isFile: true }, basename(path)];
}

function positive(name: string, text: string, max: number): number {
  const value = Number(text);
  if (!(value > 0 && value <= max)) throw new SceneError(`--${name} must be above 0 and at most ${max}, got "${text}"`);
  return value;
}

await runCli(async () => {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      subject: { type: 'string', multiple: true, default: [] },
      duration: { type: 'string', default: '6' },
      fps: { type: 'string', default: '30' },
      json: { type: 'boolean' },
      compact: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help) return { output: `${USAGE}\n`, code: 0 };
  const [spec] = positionals;
  if (!spec || positionals.length > 1) throw new SceneError(USAGE);
  const [target, id] = targetOf(spec);
  const options = { duration: positive('duration', values.duration, MAX_DURATION), fps: positive('fps', values.fps, MAX_FPS) };
  const subjects = values.subject.flatMap((list) => list.split(',')).map((name) => name.trim()).filter(Boolean);

  const verdict = await capture(target, options)
    .then((recording) => judge(recording, { id, subjects }))
    .catch((error: unknown) => {
      throw new SceneError(messageOf(error));
    });
  const { report, baked, note } = verdict;
  const code = report.ok ? 0 : 1;
  if (values.json && !values.compact) return { output: `${JSON.stringify({ ...report, note })}\n`, code };
  const story = happened(report.subjects, baked);
  if (!values.json) return { output: format(report, story, note), code };
  const { sceneId, ok, issues } = report;
  return { output: `${JSON.stringify({ sceneId, ok, issues, note, whatHappened: story })}\n`, code };
});
