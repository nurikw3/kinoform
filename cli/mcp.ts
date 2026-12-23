import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { scenes } from '../src/scenes/index.ts';

const TIMEOUT_MS = 90_000;
const CODE_WARNING = 'A scene file is code: it runs with the permissions of the user.';

interface Run {
  code: number;
  stdout: string;
  stderr: string;
}

// A fresh process each time: Node caches imports, so an edited scene would otherwise stay stale.
function run(script: string, args: readonly string[]): Promise<Run> {
  const path = fileURLToPath(new URL(script, import.meta.url));
  return new Promise((done) => {
    execFile(process.execPath, [path, ...args], { timeout: TIMEOUT_MS, maxBuffer: 16 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (error?.killed) return done({ code: 2, stdout: '', stderr: `the scene did not finish in ${TIMEOUT_MS / 1000} s (an endless loop?)` });
      done({ code: error ? Number(error.code) || 2 : 0, stdout, stderr });
    });
  });
}

function text(value: string, isError = false): CallToolResult {
  return { content: [{ type: 'text', text: value }], isError };
}

const scene = z.string().min(1).describe('id of a built-in scene or path to a .ts scene file (preferably absolute)');
const server = new McpServer({ name: 'kinoform', version: '0.1.0' });

server.registerTool(
  'list_scenes',
  { description: 'Built-in Kinoform scenes (id, title, prompt). Their source is in src/scenes of the Kinoform project.' },
  () => text(JSON.stringify(Object.values(scenes).map(({ id, title, prompt, duration }) => ({ id, title, prompt, duration })))),
);

server.registerTool(
  'lint_scene',
  {
    description: `Call after every edit of a 3D scene. Runs the physics and returns JSON {ok, issues, whatHappened}; check whatHappened against the request, since ok does not mean the requested event took place. Issues cover framing, hidden subjects, overlaps, floating objects, lighting and a scene where nothing moves, each with times in seconds and a fix hint. ${CODE_WARNING}`,
    inputSchema: { scene },
  },
  async ({ scene: spec }) => {
    const { code, stdout, stderr } = await run('./lint.ts', ['--json', '--compact', '--', spec]);
    return code === 0 || code === 1 ? text(stdout.trim()) : text(stderr.trim() || 'lint exited without a message', true);
  },
);

server.registerTool(
  'storyboard',
  {
    description: `Returns a PNG storyboard of the scene (frames labelled with their time, lint errors marked in red). Call it to see the result: composition, colour, motion. Needs Google Chrome. ${CODE_WARNING}`,
    inputSchema: { scene, frames: z.number().int().min(1).max(24).optional().describe('number of frames, 6 by default') },
  },
  async ({ scene: spec, frames = 6 }) => {
    const folder = await mkdtemp(join(tmpdir(), 'kinoform-'));
    try {
      const out = join(folder, 'storyboard.png');
      const { code, stdout, stderr } = await run('./storyboard.ts', ['--out', out, '--frames', String(frames), '--', spec]);
      if (code !== 0) return text(stderr.trim() || 'storyboard exited without a message', true);
      const data = (await readFile(out)).toString('base64');
      const summary = stdout.split('\n').slice(1).join('\n').trim();
      return { content: [{ type: 'image', data, mimeType: 'image/png' }, { type: 'text', text: summary }] };
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  },
);

await server.connect(new StdioServerTransport());
