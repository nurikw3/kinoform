/** Processes: model CLIs, and the sandboxed linter. Raw data goes to BENCH_DIR. */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, copyFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const BENCH = dirname(fileURLToPath(import.meta.url));
export const ENGINE = realpathSync(process.env.BENCH_ENGINE ?? dirname(BENCH));
mkdirSync(process.env.BENCH_DIR ?? join(tmpdir(), 'kinoform-bench'), { recursive: true });
export const DATA = realpathSync(process.env.BENCH_DIR ?? join(tmpdir(), 'kinoform-bench'));

export const hashOf = (text: string): string => createHash('sha256').update(text).digest('hex').slice(0, 16);

export function readJson<T>(file: string): T | null {
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as T) : null;
}

export function writeJson(file: string, value: unknown): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(value, null, 1)}\n`);
}

interface Ran {
  stdout: string;
  stderr: string;
  code: number | null;
}

function run(command: string, args: string[], options: { cwd: string; input?: string; env?: NodeJS.ProcessEnv; seconds: number }): Promise<Ran> {
  return new Promise((done, fail) => {
    const child = spawn(command, args, { cwd: options.cwd, env: options.env ?? process.env, stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => child.kill('SIGKILL'), options.seconds * 1000);
    child.stdout.on('data', (d) => void (stdout += d));
    child.stderr.on('data', (d) => void (stderr += d));
    child.on('error', fail);
    child.on('close', (code) => {
      clearTimeout(timer);
      done({ stdout, stderr, code });
    });
    child.stdin.end(options.input ?? '');
  });
}

export interface Answer {
  asked: string;
  modelId: string;
  text: string;
  costUsd: number;
  seconds: number;
  tokens: unknown;
}

function emptyFolder(name: string): string {
  const folder = join(DATA, 'cwd', name);
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  return folder;
}

const CLAUDE_FLAGS = ['--safe-mode', '--strict-mcp-config', '--tools', '', '--no-session-persistence'];

async function claude(model: string, prompt: string, image: string | null, key: string): Promise<Answer> {
  const cwd = emptyFolder(key);
  const args = ['-p', '--model', model, ...CLAUDE_FLAGS];
  let input = prompt;
  if (image) {
    args.push('--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose');
    const source = { type: 'base64', media_type: 'image/png', data: readFileSync(image).toString('base64') };
    input = `${JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'image', source }, { type: 'text', text: prompt }] } })}\n`;
  } else {
    args.push('--output-format', 'json');
  }
  const ran = await run('claude', args, { cwd, input, seconds: 900 });
  const lines = ran.stdout.trim().split('\n').filter(Boolean);
  const result = lines.map((l) => JSON.parse(l) as Record<string, any>).find((l) => l.type === 'result');
  if (!result || result.is_error) throw new Error(`claude ${model}: ${result?.result ?? ran.stderr.slice(0, 500)}`);
  const used = Object.entries(result.modelUsage as Record<string, { outputTokens: number }>)
    .sort((a, b) => b[1].outputTokens - a[1].outputTokens);
  return {
    asked: model, modelId: used[0]?.[0] ?? model, text: result.result, costUsd: result.total_cost_usd ?? 0,
    seconds: (result.duration_ms ?? 0) / 1000, tokens: result.usage,
  };
}

async function gemini(model: string, prompt: string, image: string | null, key: string): Promise<Answer> {
  const cwd = emptyFolder(key);
  const log = join(DATA, 'logs', `${key}.log`);
  mkdirSync(dirname(log), { recursive: true });
  let text = prompt;
  if (image) {
    copyFileSync(image, join(cwd, 'frames.png'));
    text = `Look at the image file frames.png in the current folder.\n\n${prompt}`;
  }
  const args = ['-p', text, '--model', model, '--output-format', 'json', '--sandbox', '--disable-slash-commands',
    '--print-timeout', '15m', '--log-file', log];
  const ran = await run('agy', args, { cwd, seconds: 960 });
  const result = JSON.parse(ran.stdout.slice(ran.stdout.indexOf('{')) || '{}') as Record<string, any>;
  if (result.status !== 'SUCCESS' || !result.response) {
    throw new Error(`agy ${model}: ${result.error ?? result.status ?? ran.stderr.slice(0, 500)}`);
  }
  let response: string = result.response;
  // The CLI is an agent: if it wrote the file instead of printing it, the file is the answer.
  if (!image && !/export\s+default/.test(response)) {
    const written = readdirSync(cwd, { recursive: true }).map(String).find((f) => f.endsWith('.ts'));
    if (written) response = `\`\`\`ts\n${readFileSync(join(cwd, written), 'utf8')}\n\`\`\`\n`;
  }
  const label = existsSync(log) ? /label="([^"]+)"/.exec(readFileSync(log, 'utf8'))?.[1] : undefined;
  return {
    asked: model, modelId: label ? `${model} (${label})` : model, text: response, costUsd: 0,
    seconds: result.duration_seconds ?? 0, tokens: result.usage,
  };
}

export const isGemini = (model: string): boolean => model.startsWith('gemini');

