import { mkdtemp, readFile, rm, stat, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, parse, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import type { SheetFrame, SheetInput, SheetResult } from '../src/storyboard/input.ts';
import { inspectScene, isSameFile, messageOf, noteOn, runCli, SceneError } from './scene.ts';
import type { InspectedScene } from './scene.ts';

const USAGE = 'usage: node cli/storyboard.ts <scene id or path to .ts> [--out file.png] [--frames 6 | --photo image]';
const MAX_PHOTO_MB = 60;
/** Answered from memory by the browser: the photo is never served or sent anywhere. */
const PHOTO_PATH = '/kinoform-photo';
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

interface Photo {
  file: string;
  body: Buffer;
  type: 'image/png' | 'image/jpeg';
}

async function readPhoto(spec: string): Promise<Photo> {
  const file = resolve(spec);
  const info = await stat(file).catch(() => null);
  if (!info?.isFile()) throw new SceneError(`no photo file at ${file}`);
  if (info.size > MAX_PHOTO_MB * 1024 * 1024) throw new SceneError(`the photo is over ${MAX_PHOTO_MB} MB: ${file}`);
  const body = await readFile(file).catch((error: unknown) => {
    throw new SceneError(`could not read the photo: ${messageOf(error)}`);
  });
  const start = body.subarray(0, 4).toString('hex');
  if (start === '89504e47') return { file, body, type: 'image/png' };
  if (start.startsWith('ffd8ff')) return { file, body, type: 'image/jpeg' };
  throw new SceneError(
    `the photo must be a PNG or JPEG: ${file}. For an iPhone HEIC on a Mac: sips -s format jpeg in.heic --out out.jpg`,
  );
}

/** By inode, so that another spelling or a link to the photo is caught too. */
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

async function shoot(
  input: SheetInput,
  sceneDir: string | null,
  out: string,
  photo?: Photo,
): Promise<SheetResult['comparison']> {
  const server = await startServer(sceneDir);
  try {
    const browser = await launchChrome();
    try {
      const page = await browser.newPage({ viewport: { width: 1520, height: 900 } });
      const problems: string[] = [];
      page.on('pageerror', (error) => problems.push(error.message));
      page.on('console', (entry) => void (entry.type() === 'error' && problems.push(entry.text())));
      if (photo) {
        await page.route(`**${PHOTO_PATH}`, (route) => route.fulfill({ body: photo.body, contentType: photo.type }));
      }
      await page.addInitScript((value) => void (window.sheetInput = value), input);
      const address = server.httpServer!.address() as { port: number };
      await page.goto(`http://127.0.0.1:${address.port}/storyboard.html`);
      const result = await page
        .waitForFunction(() => window.sheetResult, undefined, { timeout: RENDER_TIMEOUT_MS })
        .then((handle) => handle.jsonValue(), (): SheetResult => ({ error: 'the page did not answer in time' }));
      if (result?.error) {
        const details = [result.error, ...problems].join('; ');
        const hint = sceneDir ? ' Scene imports must live in its folder or in the Kinoform project.' : '';
        throw new SceneError(`the browser could not draw the scene: ${details}.${hint}`);
      }
      await page.locator('#sheet').screenshot({ path: out });
      return result?.comparison;
    } finally {
      await browser.close();
    }
  } finally {
    await server.close();
  }
}

function comparisonText(out: string, { definition }: InspectedScene['baked'], found: NonNullable<SheetResult['comparison']>): string[] {
  const { width, height, boxes } = found;
  const share = (value: number): string => value.toFixed(2);
  const lines = [
    `Comparison written to ${out}`,
    `The photo is ${width}x${height}. Seen in your scene at t = 0 (shares of the frame, x from the left, y from the top):`,
    ...boxes.map((box) => `  ${box.name}: x ${share(box.left)}-${share(box.right)}, y ${share(box.top)}-${share(box.bottom)}`),
  ];
  if (Math.abs(definition.aspect / (width / height) - 1) > 0.01) {
    lines.push(`Set aspect: ${width} / ${height} in the scene. It is drawn here at the photo's shape, but the check uses its own.`);
  }
  return lines;
}

await runCli(async () => {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      out: { type: 'string' },
      frames: { type: 'string' },
      photo: { type: 'string' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help) return { output: `${USAGE}\n`, code: 0 };
  const [spec] = positionals;
  if (!spec || positionals.length > 1) throw new SceneError(USAGE);
  if (values.photo !== undefined && values.frames !== undefined) {
    throw new SceneError('--photo compares the frame at t = 0 only: do not pass --frames with it');
  }
  const count = values.photo === undefined ? Number(values.frames ?? 6) : 1;
  if (!Number.isInteger(count) || count < 1 || count > MAX_FRAMES) {
    throw new SceneError(`--frames must be a whole number from 1 to ${MAX_FRAMES}, got "${values.frames}"`);
  }
  const photo = values.photo === undefined ? undefined : await readPhoto(values.photo);
  const scene = await inspectScene(spec);
  const name = scene.baked.definition.id.replace(/[^\p{L}\p{N}._-]/gu, '_');
  const out = resolve(values.out ?? `${name}.${photo ? 'photo' : 'storyboard'}.png`);
  if (!out.endsWith('.png')) throw new SceneError(`--out must end with .png: ${out}`);
  if (photo && await isSameFile(out, photo.file)) throw new SceneError(`--out would overwrite the photo: ${out}`);
  const { source, remove } = await plainPath(scene.source);
  const input = sheetOf({ ...scene, source }, count);
  if (photo) input.photo = { url: PHOTO_PATH, name: basename(photo.file) };
  let comparison: SheetResult['comparison'];
  try {
    comparison = await shoot(input, source.kind === 'file' ? dirname(source.file) : null, out, photo);
  } finally {
    await remove();
  }
  const note = noteOn(scene.baked);
  if (comparison) {
    const text = comparisonText(out, scene.baked, comparison);
    return { output: `${[...text, ...(note ? [note] : [])].join('\n')}\n`, code: 0 };
  }

  const marked = input.frames.filter((frame) => frame.errors.length);
  const list = marked.map((frame) => `${frame.time.toFixed(2)} s (${frame.errors.join(', ')})`).join('; ');
  const lines = [
    `Storyboard written to ${out}`,
    `Frames: ${input.frames.map((frame) => `${frame.time.toFixed(2)} s`).join(', ')}`,
    `Frames with errors: ${list || 'none'}. Lint errors in total: ${scene.report.issues.filter((i) => i.severity === 'error').length}`,
  ];
  if (note) lines.push(note);
  return { output: `${lines.join('\n')}\n`, code: 0 };
});
