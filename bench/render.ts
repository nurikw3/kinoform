/**
 * Draws storyboards in Chrome without any Kinoform marks. Scene code runs only inside the browser,
 * which can reach nothing but this machine (127.0.0.1).
 */
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { chromium } from 'playwright-core';
import type { Browser } from 'playwright-core';
import { createServer } from 'vite';
import { BENCH, DATA, ENGINE, heavy, readJson, sceneFile, writeJson } from './exec.ts';

const PAGE = `<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,">
<style>body{margin:0;background:#fff}#sheet{display:inline-grid;grid-template-columns:repeat(4,400px);gap:6px;padding:6px;background:#fff}canvas{display:block}</style>
<main id="sheet"></main><script type="module" src="/bench-sheet.ts"></script>`;

export const sheetFile = (hash: string): string => join(DATA, 'sheets', `${hash}.png`);

async function open(): Promise<{ browser: Browser; url: string; close: () => Promise<void> }> {
  const root = join(DATA, 'render-engine');
  if (!existsSync(root)) {
    // Renamed when done, so that an interrupted copy is not used.
    const copying = `${root}.copying`;
    rmSync(copying, { recursive: true, force: true });
    cpSync(ENGINE, copying, { recursive: true, verbatimSymlinks: true });
    renameSync(copying, root);
  }
  writeFileSync(join(root, 'bench-sheet.html'), PAGE);
  writeFileSync(join(root, 'bench-sheet.ts'), readFileSync(join(BENCH, 'sheet.page.ts')));
  const server = await createServer({
    root, configFile: false, logLevel: 'silent',
    resolve: { dedupe: ['three', '@dimforge/rapier3d-compat'], preserveSymlinks: true },
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { host: '127.0.0.1', port: 0, hmr: false, watch: null, fs: { allow: [root, join(DATA, 'scenes')] } },
  });
  await server.listen();
  const browser = await chromium.launch({
    channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
  });
  const { port } = server.httpServer!.address() as { port: number };
  return {
    browser,
    url: `http://127.0.0.1:${port}/bench-sheet.html`,
    close: async () => {
      await browser.close();
      await server.close();
    },
  };
}

async function draw(hash: string): Promise<string | null> {
  mkdirSync(dirname(sheetFile(hash)), { recursive: true });
  const { browser, url, close } = await open();
  try {
    const page = await browser.newPage({ viewport: { width: 1640, height: 900 } });
    await page.addInitScript((v) => void ((window as any).sceneUrl = v), encodeURI(`/@fs${sceneFile(hash)}`));
    await page.goto(url);
    const handle = await page.waitForFunction(() => (window as any).sheetResult, undefined, { timeout: 60_000 });
    const { error } = (await handle.jsonValue()) as { error: string | null };
    if (!error) await page.locator('#sheet').screenshot({ path: sheetFile(hash) });
    return error;
  } catch (error) {
    return String(error).split('\n')[0]!;
  } finally {
    await close();
  }
}

/** One scene at a time, each in its own process and Chrome. Returns those that could not be drawn. */
export async function renderSheets(hashes: readonly string[]): Promise<Record<string, string>> {
  const failed: Record<string, string> = {};
  for (const hash of new Set(hashes)) {
    if (existsSync(sheetFile(hash))) continue;
    const ran = await heavy(process.execPath, [join(BENCH, 'render.ts'), 'sheet', hash], { cwd: DATA, seconds: 180 });
    if (!existsSync(sheetFile(hash))) failed[hash] = ran.stdout.trim() || ran.stderr.slice(-300);
  }
  return failed;
}

/** Stacks labelled sheets into one picture, for people, not for judges. */
async function compose(out: string, title: string, rows: readonly { label: string; hash: string | null }[]): Promise<void> {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1100, height: 600 } });
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const body = rows.map(({ label, hash }) => {
      const image = hash && existsSync(sheetFile(hash))
        ? `<img width="1076" src="data:image/png;base64,${readFileSync(sheetFile(hash)).toString('base64')}">`
        : '<p>no picture: the scene did not run</p>';
      return `<h2>${esc(label)}</h2>${image}`;
    }).join('');
    await page.setContent(`<style>body{margin:12px;font:15px system-ui}h1{font-size:17px}h2{font-size:15px;margin:14px 0 4px}</style><h1>${esc(title)}</h1>${body}`);
    mkdirSync(dirname(out), { recursive: true });
    await page.screenshot({ path: out, fullPage: true, type: 'jpeg', quality: 80 });
  } finally {
    await browser.close();
  }
}

interface Contact {
  out: string;
  title: string;
  rows: readonly { label: string; hash: string | null }[];
}

export async function contactSheet(out: string, title: string, rows: Contact['rows']): Promise<void> {
  const spec = join(DATA, 'contact.json');
  writeJson(spec, { out, title, rows });
  const ran = await heavy(process.execPath, [join(BENCH, 'render.ts'), 'contact', spec], { cwd: DATA, seconds: 180 });
  if (ran.code !== 0) throw new Error(`contact sheet: ${ran.stderr.slice(-500)}`);
}

if (import.meta.main) {
  const [kind, value] = process.argv.slice(2);
  if (kind === 'sheet') {
    const error = await draw(value!);
    if (error) console.log(error);
  } else {
    const { out, title, rows } = readJson<Contact>(value!)!;
    await compose(out, title, rows);
  }
}
