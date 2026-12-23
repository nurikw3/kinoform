import {
  AmbientLight, DirectionalLight, HemisphereLight, MeshBasicMaterial, MeshStandardMaterial, PointLight, SpotLight,
} from 'three';
import type { Light, Mesh } from 'three';
import { describe, expect, test } from 'vitest';
import type { ObjectTag } from '../src/core/types.ts';
import { box, issuesOf, issuesOfStill, testScene } from './helpers/scene.ts';
import { lint } from '../src/lint/index.ts';

function lit(lights: Light[], tag: ObjectTag = { subject: true }) {
  const t = testScene({ lights: false });
  const hero = box('hero', [1, 1, 1], [0, 0.5, 0]);
  t.add(hero, 'dynamic', tag);
  if (lights.length) t.scene.add(...lights);
  return { t, hero };
}

describe('lighting', () => {
  test('reports a scene without lights', async () => {
    const issues = await issuesOf(lit([]).t.bake(), 'lighting');
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ severity: 'error', value: 0, start: 0, end: 2 });
  });

  test('reports a nearly black subject and accepts a dim one', async () => {
    const dark = await issuesOf(lit([new AmbientLight(0xffffff, 0.04)]).t.bake(), 'lighting');
    expect(dark[0]?.objects).toEqual(['hero']);
    expect(dark[0]?.value).toBeCloseTo(0.04 / Math.PI, 4);
    expect(await issuesOf(lit([new AmbientLight(0xffffff, 0.08)]).t.bake(), 'lighting')).toEqual([]);
  });

  test('applies point light falloff', async () => {
    const lamp = new PointLight(0xffffff, 10);
    lamp.position.set(0, 3, 3);
    expect(await issuesOf(lit([lamp]).t.bake(), 'lighting')).toEqual([]);
    const far = new PointLight(0xffffff, 10);
    far.position.set(0, 30, 30);
    expect(await issuesOf(lit([far]).t.bake(), 'lighting')).toHaveLength(1);
  });

  test('applies the spot cone', async () => {
    const spot = new SpotLight(0xffffff, 100, 0, 0.3);
    spot.position.set(0, 5, 3);
    spot.target.position.set(0, 0.5, 0);
    spot.target.updateMatrixWorld();
    expect(await issuesOf(lit([spot]).t.bake(), 'lighting')).toEqual([]);
    const away = new SpotLight(0xffffff, 100, 0, 0.3);
    away.position.set(0, 5, 3);
    away.target.position.set(20, 5, 3);
    away.target.updateMatrixWorld();
    expect(await issuesOf(lit([away]).t.bake(), 'lighting')).toHaveLength(1);
  });

  test('counts directional and hemisphere lights', async () => {
    const sun = new DirectionalLight(0xffffff, 1);
    sun.position.set(0, 1, 1);
    expect(await issuesOf(lit([sun]).t.bake(), 'lighting')).toEqual([]);
    expect(await issuesOf(lit([new HemisphereLight(0xffffff, 0x000000, 1)]).t.bake(), 'lighting')).toEqual([]);
  });

  test('accepts a subject lit only from behind', async () => {
    const sun = new DirectionalLight(0xffffff, 1);
    sun.position.set(0, 0, -5);
    expect(await issuesOf(lit([sun]).t.bake(), 'lighting')).toEqual([]);
  });

  test('treats emissive and basic materials as lit', async () => {
    for (const material of [new MeshBasicMaterial(), new MeshStandardMaterial({ emissive: 0xff0000 })]) {
      const { t, hero } = lit([]);
      (hero as Mesh).material = material;
      expect((await lint(t.bake())).issues.filter((i) => i.rule === 'lighting')).toEqual([]);
    }
  });

  test('respects allow', async () => {
    const { t } = lit([new AmbientLight(0xffffff, 0.01)], { subject: true, allow: ['lighting'] });
    expect(await issuesOf(t.bake(), 'lighting')).toEqual([]);
  });
});

describe('report', () => {
  test('is sorted by start time and carries the scene id', async () => {
    const t = testScene();
    const a = box('a', [1, 1, 1], [0, 0.5, 0]);
    t.add(a, undefined, { subject: true });
    t.add(box('b', [1, 1, 1], [2, 2, 0]), undefined, {});
    const report = await lint(t.bake((k) => { a.position.x = k >= 30 ? 30 : 0; }));
    expect(report.sceneId).toBe('test');
    expect(report.ok).toBe(false);
    const starts = report.issues.map((i) => i.start);
    expect(starts).toEqual([...starts].sort((x, y) => x - y));
  });

  test('lints 15 bodies over 150 frames well under 1 s', async () => {
    const t = testScene();
    const bodies = Array.from({ length: 15 }, (_, i) => box(`b${i}`, [0.4, 0.4, 0.4], [i * 0.5 - 3.5, 0.2, 0]));
    bodies.forEach((body) => t.add(body, 'dynamic', { subject: true }));
    const baked = t.bake(() => {}, 149 / 30);
    await lint(baked);
    const started = performance.now();
    expect(await issuesOfStill(baked)).toEqual([]);
    expect(performance.now() - started).toBeLessThan(500);
  });
});
