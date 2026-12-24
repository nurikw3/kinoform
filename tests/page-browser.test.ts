import { execFile } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
import { describe, expect, test } from 'vitest';

const CLI = fileURLToPath(new URL('../cli/page.ts', import.meta.url));
const pageFile = (name: string): string => fileURLToPath(new URL(`pages/${name}.html`, import.meta.url));

/** Page checks need Chrome. */
const hasChrome = await chromium.launch({ channel: 'chrome' }).then((browser) => browser.close().then(() => true), () => false);

interface Result { code: number; stdout: string; stderr: string }

function run(target: string, ...args: string[]): Promise<Result> {
  return new Promise((done) => {
    execFile(process.execPath, [CLI, target, ...args], (error, stdout, stderr) =>
      done({ code: error ? Number(error.code) : 0, stdout, stderr }));
  });
}

async function report(name: string, ...args: string[]) {
  const result = await run(pageFile(name), '--json', ...args);
  expect(result.stderr, name).not.toContain('Error:');
  const parsed = JSON.parse(result.stdout) as { issues: { rule: string; severity: string; message: string }[]; note?: string };
  return { code: result.code, ...parsed, rules: parsed.issues.map((issue) => issue.rule) };
}

describe.skipIf(!hasChrome)('checking a page that knows nothing about Kinoform', { timeout: 2 * (Number(process.env.KINOFORM_PAGE_SECONDS) || 45) * 1000 }, () => {
  test('plain three from an ES module', async () => {
    expect(await report('plain', '--subject', 'ball')).toMatchObject({ code: 0, rules: [] });
  });

  test('a camera that overtakes the ball is found', async () => {
    const found = await report('overtake');
    expect(found.code).toBe(1);
    expect(found.issues[0]!.message).toContain('the camera overtakes ball');
  });

  test('its good twin is clean', async () => {
    expect(await report('overtake-good')).toMatchObject({ code: 0, rules: [] });
  });

  test('an EffectComposer page: the main scene, not the full-screen quad', async () => {
    expect(await report('composer', '--subject', 'crate')).toMatchObject({ code: 0, rules: [] });
  });

  test('OrbitControls and a resize handler', async () => {
    expect(await report('orbit', '--subject', 'statue')).toMatchObject({ code: 0, rules: [] });
  });

  test('keyframes, instances and skinning', async () => {
    expect(await report('like-keyframes', '--subject', 'robot')).toMatchObject({ code: 0, rules: [] });
    expect(await report('like-instancing', '--subject', 'swarm')).toMatchObject({ code: 0, rules: [] });
    const skinned = await report('like-skinning', '--subject', 'worm');
    expect(skinned).toMatchObject({ code: 0, rules: [] });
    expect(skinned.note).toContain('SkinnedMesh');
  });

  test('the same page gives the same report', async () => {
    const first = await run(pageFile('overtake'), '--json');
    const second = await run(pageFile('overtake'), '--json');
    expect(first!.stdout).toBe(second!.stdout);
  });

  test('a file:// address works like a path', async () => {
    const result = await run(pathToFileURL(pageFile('plain')).href, '--subject', 'ball');
    expect([result.code, result.stderr]).toEqual([0, '']);
  });

  test('says so when there is too much motion to record', async () => {
    const result = await run(pageFile('crowd'), '--subject', 'crowd', '--duration', '20');
    expect([result.code, result.stderr]).toEqual([2, expect.stringContaining('shorter --duration')]);
  });

  test('without a subject, lists what moves and exits 2', async () => {
    const result = await run(pageFile('plain'));
    expect(result.code).toBe(2);
    expect(result.stderr).toMatch(/--subject[\s\S]*ball/);
  });

  test('nothing moves', async () => {
    expect(await report('still')).toMatchObject({ code: 1, rules: ['static'] });
  });

  test('no three.js, a broken page, two copies of three, not reachable', async () => {
    const none = await run(pageFile('no-three'));
    expect([none.code, none.stderr]).toEqual([2, expect.stringContaining('no three.js')]);
    const broken = await run(pageFile('broken'));
    expect([broken.code, broken.stderr]).toEqual([2, expect.stringContaining('boom')]);
    expect((await report('two-copies', '--subject', 'ball')).note).toContain('two copies');
    const gone = await run('http://127.0.0.1:1/');
    expect([gone.code, gone.stderr]).toEqual([2, expect.stringContaining('not reachable')]);
  });
});
