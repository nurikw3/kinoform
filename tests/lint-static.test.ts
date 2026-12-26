import { Fog, MeshStandardMaterial, PointLight } from 'three';
import type { Mesh } from 'three';
import { describe, expect, test } from 'vitest';
import { lint } from '../src/lint/index.ts';
import { box, issuesOf, testScene } from './helpers/scene.ts';

function still() {
  const t = testScene();
  const cube = t.add(box('cube', [0.5, 0.5, 0.5], [0, 0.25, 0]), 'dynamic');
  return { t, cube };
}

describe('static', () => {
  test('reports one error when nothing moves', async () => {
    const report = await lint(still().t.bake());
    expect(report.issues).toHaveLength(1);
    expect(report.issues[0]).toMatchObject({ rule: 'static', severity: 'error', objects: [], start: 0, end: 2 });
    expect(report.ok).toBe(false);
  });

  test('ignores movement of something that is never visible', async () => {
    const { t, cube } = still();
    cube.visible = false;
    expect(await issuesOf(t.bake((k) => { cube.position.x = k; }), 'static')).toHaveLength(1);
  });

  test.each([
    ['moves', (o: ReturnType<typeof still>, k: number) => { o.cube.position.x = k / 100; }],
    ['rotates', (o: ReturnType<typeof still>, k: number) => { o.cube.rotation.y = k / 100; }],
    ['scales', (o: ReturnType<typeof still>, k: number) => { o.cube.scale.y = 1 + k / 100; }],
    ['appears', (o: ReturnType<typeof still>, k: number) => { o.cube.visible = k > 30; }],
    ['is filmed by a moving camera', (o: ReturnType<typeof still>, k: number) => { o.t.camera.position.x = k / 100; }],
    ['is zoomed in on', (o: ReturnType<typeof still>, k: number) => { o.t.camera.fov = 50 - k / 10; }],
  ])('stays silent when the object %s', async (_, pose) => {
    const scene = still();
    expect(await issuesOf(scene.t.bake((k) => pose(scene, k)), 'static')).toEqual([]);
  });

  test('sees a change in optical zoom', async () => {
    const { t } = still();
    expect(await issuesOf(t.bake((k) => { t.camera.zoom = 1 + k / 60; }), 'static')).toEqual([]);
  });

  test('stays static when zoom and fov keep the same view', async () => {
    const { t } = still();
    const halfAngle = Math.tan(t.camera.fov * Math.PI / 360);
    const baked = t.bake((k) => {
      t.camera.zoom = 1 + k / 60;
      t.camera.fov = Math.atan(halfAngle * t.camera.zoom) * 360 / Math.PI;
    });
    expect(await issuesOf(baked, 'static')).toHaveLength(1);
  });

  test('stays silent when only a light moves, or the scene allows it', async () => {
    const { t } = still();
    const lamp = new PointLight();
    t.scene.add(lamp);
    expect(await issuesOf(t.bake((k) => { lamp.position.x = k; }), 'static')).toEqual([]);

    const u = still();
    u.t.tags.set(u.cube, { allow: ['static'] });
    expect(await issuesOf(u.t.bake(), 'static')).toEqual([]);
  });
});

describe('static: changes of look', () => {
  const lit = () => {
    const { t, cube } = still();
    const lamp = new PointLight(0xffffff, 1);
    t.scene.add(lamp);
    t.scene.fog = new Fog(0x000000, 5, 50);
    return { t, cube: cube as Mesh, material: (cube as Mesh).material as MeshStandardMaterial, lamp };
  };

  test.each([
    ['a light dims', (s: ReturnType<typeof lit>, k: number) => { s.lamp.intensity = 1 + k / 60; }],
    ['a light changes colour', (s: ReturnType<typeof lit>, k: number) => { s.lamp.color.setRGB(1, 1 - k / 100, 1); }],
    ['a colour changes', (s: ReturnType<typeof lit>, k: number) => { s.material.color.setRGB(k / 100, 0, 0); }],
    ['a glow pulses', (s: ReturnType<typeof lit>, k: number) => { s.material.emissiveIntensity = k / 60; }],
    ['something fades', (s: ReturnType<typeof lit>, k: number) => { s.material.opacity = 1 - k / 100; }],
    ['a material is swapped', (s: ReturnType<typeof lit>, k: number) => {
      if (k === 40) s.cube.material = new MeshStandardMaterial({ color: 0x00ff00 });
    }],
    ['the fog thickens', (s: ReturnType<typeof lit>, k: number) => { (s.t.scene.fog as Fog).near = 5 - k / 30; }],
    ['vertices move', (s: ReturnType<typeof lit>, k: number) => {
      const position = s.cube.geometry.getAttribute('position');
      position.setY(0, 0.25 + k / 100);
      position.needsUpdate = true;
    }],
  ])('stays silent when %s', async (_, change) => {
    const s = lit();
    expect(await issuesOf(s.t.bake((k) => change(s, k)), 'static')).toEqual([]);
  });

  test('is not fooled by vertices rewritten with the same values', async () => {
    const s = lit();
    const baked = s.t.bake(() => { s.cube.geometry.getAttribute('position').needsUpdate = true; });
    expect(await issuesOf(baked, 'static')).toHaveLength(1);
  });
});
