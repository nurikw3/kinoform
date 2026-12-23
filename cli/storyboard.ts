import { mkdtemp, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, parse, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import type { SheetFrame, SheetInput } from '../src/storyboard/input.ts';
import { inspectScene, messageOf, noteOn, runCli, SceneError } from './scene.ts';
import type { InspectedScene } from './scene.ts';

const USAGE = 'usage: node cli/storyboard.ts <scene id or path to .ts> [--out file.png] [--frames 6]';
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const MAX_FRAMES = 24;
const RENDER_TIMEOUT_MS = 45_000;

const fsUrl = (file: string): string => encodeURI(`/@fs${file.replace(/^(?!\/)/, '/')}`);

/**
 * Vite cannot serve a path with # or ?, encoded or not. Such a folder is shown to it through a link
 * with a plain name.
 */
async function plainPath(source: InspectedScene['source']) {
  if (source.kind !== 'file' || !/[#?]/.test(dirname(source.file))) return { source, remove: async () => {} };
  const folder = await mkdtemp(join(tmpdir(), 'kinoform-link-'));
  const link = join(folder, 'scene');
  await symlink(dirname(source.file), link, 'junction');
  return {
    source: { ...source, file: join(link, basename(source.file)) },
    remove: () => rm(folder, { recursive: true, force: true }),
  };
}

function sheetOf({ source, baked, report }: InspectedScene, count: number): SheetInput {
  const { definition, frameCount } = baked;
  const errors = report.issues.filter((issue) => issue.severity === 'error');
  const frames = Array.from({ length: count }, (_, i): SheetFrame => {
    const index = count === 1 ? 0 : Math.round((i * (frameCount - 1)) / (count - 1));
    const time = index / definition.fps;
    const active = errors.filter((issue) => time >= issue.start - 1e-6 && time <= issue.end + 1e-6);
    return { index, time, errors: [...new Set(active.map((issue) => issue.rule))] };
  });
  return {
    source: source.kind === 'builtin'
      ? source
      : { kind: 'module', url: fsUrl(source.file), exportName: source.exportName },
    title: `${definition.title ?? definition.id} · ${definition.id} · lint errors: ${errors.length}`,
    frames,
  };
}

async function startServer(sceneDir: string | null) {
  if (sceneDir === parse(ROOT).root) throw new SceneError('do not put a scene file in the root of the disk');
  const server = await createServer({
    root: ROOT,
    configFile: false,
    logLevel: 'silent',
    // Links made by plainPath must keep their plain names.
    resolve: { dedupe: ['three', '@dimforge/rapier3d-compat'], preserveSymlinks: true },
    // Both packages are ES modules already. Without pre-bundling there is no cache on disk, which
    // parallel runs would fight over, and no discovery that reloads the page mid-load.
    optimizeDeps: { noDiscovery: true, include: [] },
    server: {
      host: '127.0.0.1',
      port: 0,
      hmr: false,
      watch: null,
      fs: { allow: sceneDir ? [ROOT, sceneDir] : [ROOT] },
    },
  });
  await server.listen();
  return server;
}

async function launchChrome() {
  try {
    return await chromium.launch({ channel: 'chrome', headless: true });
  } catch (error) {
    throw new SceneError(`could not start Google Chrome (storyboards need it installed): ${messageOf(error).split('\n')[0]}`);
  }
}

async function shoot(input: SheetInput, sceneDir: string | null, out: string): Promise<void> {
  const server = await startServer(sceneDir);
  try {
    const browser = await launchChrome();
    try {
      const page = await browser.newPage({ viewport: { width: 1520, height: 900 } });
      const problems: string[] = [];
      page.on('pageerror', (error) => problems.push(error.message));
      page.on('console', (entry) => void (entry.type() === 'error' && problems.push(entry.text())));
      await page.addInitScript((value) => void (window.sheetInput = value), input);
      const address = server.httpServer!.address() as { port: number };
      await page.goto(`http://127.0.0.1:${address.port}/storyboard.html`);
      const result = await page
        .waitForFunction(() => window.sheetResult, undefined, { timeout: RENDER_TIMEOUT_MS })
        .then((handle) => handle.jsonValue(), () => ({ error: 'the page did not answer in time' }));
      if (result?.error) {
        const details = [result.error, ...problems].join('; ');
        const hint = sceneDir ? ' Scene imports must live in its folder or in the Kinoform project.' : '';
        throw new SceneError(`the browser could not draw the scene: ${details}.${hint}`);
      }
      await page.locator('#sheet').screenshot({ path: out });
    } finally {
      await browser.close();
    }
  } finally {
    await server.close();
  }
}

await runCli(async () => {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { out: { type: 'string' }, frames: { type: 'string', default: '6' }, help: { type: 'boolean', short: 'h' } },
  });
  if (values.help) return { output: `${USAGE}\n`, code: 0 };
  const [spec] = positionals;
  if (!spec || positionals.length > 1) throw new SceneError(USAGE);
  const count = Number(values.frames);
  if (!Number.isInteger(count) || count < 1 || count > MAX_FRAMES) {
    throw new SceneError(`--frames must be a whole number from 1 to ${MAX_FRAMES}, got "${values.frames}"`);
  }
  const scene = await inspectScene(spec);
  const out = resolve(values.out ?? `${scene.baked.definition.id.replace(/[^\p{L}\p{N}._-]/gu, '_')}.storyboard.png`);
  if (!out.endsWith('.png')) throw new SceneError(`--out must end with .png: ${out}`);
  const { source, remove } = await plainPath(scene.source);
  const input = sheetOf({ ...scene, source }, count);
  try {
    await shoot(input, source.kind === 'file' ? dirname(source.file) : null, out);
  } finally {
    await remove();
  }

  const marked = input.frames.filter((frame) => frame.errors.length);
  const list = marked.map((frame) => `${frame.time.toFixed(2)} s (${frame.errors.join(', ')})`).join('; ');
  const lines = [
    `Storyboard written to ${out}`,
    `Frames: ${input.frames.map((frame) => `${frame.time.toFixed(2)} s`).join(', ')}`,
    `Frames with errors: ${list || 'none'}. Lint errors in total: ${scene.report.issues.filter((i) => i.severity === 'error').length}`,
  ];
  const note = noteOn(scene.baked);
  if (note) lines.push(note);
  return { output: `${lines.join('\n')}\n`, code: 0 };
});