export const keyOf = (model: string, prompt: string, image: string | null = null, tag = ''): string =>
  hashOf(`${model}\n${prompt}\n${image ? readFileSync(image).toString('base64') : ''}${tag}`);

/**
 * One call per distinct model, prompt, image and tag; the answer is kept on disk.
 * `guard` runs only before a real call, and may throw to stop it.
 */
export async function ask(
  model: string, prompt: string,
  { image = null, tag = '', guard }: { image?: string | null; tag?: string; guard?: () => Promise<void> } = {},
): Promise<Answer> {
  const key = keyOf(model, prompt, image, tag);
  const file = join(DATA, 'answers', `${key}.json`);
  const cached = readJson<Answer>(file);
  if (cached) return cached;
  await guard?.();
  const answer = await (isGemini(model) ? gemini : claude)(model, prompt, image, key);
  writeJson(file, { ...answer, prompt, image });
  return answer;
}

export function claudeSpent(): number {
  const folder = join(DATA, 'answers');
  if (!existsSync(folder)) return 0;
  return readdirSync(folder).reduce((sum, f) => sum + (readJson<Answer>(join(folder, f))?.costUsd ?? 0), 0);
}

/** Percent of the weekly Gemini quota that is left. */
export async function geminiLeft(): Promise<number> {
  const { stdout } = await run('agy', ['usage'], { cwd: emptyFolder('usage'), seconds: 60 });
  const left = /Gemini Models\s+Weekly Limit Remaining\s+(\d+)%/.exec(stdout)?.[1];
  if (left === undefined) throw new Error(`cannot read agy usage: ${stdout}`);
  return Number(left);
}

export interface Linted {
  crashed: boolean;
  errors: number;
  warnings: number;
  /** What the model is shown in condition C. */
  text: string;
  report: unknown;
}

/** No network, no writes outside DATA, no reading of home folders, no other programs than node. */
export function sandboxProfile(sceneDir: string): string {
  const node = realpathSync(process.execPath);
  const q = (path: string) => JSON.stringify(path);
  return [
    '(version 1)', '(allow default)', '(deny network*)', '(deny mach-lookup)', '(deny appleevent-send)',
    '(deny signal)', '(allow signal (target same-sandbox))',
    '(deny file-write*)', `(allow file-write* (subpath ${q(join(sceneDir, 'tmp'))}) (literal "/dev/null"))`,
    '(deny file-read-data (subpath "/Users") (subpath "/private/tmp") (subpath "/private/var/folders") (subpath "/Volumes"))',
    `(allow file-read-data (subpath ${q(ENGINE)}) (subpath ${q(sceneDir)}))`,
    '(deny process-exec*)', `(allow process-exec* (literal ${q(node)}))`,
  ].join('\n');
}

/** A wrapper that makes heavy work wait its turn on a shared machine (BENCH_HEAVY), else nothing. */
export function heavy(command: string, args: string[], options: Parameters<typeof run>[2]): Promise<Ran> {
  const wrapper = process.env.BENCH_HEAVY;
  return wrapper ? run(wrapper, [command, ...args], { ...options, seconds: 3600 }) : run(command, args, options);
}

export async function sandboxed(sceneDir: string, args: string[]): Promise<Ran> {
  mkdirSync(join(sceneDir, 'tmp'), { recursive: true });
  const env = { PATH: '/usr/bin:/bin', HOME: join(sceneDir, 'tmp'), TMPDIR: join(sceneDir, 'tmp') };
  return heavy('/usr/bin/sandbox-exec', ['-p', sandboxProfile(sceneDir), process.execPath, ...args], { cwd: sceneDir, env, seconds: 120 });
}

export const sceneFile = (hash: string): string => join(DATA, 'scenes', hash, 'scene.ts');

export function saveScene(code: string): string {
  const hash = hashOf(code);
  mkdirSync(dirname(sceneFile(hash)), { recursive: true });
  writeFileSync(sceneFile(hash), code);
  writeJson(join(DATA, 'scenes', hash, 'package.json'), { type: 'module' });
  return hash;
}

export async function lintScene(hash: string): Promise<Linted> {
  const dir = dirname(sceneFile(hash));
  const cache = join(dir, 'lint.json');
  const cached = readJson<Linted>(cache);
  if (cached) return cached;
  const cli = join(ENGINE, 'cli', 'lint.ts');
  const json = await sandboxed(dir, [cli, sceneFile(hash), '--json']);
  let result: Linted;
  if (json.code === 0 || json.code === 1) {
    const report = JSON.parse(json.stdout) as { issues: { severity: string }[] };
    const errors = report.issues.filter((i) => i.severity === 'error').length;
    const shown = await sandboxed(dir, [cli, sceneFile(hash)]);
    result = { crashed: false, errors, warnings: report.issues.length - errors, text: shown.stdout, report };
  } else {
    const message = json.stderr.split('\n').filter((l) => !/ExperimentalWarning|--trace-warnings/.test(l)).join('\n');
    result = { crashed: true, errors: 0, warnings: 0, text: message.replaceAll(sceneFile(hash), 'scene.ts').trim().slice(-2000), report: null };
  }
  writeJson(cache, result);
  return result;
}
