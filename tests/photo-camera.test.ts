import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PerspectiveCamera, Vector3 } from 'three';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { corners, fitCamera, onPlane, project } from '../src/storyboard/fit.ts';
import type { Camera, FitInput, Point } from '../src/storyboard/fit.ts';

const CLI = fileURLToPath(new URL('../cli/photo-camera.ts', import.meta.url));
const ASPECT = 4 / 3;
const SURFACE = 0.75;
const truth: Camera = { position: [0.3, 1.35, 0.9], yaw: 0.25, pitch: -0.55, roll: 0.02, fov: 46 };

function marks(turn: number, depth: number | null): FitInput {
  const see = (world: [number, number, number]): Point => project(truth, ASPECT, world)!;
  return {
    aspect: ASPECT,
    surface: SURFACE,
    rectangle: { size: [0.21, depth], corners: corners(0.21, 0.297, turn, SURFACE).map(see) as [Point, Point, Point, Point] },
    edges: {
      x: [[see([-0.6, SURFACE, -0.4]), see([0.4, SURFACE, -0.4])], [see([-0.5, SURFACE, 0.25]), see([0.3, SURFACE, 0.25])]],
      z: [[see([-0.6, SURFACE, -0.4]), see([-0.6, SURFACE, 0.2])]],
    },
  };
}

describe('camera from a photo', () => {
  test('projects like a three.js camera', () => {
    const camera = new PerspectiveCamera(truth.fov, ASPECT);
    camera.position.set(...truth.position);
    camera.rotation.set(truth.pitch, truth.yaw, truth.roll, 'YXZ');
    camera.updateMatrixWorld(true);
    const world = new Vector3(0.2, 0.8, -0.1);
    const seen = world.clone().project(camera);
    const [u, v] = project(truth, ASPECT, [world.x, world.y, world.z])!;
    expect(u).toBeCloseTo((seen.x + 1) / 2, 6);
    expect(v).toBeCloseTo((1 - seen.y) / 2, 6);
  });

  test('finds the camera from exact marks', () => {
    const fit = fitCamera(marks(0.17, 0.297));
    expect(fit.error).toBeLessThan(0.002);
    expect(fit.turn).toBeCloseTo(0.17, 1);
    fit.camera.position.forEach((value, i) => expect(Math.abs(value - truth.position[i]!)).toBeLessThan(0.05));
    expect(Math.abs(fit.camera.fov - truth.fov)).toBeLessThan(2);
  });

  test('finds an unknown depth of the rectangle', () => {
    expect(Math.abs(fitCamera(marks(0.17, null)).depth - 0.297)).toBeLessThan(0.02);
  });

  test('does not place what is above the horizon', () => {
    expect(onPlane(truth, ASPECT, [0.5, -2], SURFACE)).toBeNull();
  });
});

describe('cli/photo-camera.ts', () => {
  let folder: string;
  const run = (name: string): Promise<{ code: number; stdout: string; stderr: string }> =>
    new Promise((done) => {
      execFile(process.execPath, [CLI, join(folder, name)], (error, stdout, stderr) =>
        done({ code: error ? Number(error.code) : 0, stdout, stderr }));
    });

  beforeAll(async () => {
    folder = await mkdtemp(join(tmpdir(), 'kinoform-marks-'));
    const things = { mug: { base: project(truth, ASPECT, [0.2, SURFACE, 0]), top: project(truth, ASPECT, [0.2, 0.85, 0]) } };
    // A 0.2 x 0.04 x 0.14 box turned by 0.3, seen at the corners of its top face.
    const [c, s] = [Math.cos(0.3), Math.sin(0.3)];
    const top = [[-0.1, -0.07], [0.1, -0.07], [0.1, 0.07], [-0.1, 0.07]].map(([x, z]) =>
      project(truth, ASPECT, [-0.3 + x! * c + z! * s, SURFACE + 0.04, z! * c - x! * s]));
    Object.assign(things, { book: { corners: top, height: 0.04 } });
    await writeFile(join(folder, 'good.json'), JSON.stringify({ ...marks(0, 0.297), things }));
    await writeFile(join(folder, 'bad.json'), '{ "aspect": 1.3, "surface": 0.75 }');
  });
  afterAll(() => rm(folder, { recursive: true, force: true }));

  test('prints the camera and where things stand, with their height', async () => {
    const result = await run('good.json');
    expect(result.code).toBe(0);
    expect(result.stdout).toContain('camera.position.set(');
    expect(result.stdout).toMatch(/book: box 0\.(19|20)\d x 0\.040 x 0\.1[34]\d, position \(-0\.(29|30)\d, 0\.770, -?0\.0\d\d\), rotation\.y = 0\.(29|30)\d/);
    expect(result.stdout).toMatch(/mug: x 0\.(19|20)\d, z -?0\.0\d\d, height 0\.(09|10)\d/);
  });

  test.each([
    ['bad.json', 'rectangle.size'],
    ['none.json', 'could not read'],
  ])('reports %s', async (name, message) => {
    const result = await run(name);
    expect(result.code).toBe(2);
    expect(result.stderr).toContain(message);
  });
});
