import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

const FIX = fileURLToPath(new URL('../cli/fix.ts', import.meta.url));
const fixture = (name: string) => fileURLToPath(new URL(`./fixtures/${name}.ts`, import.meta.url));

function run(...args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((done) => {
    execFile(process.execPath, [FIX, ...args], (error, stdout, stderr) =>
      done({ code: error ? Number(error.code) : 0, stdout, stderr }));
  });
}

describe('cli/fix', () => {
  test('prints counts and code, and leaves the scene alone', async () => {
    const scene = fixture('bowling');
    const source = await readFile(scene, 'utf8');
    const folder = await mkdtemp(join(tmpdir(), 'kinoform-fix-'));
    const out = join(folder, 'camera.js');
    const { code, stdout } = await run(scene, '--out', out);
    expect(code).toBe(0);
    expect(stdout).toContain('errors 1 → 0');
    expect(await readFile(out, 'utf8')).toContain('onFrame(');
    expect(await readFile(scene, 'utf8')).toBe(source);
    await rm(folder, { recursive: true, force: true });
  });

  test('--out never replaces the scene, not even through a link', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'kinoform-fix-'));
    const scene = join(folder, 'scene.ts');
    const link = join(folder, 'link.js');
    const source = await readFile(fixture('bowling'), 'utf8');
    await writeFile(scene, source);
    await symlink(scene, link);
    const { code, stderr } = await run(scene, '--out', link);
    expect([code, stderr]).toEqual([2, expect.stringContaining('must not be the scene file')]);
    expect(await readFile(scene, 'utf8')).toBe(source);
    await rm(folder, { recursive: true, force: true });
  });

  test('exits 1 and says what the camera cannot fix', async () => {
    const { code, stdout } = await run(fixture('table'));
    expect(code).toBe(1);
    expect(stdout).toContain('cannot fix');
    expect(stdout).toContain('fell past the edge');
  });

  test('--json gives fixed, before, after and code', async () => {
    const { code, stdout } = await run('bowling-after', '--json');
    const result = JSON.parse(stdout);
    expect(code).toBe(0);
    expect(result).toMatchObject({ fixed: false, code: null });
    expect(result.before.ok && result.after.ok).toBe(true);
  });

  test('exits 2 for a scene that does not exist', async () => {
    const { code, stderr } = await run('no-such-scene');
    expect(code).toBe(2);
    expect(stderr).toContain('no built-in scene');
  });
});
