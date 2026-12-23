import { CylinderGeometry, Group, MeshBasicMaterial, PlaneGeometry, SphereGeometry, TorusGeometry } from 'three';
import { describe, expect, test } from 'vitest';
import { box, issuesOf, mesh, testScene } from './helpers/scene.ts';
import type { TestScene } from './helpers/scene.ts';

function pair(overlap: number): TestScene {
  const t = testScene();
  t.add(box('crate_a', [1, 1, 1], [0, 0.5, 0]), 'dynamic');
  t.add(box('crate_b', [1, 1, 1], [1 - overlap, 0.5, 0]), 'dynamic');
  return t;
}

const SUBJECT = { subject: true };

describe('penetration', () => {
  test('reports two bodies overlapping deeper than 2 cm', async () => {
    const issues = await issuesOf(pair(0.05).bake(), 'penetration');
    expect(issues).toHaveLength(1);
    expect(issues[0]?.value).toBeCloseTo(0.05, 3);
    expect([...(issues[0]?.objects ?? [])].sort()).toEqual(['crate_a', 'crate_b']);
    expect(issues[0]?.fix).toMatch(/0\.05 m/);
    expect(issues[0]).toMatchObject({ start: 0, end: 2 });
  });

  test('stays silent for a 1.5 cm overlap', async () => {
    expect(await issuesOf(pair(0.015).bake(), 'penetration')).toEqual([]);
  });

  test('respects allow on either object and on an ancestor', async () => {
    const t = pair(0.3);
    t.tags.set(t.scene.getObjectByName('crate_b')!, { allow: ['penetration'] });
    expect(await issuesOf(t.bake(), 'penetration')).toEqual([]);

    const u = testScene();
    const group = new Group();
    group.add(box('part', [1, 1, 1], [0, 0.5, 0]));
    u.add(group, undefined, { subject: true, allow: ['penetration'] });
    u.add(box('crate', [1, 1, 1], [0.5, 0.5, 0]), 'dynamic');
    expect(await issuesOf(u.bake(), 'penetration')).toEqual([]);
  });

  test('uses world scale', async () => {
    const t = pair(-0.2);
    t.scene.getObjectByName('crate_a')!.scale.set(1.6, 1, 1);
    const issues = await issuesOf(t.bake(), 'penetration');
    expect(issues[0]?.value).toBeCloseTo(0.1, 3);
  });

  test('ignores a wheel touching an axle', async () => {
    const t = testScene();
    const axle = mesh('axle', new CylinderGeometry(0.05, 0.05, 1, 32), [0, 0.5, 0]);
    axle.rotation.z = Math.PI / 2;
    const wheel = mesh('wheel', new CylinderGeometry(0.3, 0.3, 0.1, 32), [0.55, 0.5, 0]);
    wheel.rotation.z = Math.PI / 2;
    t.add(axle, undefined, SUBJECT);
    t.add(wheel, undefined, SUBJECT);
    expect(await issuesOf(t.bake(), 'penetration')).toEqual([]);
  });

  test('handles geometry rotated in place', async () => {
    const t = testScene();
    const geometry = new CylinderGeometry(0.05, 0.05, 2, 32).rotateZ(Math.PI / 2);
    t.add(mesh('rod', geometry, [0, 1, 0]), undefined, SUBJECT);
    t.add(box('near', [0.2, 0.2, 0.2], [0, 1.6, 0]), undefined, SUBJECT);
    t.add(box('hit', [0.2, 0.2, 0.2], [0.8, 1, 0]), 'dynamic');
    const issues = await issuesOf(t.bake(), 'penetration');
    expect(issues.map((i) => [...i.objects].sort())).toEqual([['hit', 'rod']]);
  });

  test('ignores parts of one named group', async () => {
    const t = testScene();
    const car = new Group();
    car.name = 'car';
    car.add(box('hull', [1, 1, 1], [0, 0.5, 0]), box('cabin', [1, 1, 1], [0.5, 0.5, 0]));
    t.add(car, undefined, SUBJECT);
    expect(await issuesOf(t.bake(), 'penetration')).toEqual([]);
  });

  test('skips concave shapes instead of guessing', async () => {
    const t = testScene();
    t.add(mesh('ring', new TorusGeometry(1, 0.1, 12, 48), [0, 1.2, 0]), undefined, SUBJECT);
    t.add(mesh('ball', new SphereGeometry(0.3), [0, 1.2, 0]), undefined, SUBJECT);
    expect(await issuesOf(t.bake(), 'penetration')).toEqual([]);
  });

  test('treats a plane as a thin surface', async () => {
    const t = testScene({ floor: false });
    const ground = mesh('ground', new PlaneGeometry(10, 10));
    ground.rotation.x = -Math.PI / 2;
    t.add(ground, 'fixed');
    t.add(box('sunk', [1, 1, 1], [-2, 0.45, 0]), 'dynamic');
    t.add(box('resting', [1, 1, 1], [2, 0.49, 0]), 'dynamic');
    const issues = await issuesOf(t.bake(), 'penetration');
    expect(issues.map((i) => i.objects)).toEqual([['sunk', 'ground']]);
    expect(issues[0]?.value).toBeCloseTo(0.05, 3);
  });

  test('finds a body inside a subject that is not a body', async () => {
    const t = testScene();
    const statue = new Group();
    statue.name = 'statue';
    statue.add(box('torso', [1, 1, 1], [0, 0.5, 0]));
    t.add(statue, undefined, SUBJECT);
    t.add(box('crate', [1, 1, 1], [0.8, 0.5, 0]), 'dynamic');
    const issues = await issuesOf(t.bake(), 'penetration');
    expect(issues.map((i) => [...i.objects].sort())).toEqual([['crate', 'statue']]);
  });

  test('ignores decorations, even against a body', async () => {
    const t = testScene();
    t.add(box('post', [0.2, 1, 0.2], [0, 0.5, 0]));
    t.add(box('rail', [1, 0.2, 0.2], [0, 0.5, 0]));
    t.add(box('crate', [1, 1, 1], [0, 0.5, 0]), 'dynamic');
    expect(await issuesOf(t.bake(), 'penetration')).toEqual([]);
  });

  test.each([['transparent', { transparent: true }], ['not writing depth', { depthWrite: false }]])(
    'ignores a subject that is %s',
    async (_, settings) => {
      const t = testScene();
      const glow = box('glow', [1, 1, 1], [0, 0.5, 0]);
      glow.material = new MeshBasicMaterial(settings);
      t.add(glow, undefined, SUBJECT);
      t.add(box('core', [0.5, 0.5, 0.5], [0, 0.5, 0]), undefined, SUBJECT);
      expect(await issuesOf(t.bake(), 'penetration')).toEqual([]);
    },
  );

  test('sees an overlap that appears after the pair moved', async () => {
    const t = pair(-0.5);
    const b = t.scene.getObjectByName('crate_b')!;
    const issues = await issuesOf(t.bake((k) => { b.position.x = k < 30 ? 1.5 : 0.9; }), 'penetration');
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ start: 1, end: 2 });
  });
});

describe('penetration between objects without bodies', () => {
  /** A rider of the given height dipping into a deck by `depth`; neither has a body. */
  const dip = async (height: number, depth: number) => {
    const t = testScene();
    t.add(box('rider', [0.5, height, 0.5], [0, 1 + height / 2 - depth, 0]), undefined, { subject: true, allow: ['floating'] });
    t.add(box('deck', [4, 0.2, 2], [0, 0.9, 0]), undefined, { subject: true, allow: ['floating'] });
    return issuesOf(t.bake(), 'penetration');
  };

  test('allows 3% of the smaller object, between 2 and 10 cm', async () => {
    expect(await dip(2, 0.05)).toEqual([]);
    expect(await dip(2, 0.08)).toHaveLength(1);
    expect(await dip(0.3, 0.03)).toHaveLength(1);
  });

  test('never allows more than 10 cm, however large the object', async () => {
    expect(await dip(8, 0.12)).toHaveLength(1);
  });
});
