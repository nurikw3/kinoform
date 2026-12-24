import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';

const LINT = fileURLToPath(new URL('../cli/lint.ts', import.meta.url));
const MCP = fileURLToPath(new URL('../cli/mcp.ts', import.meta.url));
const STORYBOARD = fileURLToPath(new URL('../cli/storyboard.ts', import.meta.url));
const UNTAGGED = 'Nothing is tagged as subject, so framing, hidden objects and light were not checked.';

/** A box on a floor; `height` 0.5 rests on it, anything higher floats. */
function sceneSource(height: number): string {
  return `
import { BoxGeometry, DirectionalLight, Mesh, MeshStandardMaterial } from 'three';

export const box = {
  id: 'tmp-box', title: 'box', prompt: 'box', duration: 1, fps: 30, aspect: 16 / 9,
  build({ scene, camera, body, tag, onFrame }) {
    const floor = new Mesh(new BoxGeometry(10, 0.2, 10), new MeshStandardMaterial());
    floor.name = 'floor';
    floor.position.y = -0.1;
    body(floor, { type: 'fixed' });
    const cube = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial());
    cube.name = 'cube';
    cube.position.y = ${height};
    tag(cube, { subject: true });
    scene.add(floor, cube, new DirectionalLight(0xffffff, 3).translateZ(5).translateY(5));
    camera.position.set(0, 3, 7);
    camera.lookAt(0, 0.5, 0);
    // A still picture would fail the 'static' rule.
    onFrame((time) => void (camera.position.x = time * 0.5));
  },
};
`;
}

let folder: string;
const file = (name: string): string => join(folder, name);

type Result = { code: number; stdout: string; stderr: string };

function cli(script: string, args: readonly string[], env: Record<string, string> = {}): Promise<Result> {
  return new Promise((done) => {
    execFile(process.execPath, [script, ...args], { env: { ...process.env, ...env } }, (error, stdout, stderr) =>
      done({ code: error ? Number(error.code) : 0, stdout, stderr }));
  });
}

const lintCli = (...args: string[]): Promise<Result> => cli(LINT, args);

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), 'kinoform-test-'));
  await writeFile(file('good.ts'), sceneSource(0.5));
  await writeFile(file('bad.ts'), sceneSource(2));
  await writeFile(file('empty.ts'), 'export const nothing = 1;\n');
  await writeFile(file('throws.ts'), sceneSource(0.5).replace('const floor', "throw new Error('boom');\n    const floor"));
  const good = sceneSource(0.5);
  await writeFile(file('exits.ts'), `process.exit(0);\n${good}`);
  await writeFile(file('exits-in-build.ts'), good.replace('const floor', 'process.exit(0);\n    const floor'));
  await writeFile(file('awaits.ts'), `await new Promise(() => {});\n${good}`);
  await writeFile(file('loops.ts'), good.replace('const floor', 'for (;;) {}\n    const floor'));
  await writeFile(file('logs.ts'), good.replace('const floor', "console.log('noise-log'); console.table([1]); process.stdout.write('noise-raw');\n    const floor"));
  await writeFile(file('untagged.ts'), good.replace('tag(cube, { subject: true });', ''));
  await mkdir(file('a#b?c'));
  await writeFile(file('a#b?c/size.ts'), 'export const size: number = 1;\n');
  await writeFile(file('a#b?c/odd.ts'), `import { size } from './size.ts';\n${good.replace('1, 1, 1', 'size, size, size')}`);
});

afterAll(() => rm(folder, { recursive: true, force: true }));

describe('cli/lint.ts', () => {
  test('exits 0 for a clean scene outside the project', async () => {
    const result = await lintCli(file('good.ts'));
    expect(result.stderr).not.toContain('Error');
    expect(result.code).toBe(0);
    expect(result.stdout).toContain('tmp-box: OK');
    expect(result.stdout).toMatch(/What happened:\n  cube did not move\n  Compare this with the request/);
  });

  test('exits 1 and prints a JSON report for a scene with errors', async () => {
    const result = await lintCli(file('bad.ts'), '--json');
    expect(result.code).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report).toMatchObject({ sceneId: 'tmp-box', ok: false });
    expect(report.issues.map((issue: { rule: string }) => issue.rule)).toContain('floating');
  });

  test.each([
    ['missing.ts', 'no built-in scene'],
    ['empty.ts', 'no scene export'],
    ['throws.ts', 'boom'],
  ])('exits 2 without a stack trace for %s', async (name, expected) => {
    const result = await lintCli(file(name));
    expect(result.code).toBe(2);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain(expected);
    expect(result.stderr).not.toMatch(/^\s+at /m);
  });

  test('names the scene file line when build() throws', async () => {
    const result = await lintCli(file('throws.ts'));
    expect(result.stderr).toMatch(/throws\.ts, line \d+/);
  });
});

