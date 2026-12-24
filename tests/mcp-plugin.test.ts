import { chmod, cp, mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TOOLS = ['fix_camera', 'lint_page', 'lint_scene', 'list_scenes', 'storyboard'];

// Stands for cli/fix.ts and cli/page.ts: echoes its arguments, exits as STUB_CODE says.
const STUB = `
const code = Number(process.env.STUB_CODE ?? 0);
if (code === 2) console.error('stub failed');
else console.log(JSON.stringify({ args: process.argv.slice(2) }));
process.exitCode = code;
`;

let folder: string;
const clients: Client[] = [];

async function connect(script: string, env: Record<string, string> = {}): Promise<Client> {
  const client = new Client({ name: 'test', version: '1' });
  clients.push(client);
  await client.connect(new StdioClientTransport({
    command: process.execPath,
    args: [script],
    env: { ...(process.env as Record<string, string>), ...env },
  }));
  return client;
}

const toolNames = async (client: Client) => (await client.listTools()).tools.map((tool) => tool.name).sort();

async function call(client: Client, name: string, args: Record<string, unknown>) {
  const result = await client.callTool({ name, arguments: args });
  return { isError: result.isError === true, text: (result.content as { text: string }[])[0]!.text };
}

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), 'kinoform-mcp-'));
});

afterAll(async () => {
  await Promise.all(clients.map((client) => client.close()));
  await rm(folder, { recursive: true, force: true });
});

describe('fix_camera and lint_page', () => {
  let server: string;

  beforeAll(async () => {
    const copy = join(folder, 'stubbed');
    await mkdir(join(copy, 'cli'), { recursive: true });
    await cp(join(ROOT, 'cli/mcp.ts'), join(copy, 'cli/mcp.ts'));
    await writeFile(join(copy, 'cli/fix.ts'), STUB);
    await writeFile(join(copy, 'cli/page.ts'), STUB);
    await writeFile(join(copy, 'package.json'), '{"type":"module"}');
    await symlink(join(ROOT, 'src'), join(copy, 'src'), 'junction');
    await symlink(join(ROOT, 'node_modules'), join(copy, 'node_modules'), 'junction');
    server = join(copy, 'cli/mcp.ts');
  });

  test('pass their arguments to the commands', async () => {
    const client = await connect(server);
    const fix = await call(client, 'fix_camera', { scene: '-odd.ts' });
    expect(JSON.parse(fix.text).args).toEqual(['--json', '--', '-odd.ts']);
    const page = await call(client, 'lint_page', { url: 'http://localhost:1/', subjects: ['ball', 'pin'], duration: 4 });
    expect(JSON.parse(page.text).args).toEqual(['--json', '--subject', 'ball,pin', '--duration', '4', 'http://localhost:1/']);
    const plain = await call(client, 'lint_page', { url: 'file:///x.html' });
    expect(JSON.parse(plain.text).args).toEqual(['--json', 'file:///x.html']);
  });

  test('treat exit code 1 as a report and 2 as a failure', async () => {
    const found = await call(await connect(server, { STUB_CODE: '1' }), 'lint_page', { url: 'http://localhost:1/' });
    expect(found.isError).toBe(false);
    const failed = await call(await connect(server, { STUB_CODE: '2' }), 'fix_camera', { scene: 'a.ts' });
    expect(failed).toEqual({ isError: true, text: 'stub failed' });
  });

  test('lint_page refuses what is not a URL', async () => {
    const result = await call(await connect(server), 'lint_page', { url: '--help' });
    expect(result.isError).toBe(true);
  });
});

describe('plugin launcher', () => {
  test('starts the server of a checkout with packages', async () => {
    expect(await toolNames(await connect(join(ROOT, 'scripts/mcp-launcher.mjs')))).toEqual(TOOLS);
  });

  test.skipIf(process.platform === 'win32')('installs into the data folder once, for two sessions at once', async () => {
    const plugin = join(folder, 'plugin');
    for (const path of ['cli', 'src', 'scripts', 'package.json', 'package-lock.json']) {
      await cp(join(ROOT, path), join(plugin, path), { recursive: true });
    }
    // A fake npm: talks on stdout like the real one and provides the project's packages.
    const bin = join(folder, 'bin');
    await mkdir(bin);
    await writeFile(join(bin, 'npm'), `#!/bin/sh\necho "added 1 package"\nln -s "${join(ROOT, 'node_modules')}" node_modules\n`);
    await chmod(join(bin, 'npm'), 0o755);
    const data = join(folder, 'data');
    const env = { CLAUDE_PLUGIN_DATA: data, PATH: `${bin}${delimiter}${process.env.PATH}` };
    const launcher = join(plugin, 'scripts/mcp-launcher.mjs');

    const both = await Promise.all([connect(launcher, env), connect(launcher, env)]);
    expect(await Promise.all(both.map(toolNames))).toEqual([TOOLS, TOOLS]);
    const made = (await readdir(data)).filter((name) => name.startsWith('app-'));
    expect(made).toHaveLength(1);
    expect(await readFile(join(data, 'install.log'), 'utf8')).toContain('added 1 package');

    await writeFile(join(bin, 'npm'), '#!/bin/sh\nexit 1\n');
    expect(await toolNames(await connect(launcher, env))).toEqual(TOOLS);
  });
});
