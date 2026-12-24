// Starts the MCP server of the installed plugin. Plain JavaScript, so that an old Node can still
// run it and say what is wrong. Nothing here may write to stdout: it carries the MCP protocol.
//
// Claude Code installs the npm dependencies of a plugin by itself. When that was skipped, failed or
// left a package out, the code is copied into the plugin's data folder and installed there.
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  cpSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, rmSync, statSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const MIN_NODE = 26;
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SELF = fileURLToPath(import.meta.url);
const CODE = ['cli', 'src', 'public', 'package.json', 'package-lock.json', 'storyboard.html', 'tsconfig.json'];
const STALE_MS = 14 * 24 * 60 * 60 * 1000;

function fail(message) {
  process.stderr.write(`Kinoform: ${message}\n`);
  process.exit(1);
}

const manifest = () => JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));

// The storyboard needs vite, wherever package.json lists it.
function isComplete(folder) {
  return [...Object.keys(manifest().dependencies), 'vite']
    .every((name) => existsSync(join(folder, 'node_modules', name, 'package.json')));
}

/** A folder name that changes with any file that goes into it. */
function fingerprint() {
  const hash = createHash('sha256');
  const add = (path) => {
    const full = join(ROOT, path);
    if (!existsSync(full)) return;
    if (statSync(full).isDirectory()) for (const name of readdirSync(full).sort()) add(join(path, name));
    else hash.update(path).update(readFileSync(full));
  };
  CODE.forEach(add);
  return hash.digest('hex').slice(0, 16);
}

/** Builds the folder aside and renames it into place, so sessions started together cannot clash. */
function install(app) {
  const building = `${app}.tmp-${process.pid}`;
  rmSync(building, { recursive: true, force: true });
  mkdirSync(building, { recursive: true });
  for (const path of CODE) {
    if (existsSync(join(ROOT, path))) cpSync(join(ROOT, path), join(building, path), { recursive: true });
  }
  const omit = manifest().dependencies.vite ? ['--omit=dev'] : [];
  const npm = spawnSync('npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund', ...omit], {
    cwd: building,
    stdio: ['ignore', 2, 2],
    shell: process.platform === 'win32',
  });
  if (npm.status !== 0) {
    rmSync(building, { recursive: true, force: true });
    fail(`npm ci failed (${npm.error?.message ?? `exit code ${npm.status}`})`);
  }
  try {
    renameSync(building, app);
  } catch (error) {
    // Another session finished first: its folder is as good as this one.
    rmSync(building, { recursive: true, force: true });
    if (!isComplete(app)) fail(`could not create ${app}: ${error.message}`);
  }
}

function removeStale(data, keep) {
  for (const name of readdirSync(data)) {
    const path = join(data, name);
    if (name.startsWith('app-') && path !== keep && Date.now() - statSync(path).mtimeMs > STALE_MS) {
      rmSync(path, { recursive: true, force: true });
    }
  }
}

/** The installer is detached: if Claude Code gives up waiting, it still finishes for the next start. */
async function installedCopy() {
  const data = process.env.CLAUDE_PLUGIN_DATA || join(homedir(), '.cache', 'kinoform');
  const app = join(data, `app-${fingerprint()}`);
  if (isComplete(app)) return app;
  mkdirSync(data, { recursive: true });
  const log = join(data, 'install.log');
  process.stderr.write(`Kinoform: first start, installing packages (log: ${log})\n`);
  const out = openSync(log, 'a');
  const child = spawn(process.execPath, [SELF, '--install', app], { detached: true, stdio: ['ignore', out, out] });
  const code = await new Promise((done) => child.on('close', done));
  if (code !== 0) {
    fail(`could not install the packages. Check the network and that npm works, then reconnect in /mcp. Log: ${log}`);
  }
  removeStale(data, app);
  return app;
}

if (Number(process.versions.node.split('.')[0]) < MIN_NODE) {
  fail(`Node ${MIN_NODE} or newer is needed, but "node" here is ${process.version}. Install it and restart Claude Code.`);
}
if (process.argv[2] === '--install') {
  install(process.argv[3]);
} else {
  const app = isComplete(ROOT) ? ROOT : await installedCopy();
  await import(pathToFileURL(join(app, 'cli', 'mcp.ts')).href);
}