describe('cli processes', () => {
  test.each([
    ['exits.ts', 'process.exit'],
    ['exits-in-build.ts', 'process.exit'],
    ['awaits.ts', 'never resolved'],
  ])('exits 2 with an explanation for %s', async (name, expected) => {
    const result = await lintCli(file(name));
    expect(result).toMatchObject({ code: 2, stdout: '' });
    expect(result.stderr).toContain(expected);
  });

  test('stops a scene that never finishes', async () => {
    const result = await cli(LINT, [file('loops.ts')], { KINOFORM_TIMEOUT: '3' });
    expect(result).toMatchObject({ code: 2, stdout: '' });
    expect(result.stderr).toContain('did not finish in 3 s');
  });

  test('keeps everything a scene prints out of the JSON', async () => {
    const result = await lintCli(file('logs.ts'), '--json');
    expect(result.code).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({ ok: true });
    expect(result.stderr).toContain('noise-log');
    expect(result.stderr).toContain('noise-raw');
  });

  test('says when no object is tagged as subject', async () => {
    expect((await lintCli(file('untagged.ts'))).stdout).toContain(UNTAGGED);
    expect(JSON.parse((await lintCli(file('untagged.ts'), '--json')).stdout).note).toBe(UNTAGGED);
    expect((await lintCli(file('good.ts'))).stdout).not.toContain(UNTAGGED);
  });

  test.each([[LINT, '--help'], [LINT, '-h'], [STORYBOARD, '--help'], [STORYBOARD, '-h']])(
    'prints usage and exits 0: %s %s', async (script, flag) => {
      const result = await cli(script, [flag]);
      expect(result).toMatchObject({ code: 0, stderr: '' });
      expect(result.stdout).toMatch(/^usage: /);
    });

  test('draws a scene from a folder with # and ? in its name', async () => {
    const out = file('odd.png');
    const result = await cli(STORYBOARD, [file('a#b?c/odd.ts'), '--out', out, '--frames', '1']);
    expect(result.stderr).toBe('');
    expect(result.stdout).toContain(`Storyboard written to ${out}`);
    expect((await stat(out)).size).toBeGreaterThan(1000);
  }, 60_000);
});

describe('cli/mcp.ts', () => {
  const client = new Client({ name: 'test', version: '1.0.0' });

  beforeAll(() => client.connect(new StdioClientTransport({ command: process.execPath, args: [MCP] })));
  afterAll(() => client.close());

  async function call(name: string, args: Record<string, unknown> = {}) {
    const result = await client.callTool({ name, arguments: args });
    const [first] = result.content as { text: string }[];
    return { isError: result.isError === true, text: first!.text };
  }

  test('exposes its tools and lists built-in scenes', async () => {
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual(['fix_camera', 'lint_page', 'lint_scene', 'list_scenes', 'storyboard']);
    const listed = JSON.parse((await call('list_scenes')).text);
    expect(listed.map((scene: { id: string }) => scene.id)).toContain('domino-broken');
  });

  test('sees an edit of the scene file between two calls', async () => {
    await writeFile(file('edited.ts'), sceneSource(2));
    const before = JSON.parse((await call('lint_scene', { scene: file('edited.ts') })).text);
    await writeFile(file('edited.ts'), sceneSource(0.5));
    const after = JSON.parse((await call('lint_scene', { scene: file('edited.ts') })).text);
    expect([before.ok, after.ok]).toEqual([false, true]);
    expect(after.whatHappened[0]).toBe('cube did not move');
    expect(after).not.toHaveProperty('subjects');
  });

  test('returns the note about missing subjects', async () => {
    expect(JSON.parse((await call('lint_scene', { scene: file('untagged.ts') })).text).note).toBe(UNTAGGED);
  });

  test('reports bad input as an error and keeps running', async () => {
    const missing = await call('lint_scene', { scene: file('missing.ts') });
    expect(missing).toMatchObject({ isError: true });
    expect((await call('storyboard', { scene: 'domino-fixed', frames: 99 })).isError).toBe(true);
    expect((await call('list_scenes')).isError).toBe(false);
  });
});
