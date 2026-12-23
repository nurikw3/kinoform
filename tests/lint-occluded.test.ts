import { MeshStandardMaterial, SphereGeometry } from 'three';
import type { Mesh } from 'three';
import { describe, expect, test } from 'vitest';
import type { ObjectTag } from '../src/core/types.ts';
import { box, issuesOf, mesh, testScene } from './helpers/scene.ts';

/** A ball at the origin, seen from z = 10, with a wall half way. */
function behindWall(wallSize: [number, number, number] = [3, 3, 0.1], tag: ObjectTag = { subject: true }) {
  const t = testScene({ floor: false });
  t.camera.position.set(0, 0, 10);
  t.camera.lookAt(0, 0, 0);
  const ball = t.add(mesh('ball', new SphereGeometry(0.5, 24, 16)), undefined, { ...tag, allow: ['floating', ...(tag.allow ?? [])] });
  const wall = t.add(box('wall', wallSize, [0, 0, 5])) as Mesh;
  return { t, ball, wall };
}

describe('occluded', () => {
  test('reports a subject hidden by an opaque object for the whole scene', async () => {
    const issues = await issuesOf(behindWall().t.bake(), 'occluded');
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ severity: 'error', objects: ['ball', 'wall'], value: 1, start: 0, end: 2 });
    expect(issues[0]?.message).toBe('ball is hidden behind wall: up to 100% covered');
  });

  test('stays silent when the subject is only partly hidden', async () => {
    const { t, wall } = behindWall();
    wall.position.x = 1.5;
    expect(await issuesOf(t.bake(), 'occluded')).toEqual([]);
  });

  test('needs a full second', async () => {
    const at = async (frames: number) => {
      const { t, wall } = behindWall();
      return issuesOf(t.bake((k) => { wall.position.x = k < frames ? 0 : 5; }), 'occluded');
    };
    expect(await at(27)).toEqual([]);
    expect(await at(33)).toHaveLength(1);
  });

  test.each([
    ['transparent', { transparent: true, opacity: 0.4 }],
    ['not writing depth', { depthWrite: false }],
    ['cut out', { alphaTest: 0.5 }],
  ])('looks through a wall that is %s', async (_, settings) => {
    const { t, wall } = behindWall();
    wall.material = new MeshStandardMaterial(settings);
    expect(await issuesOf(t.bake(), 'occluded')).toEqual([]);
  });

  test('ignores an invisible wall and respects allow', async () => {
    const { t, wall } = behindWall();
    wall.visible = false;
    expect(await issuesOf(t.bake(), 'occluded')).toEqual([]);
    const allowed = behindWall([3, 3, 0.1], { subject: true, allow: ['occluded'] });
    expect(await issuesOf(allowed.t.bake(), 'occluded')).toEqual([]);
  });

  test.each([[5, 0], [4, 1]])('with %i like-named subjects, members hiding each other give %i issues', async (count, issues) => {
    const { t, ball, wall } = behindWall();
    ball.name = 'pin-0';
    wall.name = 'pin-1';
    t.tags.set(wall, { subject: true, allow: ['floating'] });
    for (let i = 2; i < count; i++) {
      t.add(box(`pin-${i}`, [0.2, 0.2, 0.2], [i - 2, 3.5, 0]), undefined, { subject: true, allow: ['floating'] });
    }
    expect(await issuesOf(t.bake(), 'occluded')).toHaveLength(issues);
  });

  test('leaves a subject outside the frame to offscreen', async () => {
    const { t, ball, wall } = behindWall();
    ball.position.x = 30;
    wall.position.x = 15;
    const baked = t.bake();
    expect(await issuesOf(baked, 'occluded')).toEqual([]);
    expect(await issuesOf(baked, 'offscreen')).toHaveLength(1);
  });

  test('does not count the floor under a subject or a mark lying on it', async () => {
    const t = testScene();
    t.add(box('tile', [0.5, 0.01, 0.5], [0, 0.003, 0]), undefined, { subject: true, allow: ['floating'] });
    t.add(box('crate', [1, 1, 1], [2, 0.5, 0]), 'dynamic', { subject: true });
    expect(await issuesOf(t.bake(), 'occluded')).toEqual([]);
  });
});
