import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { crc32, deflateSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';

const STORYBOARD = fileURLToPath(new URL('../cli/storyboard.ts', import.meta.url));

const SCENE = `
import { BoxGeometry, DirectionalLight, Mesh, MeshStandardMaterial } from 'three';

export default {
  id: 'tmp-photo', title: 'box', prompt: 'box', duration: 1, fps: 30, aspect: 4 / 3,
  build({ scene, camera, body }) {
    const cube = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial());
    cube.name = 'crate';
    body(cube, { type: 'fixed' });
    scene.add(cube, new DirectionalLight(0xffffff, 3));
    camera.position.set(0, 0, 5);
  },
};
`;

/** Coloured copies, and a big helper box in front of everything that is never drawn. */
const COPIES = SCENE
  .replace('import { BoxGeometry,', 'import { BoxGeometry, Color, InstancedMesh, Matrix4, MeshBasicMaterial,')
  .replace("camera.position", `const copies = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial(), 1);
    copies.name = 'copies';
    copies.setMatrixAt(0, new Matrix4().makeTranslation(1.5, 0, 0));
    copies.setColorAt(0, new Color(0.2, 0.5, 0.1));
    const helper = new Mesh(new BoxGeometry(9, 9, 0.1), new MeshBasicMaterial({ visible: false }));
    helper.name = 'helper';
    helper.position.z = 2;
    scene.add(copies, helper);
    camera.position`);

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}

/** A plain grey picture. */
function png(width: number, height: number): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 0, 0, 0, 0], 8);
  const rows = Buffer.alloc((width + 1) * height, 128);
  for (let y = 0; y < height; y++) rows[y * (width + 1)] = 0;
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', header), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** An 8x4 JPEG whose EXIF data says to turn it a quarter, as phones do for upright pictures. */
const TURNED_JPEG_BASE64 =
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAAEAAgBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAAv/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AN//Z';

function turnedJpeg(): Buffer {
  const plain = Buffer.from(TURNED_JPEG_BASE64, 'base64');
  // APP1: "Exif", a big-endian TIFF with the one tag Orientation = 6.
  const exif = Buffer.from(
    'ffe1002245786966000' + '04d4d002a000000080001011200030000000100060000' + '00000000', 'hex',
  );
  return Buffer.concat([plain.subarray(0, 2), exif, plain.subarray(2)]);
}

let folder: string;
const file = (name: string): string => join(folder, name);

type Result = { code: number; stdout: string; stderr: string };

const compare = (...args: string[]): Promise<Result> => compareScene('scene.ts', ...args);

function compareScene(scene: string, ...args: string[]): Promise<Result> {
  return new Promise((done) => {
    execFile(process.execPath, [STORYBOARD, file(scene), ...args], (error, stdout, stderr) =>
      done({ code: error ? Number(error.code) : 0, stdout, stderr }));
  });
}

const sizeOf = async (path: string): Promise<[number, number]> => {
  const data = await readFile(path);
  return [data.readUInt32BE(16), data.readUInt32BE(20)];
};

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), 'kinoform-photo-'));
  await writeFile(file('scene.ts'), SCENE);
  await writeFile(file('wide #1.png'), png(4000, 3000));
  await writeFile(file('tall.png'), png(900, 1600));
  await writeFile(file('turned.jpg'), turnedJpeg());
  await writeFile(file('note.jpg'), 'not a picture');
  await writeFile(file('broken.png'), png(10, 10).subarray(0, 30));
  await symlink(file('wide #1.png'), file('link.png'));
});

afterAll(() => rm(folder, { recursive: true, force: true }));

describe('cli/storyboard.ts --photo', () => {
  test('writes a two-column sheet for a large landscape photo and tells where objects are', async () => {
    const result = await compare('--photo', file('wide #1.png'), '--out', file('wide.png'));
    expect(result.stderr).not.toContain('Error');
    expect(result.code).toBe(0);
    expect(result.stdout).toContain('The photo is 4000x3000');
    expect(result.stdout).not.toContain('Set aspect');
    // A 1 m cube 5 m away, seen with fov 50: its near face is 0.24 of the frame high.
    expect(result.stdout).toMatch(/crate: x 0\.41-0\.59, y 0\.38-0\.62/);
    const [width, height] = await sizeOf(file('wide.png'));
    expect(width).toBeGreaterThan(1500);
    expect(width).toBeLessThan(1600);
    expect(height).toBeGreaterThan(1100);
  });

  test('finds coloured copies and ignores what is never drawn', async () => {
    await writeFile(file('copies.ts'), COPIES);
    const result = await compareScene('copies.ts', '--photo', file('wide #1.png'), '--out', file('copies.png'));
    expect(result.stdout).toMatch(/copies: x 0\.\d+-0\.\d+/);
    expect(result.stdout).toMatch(/crate: x 0\.41-0\.59/);
    expect(result.stdout).not.toContain('helper');
  });

  test('puts the panels of an upright photo in one row and asks to match the aspect', async () => {
    const result = await compare('--photo', file('tall.png'), '--out', file('tall-sheet.png'));
    expect(result.code).toBe(0);
    expect(result.stdout).toContain('Set aspect: 900 / 1600');
    const [width, height] = await sizeOf(file('tall-sheet.png'));
    expect(width).toBeGreaterThan(1500);
    expect(height).toBeLessThan(1100);
  });

  test('turns a JPEG as its EXIF data says', async () => {
    const result = await compare('--photo', file('turned.jpg'), '--out', file('turned-sheet.png'));
    expect(result.stderr).not.toContain('Error');
    expect(result.stdout).toContain('The photo is 4x8');
  });

  test.each([
    ['a missing file', 'none.png', 'no photo file'],
    ['a file that is not a picture', 'note.jpg', 'must be a PNG or JPEG'],
    ['a damaged picture', 'broken.png', 'could not be decoded'],
  ])('reports %s', async (_, name, message) => {
    const result = await compare('--photo', file(name), '--out', file('x.png'));
    expect(result.code).toBe(2);
    expect(result.stderr).toContain(message);
    expect(result.stderr).not.toContain('    at ');
  });

  test('refuses to overwrite the photo, also through a link', async () => {
    const before = await readFile(file('wide #1.png'));
    const result = await compare('--photo', file('link.png'), '--out', file('wide #1.png'));
    expect(result.code).toBe(2);
    expect(result.stderr).toContain('overwrite');
    expect(await readFile(file('wide #1.png'))).toEqual(before);
  });

  test('is offered by the storyboard tool of the MCP server', async () => {
    const client = new Client({ name: 'test', version: '1' });
    const server = fileURLToPath(new URL('../cli/mcp.ts', import.meta.url));
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [server] }));
    try {
      const result = await client.callTool({ name: 'storyboard', arguments: { scene: file('scene.ts'), photo: file('tall.png') } });
      expect(result.content).toMatchObject([{ type: 'image' }, { text: expect.stringContaining('crate: x ') }]);
    } finally {
      await client.close();
    }
  });

  test('does not take --frames', async () => {
    const result = await compare('--photo', file('tall.png'), '--frames', '3');
    expect(result.code).toBe(2);
    expect(result.stderr).toContain('--frames');
  });
});
