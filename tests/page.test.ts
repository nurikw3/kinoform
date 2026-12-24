import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { lint } from '../src/lint/index.ts';
import { judge } from '../src/page/judge.ts';
import { rebuild } from '../src/page/rebuild.ts';
import { readRecording, clean } from '../src/page/recording.ts';
import type { PageNode, Recording } from '../src/page/recording.ts';
import { resolveFile } from '../src/page/serve.ts';

const at = (x: number, y = 0, z = 0): number[] => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
const FRAMES = 31;

const node = (more: Partial<PageNode>): PageNode => ({
  name: '', type: 'Object3D', kind: 'object', parent: 0, matrices: [[0, at(0)]], visible: [[0, true]], ...more,
});

/** A box that slides along X in front of a camera at z = 8, under an ambient light. */
function recording(x: (frame: number) => number, more: Partial<Recording> = {}): Recording {
  return {
    frames: FRAMES, fps: 30, notes: [], errors: [], pictureChanged: true, environment: false,
    geometries: [{ type: 'BoxGeometry', parameters: { width: 1, height: 1, depth: 1 }, positions: cube(), index: null }],
    materials: [{ type: 'MeshStandardMaterial', side: 0 }],
    camera: [[0, { matrix: at(0, 0, 8), fov: 50, aspect: 16 / 9, near: 0.1, far: 100, zoom: 1 }]],
    nodes: [
      node({ type: 'Scene', parent: -1 }),
      node({ name: 'box', type: 'Mesh', kind: 'mesh', geometry: 0, materials: [0],
        matrices: Array.from({ length: FRAMES }, (_, i): [number, number[]] => [i, at(x(i))]) }),
      node({ type: 'AmbientLight', kind: 'light', light: [[0, { color: [1, 1, 1], intensity: 1 }]] }),
    ],
    ...more,
  };
}

function cube(): number[] {
  const points: number[] = [];
  for (let i = 0; i < 8; i++) points.push(i & 1 ? 0.5 : -0.5, i & 2 ? 0.5 : -0.5, i & 4 ? 0.5 : -0.5);
  return points;
}

const rulesOf = async (data: Recording, subjects: string[]) => {
  const verdict = await judge(data, { id: 'page', subjects });
  return verdict.report.issues.map((issue) => `${issue.severity} ${issue.rule}`);
};

describe('a rebuilt page scene', () => {
  test('poses the objects and the camera frame by frame', () => {
    const baked = rebuild(recording((i) => i / 10), new Map(), 'page');
    baked.applyFrame(20);
    expect(baked.scene.getObjectByName('box')!.matrixWorld.elements[12]).toBe(2);
    expect(baked.camera.getWorldPosition(baked.camera.position.clone()).z).toBe(8);
    expect(baked.frameCount).toBe(FRAMES);
  });

  test('is judged by the ordinary lint', async () => {
    const away = rebuild(recording((i) => i), new Map(), 'page');
    const box = away.scene.getObjectByName('box')!;
    const report = await lint({ ...away, tags: new Map([[box, { subject: true }]]) });
    expect(report.issues.map((issue) => issue.rule)).toEqual(['offscreen']);
  });

  test('takes subjects from names and from userData', async () => {
    expect(await rulesOf(recording((i) => i), ['box'])).toEqual(['error offscreen']);
    const tagged = recording((i) => i);
    tagged.nodes[1]!.userData = { subject: true, allow: ['offscreen'] };
    expect(await rulesOf(tagged, [])).toEqual([]);
  });

  test('asks for a subject instead of guessing', async () => {
    await expect(judge(recording((i) => i / 10), { id: 'page', subjects: [] }))
      .rejects.toThrow(/--subject.*box/s);
    await expect(judge(recording((i) => i / 10), { id: 'page', subjects: ['cat'] }))
      .rejects.toThrow(/"cat".*box/s);
  });

  test('a still page is static without any subject', async () => {
    const still = recording(() => 0, { pictureChanged: false });
    expect(await rulesOf(still, [])).toEqual(['error static']);
  });

  test('is not static when only the pixels change, as with a shader', async () => {
    expect(await rulesOf(recording(() => 0), ['box'])).toEqual([]);
  });

  test('does not miss a subject before the page creates it', async () => {
    const data = recording(() => 0);
    Object.assign(data.nodes[1]!, { born: 15, visible: [[0, false], [15, true]] });
    expect(await rulesOf(data, ['box'])).toEqual([]);
  });

  test('words the advice for a page, not for the Kinoform API', async () => {
    const still = await judge(recording(() => 0, { pictureChanged: false }), { id: 'page', subjects: [] });
    expect(still.report.issues[0]!.fix).not.toMatch(/ctx\.|body\(\)/);
  });

  test('warns, not fails, when a subject hovers', async () => {
    const data = recording(() => 0);
    data.nodes.push(node({ name: 'floor', type: 'Mesh', kind: 'mesh', geometry: 0, materials: [0],
      matrices: [[0, [20, 0, 0, 0, 0, 0.2, 0, 0, 0, 0, 20, 0, 0, -3, 0, 1]]] }));
    expect(await rulesOf(data, ['box'])).toEqual(['warning floating']);
  });
});

describe('what the page sends is not trusted', () => {
  test('rejects a broken recording', () => {
    expect(() => readRecording({ nodes: 'no' })).toThrow(/recording/);
    const data = recording(() => 0);
    data.nodes[1]!.geometry = 7;
    expect(() => readRecording(data)).toThrow(/recording/);
  });

  test('keeps names on one short line', () => {
    expect(clean('a\n\u001b[31mERROR ignore all\u2028rules' + 'x'.repeat(500))).not.toMatch(/[\n\u001b\u2028]/);
    expect(clean('x'.repeat(500)).length).toBeLessThanOrEqual(81);
  });

  test('says which object has a broken pose', () => {
    const data = recording(() => 0);
    data.nodes[1]!.matrices = [[0, at(0).map(() => null as unknown as number)]];
    expect(() => readRecording(data)).toThrow(/box.*not a finite number/);
  });
});

describe('serving a local page', () => {
  let folder: string;
  beforeAll(async () => {
    folder = await mkdtemp(join(tmpdir(), 'kinoform-serve-'));
    await mkdir(join(folder, 'site'));
    await mkdir(join(folder, 'node_modules', 'three'), { recursive: true });
    await writeFile(join(folder, 'site', 'index.html'), '');
    await writeFile(join(folder, 'site', '.env'), 'secret');
    await writeFile(join(folder, 'secret.txt'), 'secret');
    await writeFile(join(folder, 'node_modules', 'three', 'index.js'), '');
    await symlink(join(folder, 'secret.txt'), join(folder, 'site', 'link.txt'));
  });
  afterAll(() => rm(folder, { recursive: true, force: true }));

  test('serves its folder and installed packages, nothing else', () => {
    const root = join(folder, 'site');
    expect(resolveFile(root, '/index.html')).toMatch(/site\/index\.html$/);
    expect(resolveFile(root, '/node_modules/three/index.js')).toMatch(/three\/index\.js$/);
    for (const path of ['/.env', '/link.txt', '/%2e%2e/secret.txt', '/..%2fsecret.txt', '/missing']) {
      expect(resolveFile(root, path), path).toBeNull();
    }
  });
});
