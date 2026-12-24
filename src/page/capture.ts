import { dirname, extname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import type { Browser, Page } from 'playwright-core';
import { clean, readRecording } from './recording.ts';
import type { Recording } from './recording.ts';
import { resolveFile, TYPES } from './serve.ts';

/** Stands in for a local folder; a `.localhost` name is a secure context. */
const LOCAL = 'http://page.localhost';
const VIEWPORT = { width: 1280, height: 720 };
const LOAD_MS = 20_000;
const IDLE_MS = 8_000;
/** Ends before the whole command does (80 s, or KINOFORM_TIMEOUT), so that this message is the one shown. */
const RECORD_MS = Math.max(1, (Number(process.env.KINOFORM_TIMEOUT) || 80) - 30) * 1000;
const MAX_SETTLE = 60;
const SCRIPTS = ['clock.js', 'watch.js', 'record.js'];

export interface Target {
  /** An http(s) address, or the absolute path of an HTML file. */
  location: string;
  isFile: boolean;
}

export interface CaptureOptions {
  duration: number;
  fps: number;
}

interface State {
  scenes: number;
  renderers: number;
  revision: string;
  objects: number;
  pending: number;
  isPerspective: boolean;
}

const oneLine = (error: unknown): string => clean((error instanceof Error ? error.message : String(error)).split('\n')[0], 200);

async function launch(): Promise<Browser> {
  try {
    // Playwright turns the sandbox off by default; an unknown page needs it.
    return await chromium.launch({
      channel: 'chrome', headless: true, chromiumSandbox: true,
      args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    });
  } catch (error) {
    throw new Error(`could not start Google Chrome (page checks need it installed): ${oneLine(error)}`);
  }
}

async function serveFolder(page: Page, root: string): Promise<void> {
  await page.route(`${LOCAL}/**`, (route) => {
    const file = resolveFile(root, new URL(route.request().url()).pathname);
    if (!file) return route.fulfill({ status: 404, body: 'not found' });
    return route.fulfill({ path: file, contentType: TYPES[extname(file).toLowerCase()]! });
  });
}

async function open(page: Page, { location, isFile }: Target): Promise<void> {
  if (isFile) await serveFolder(page, dirname(location));
  const url = isFile ? `${LOCAL}/${encodeURIComponent(basename(location))}` : location;
  try {
    const response = await page.goto(url, { waitUntil: 'load', timeout: LOAD_MS });
    if (response && response.status() >= 400) throw new Error(`HTTP ${response.status()}`);
  } catch (error) {
    throw new Error(`the page is not reachable: ${location}: ${oneLine(error)}`);
  }
}

const idle = (page: Page): Promise<void> => page.waitForLoadState('networkidle', { timeout: IDLE_MS }).catch(() => {});

function whyNothing(state: State, errors: readonly string[]): string {
  const raised = errors.length ? ` The page raised: ${errors.slice(0, 3).join('; ')}` : '';
  if (state.objects > 0) {
    return `the page draws no 3D scene with a perspective camera (orthographic cameras are not supported).${raised}`;
  }
  if (state.scenes || state.renderers || state.revision) {
    return `three.js r${state.revision} is there, but nothing was rendered (three older than r110 cannot be watched).${raised}`;
  }
  return `no three.js found on the page: it created no scene and no renderer.${raised}`;
}

/** Runs the page, without moving time unless it must, until what it draws stops changing. */
async function settle(page: Page, errors: readonly string[]): Promise<void> {
  await idle(page);
  let previous = -1;
  let state: State | undefined;
  for (let step = 0; step < MAX_SETTLE; step++) {
    const advance = state && !state.isPerspective ? 100 : 0;
    state = (await page.evaluate(`window.__kinoform.settle(${advance})`)) as State;
    if (state.isPerspective && state.pending === 0 && state.objects === previous) return;
    previous = state.objects;
    await idle(page);
    // Without three there is nothing to wait for.
    if (step >= 10 && !state.scenes && !state.renderers && !state.revision) break;
    if (errors.length && step >= 10 && !state.isPerspective) break;
  }
  if (!state?.isPerspective) throw new Error(whyNothing(state!, errors));
}

async function within<T>(promise: Promise<T>, milliseconds: number, message: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, fail) => (timer = setTimeout(() => fail(new Error(message)), milliseconds)));
  try {
    return await Promise.race([promise, late]);
  } finally {
    clearTimeout(timer);
  }
}

/** Opens the page in a fresh headless Chrome and records its main scene. */
export async function capture(target: Target, { duration, fps }: CaptureOptions): Promise<Recording> {
  const browser = await launch();
  try {
    const context = await browser.newContext({ viewport: VIEWPORT, acceptDownloads: false, serviceWorkers: 'block' });
    const page = await context.newPage();
    const errors: string[] = [];
    let copies = false;
    page.on('pageerror', (error) => void (errors.length < 5 && errors.push(oneLine(error))));
    page.on('console', (entry) => void (copies ||= entry.text().includes('Multiple instances of Three.js')));
    page.on('dialog', (dialog) => void dialog.dismiss());
    for (const script of SCRIPTS) {
      await page.addInitScript({ path: fileURLToPath(new URL(script, import.meta.url)) });
    }
    await open(page, target);
    const frames = Math.round(duration * fps) + 1;
    const work = async (): Promise<unknown> => {
      await settle(page, errors);
      return page.evaluate(`window.__kinoform.record(${frames}, ${fps})`);
    };
    const data = await within(work(), RECORD_MS, `the page did not finish in ${RECORD_MS / 1000} s: it is too slow or stuck in a loop`)
      .catch((error: unknown) => {
        throw new Error(oneLine(error).replace(/^page\.evaluate: (Error: )?/, ''));
      });
    const recording = readRecording(data);
    recording.errors = errors.map((error) => clean(error, 200));
    if (copies) recording.notes.push('copies');
    return recording;
  } finally {
    await browser.close();
  }
}
