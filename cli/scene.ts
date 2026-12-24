import { fork } from 'node:child_process';
import { existsSync, realpathSync, statSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import { registerHooks } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { BakedScene, LintReport, SceneDefinition } from '../src/core/types.ts';

// A scene may live outside the project, where Node cannot find these packages.
// Resolving them from here also keeps a single copy of three.
registerHooks({
  resolve(specifier, context, nextResolve) {
    const isShared = /^(three|@dimforge\/rapier3d-compat)(\/|$)/.test(specifier);
    return nextResolve(specifier, isShared ? { ...context, parentURL: import.meta.url } : context);
  },
});

/** An expected failure: the message is shown to the user without a stack trace. */
export class SceneError extends Error {}

export type SceneSource =
  | { kind: 'builtin'; id: string }
  | { kind: 'file'; file: string; exportName: string };

export interface InspectedScene {
  source: SceneSource;
  baked: BakedScene;
  report: LintReport;
}

/** Also true for links and for names that differ only in case on a disk that ignores it. */
export async function isSameFile(a: string, b: string): Promise<boolean> {
  const [x, y] = await Promise.all([a, b].map((path) => stat(path).catch(() => null)));
  return Boolean(x && y && x.dev === y.dev && x.ino === y.ino);
}

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** "path:line" of the first trace entry that points into the scene. */
function locate(error: unknown, file: string | null): string {
  const trace = error instanceof Error ? (error.stack ?? '') : '';
  const paths = file ? [pathToFileURL(file).href, file] : [new URL('../src/scenes/', import.meta.url).href];
  for (const path of paths) {
    const at = trace.indexOf(path);
    if (at < 0) continue;
    const found = /^[^\s:()]*:(\d+)/.exec(trace.slice(file ? at + path.length : at + 'file:'.length));
    if (found) return ` (${file ?? 'src/scenes'}, line ${found[1]})`;
  }
  return '';
}

function isDefinition(value: unknown): value is SceneDefinition {
  const scene = value as Partial<SceneDefinition> | null | undefined;
  return typeof scene?.id === 'string' && typeof scene.build === 'function'
    && [scene.duration, scene.fps, scene.aspect].every((n) => typeof n === 'number' && n > 0);
}

function pickExport(exports: Record<string, unknown>, file: string): [string, SceneDefinition] {
  if (isDefinition(exports.default)) return ['default', exports.default];
  const found = Object.entries(exports).filter((entry): entry is [string, SceneDefinition] => isDefinition(entry[1]));
  const [first] = found;
  if (first && found.length === 1) return first;
  const problem = first
    ? `several scenes (${found.map(([name]) => name).join(', ')}), make the one you need the default export`
    : 'no scene export: expected a SceneDefinition object with id, duration, fps, aspect (numbers > 0) and build';
  throw new SceneError(`${file}: ${problem}`);
}

async function loadScene(spec: string): Promise<{ source: SceneSource; definition: SceneDefinition }> {
  const { scenes } = await import('../src/scenes/index.ts');
  const builtin = Object.hasOwn(scenes, spec) ? scenes[spec] : undefined;
  if (builtin) return { source: { kind: 'builtin', id: spec }, definition: builtin };

  const path = resolve(spec);
  if (!existsSync(path) || !statSync(path).isFile()) {
    throw new SceneError(`no built-in scene and no file called "${spec}". Built-in: ${Object.keys(scenes).join(', ')}`);
  }
  const file = realpathSync(path);
  let exports: Record<string, unknown>;
  try {
    exports = await import(pathToFileURL(file).href);
  } catch (error) {
    throw new SceneError(`could not load ${file}: ${messageOf(error)}${locate(error, file)}`);
  }
  const [exportName, definition] = pickExport(exports, file);
  return { source: { kind: 'file', file, exportName }, definition };
}

/** Loads, bakes and lints a scene given as a built-in id or a file path. */
export async function inspectScene(spec: string): Promise<InspectedScene> {
  const { source, definition } = await loadScene(spec);
  const { bake } = await import('../src/core/bake.ts');
  const { lint } = await import('../src/lint/index.ts');
  try {
    const baked = await bake(definition);
    return { source, baked, report: await lint(baked) };
  } catch (error) {
    const where = locate(error, source.kind === 'file' ? source.file : null);
    throw new SceneError(`scene "${spec}" crashed while baking or linting: ${messageOf(error)}${where}`);
  }
}

type Command = () => Promise<{ output: string; code: number }>;
type Result = { output: string; code: number; error?: string };

/** Seconds. Shorter than the MCP server's own limit, so that this message is the one shown. */
const TIME_LIMIT = Number(process.env.KINOFORM_TIMEOUT) || 80;
const CHILD = 'KINOFORM_CHILD';

async function runChild(command: Command): Promise<void> {
  delete process.env[CHILD];
  // Taken before any scene code runs, which may replace them.
  const send = process.send!.bind(process);
  const exit = process.exit.bind(process);
  const reply = (result: Result) => void send(result, () => exit(0));
  const fail = (error: unknown) => reply({ output: '', code: 2, error: messageOf(error) });
  process.on('uncaughtException', fail);
  try {
    reply(await command());
  } catch (error) {
    fail(error);
  }
}

function whyNoResult(timedOut: boolean, status: number | null, signal: string | null): string {
  if (timedOut) return `the scene did not finish in ${TIME_LIMIT} s: an endless loop, or an await that never resolves`;
  if (status === 13) return 'a top-level await in the scene never resolved';
  return `no report: the scene called process.exit or crashed the process (${signal ?? `exit code ${status}`})`;
}

/**
 * Runs a command in a child process, since scene code can exit, hang or print at will. All the child
 * prints goes to stderr; stdout gets only the result. Exits 0 or 1 as the command says, 2 on failure.
 */
export async function runCli(command: Command): Promise<void> {
  if (process.env[CHILD]) return runChild(command);
  const child = fork(process.argv[1]!, process.argv.slice(2), {
    env: { ...process.env, [CHILD]: '1' },
    stdio: ['ignore', 2, 2, 'ipc'],
  });
  let result: Result | undefined;
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    child.kill('SIGKILL');
  }, TIME_LIMIT * 1000);
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => {
      child.kill('SIGKILL');
      process.exit(2);
    });
  }
  child.on('message', (message) => void (result = message as Result));
  child.on('close', (status, signal) => {
    clearTimeout(timer);
    const error = result ? result.error : whyNoResult(timedOut, status, signal);
    if (error !== undefined) process.stderr.write(`Error: ${error}\n`, () => process.exit(2));
    else process.stdout.write(result!.output, () => process.exit(result!.code));
  });
}

/** What a reader must know about a report that looks clean only because little was checked. */
export function noteOn({ tags }: BakedScene): string | undefined {
  if ([...tags.values()].some((tag) => tag.subject)) return undefined;
  return 'Nothing is tagged as subject, so framing, hidden objects and light were not checked.';
}
