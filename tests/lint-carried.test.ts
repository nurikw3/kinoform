import { describe, expect, test } from 'vitest';
import { box, issuesOf, testScene } from './helpers/scene.ts';

const SUBJECT = { subject: true, allow: ['floating', 'offscreen'] } as const;

/** Two cubes overlapping by 0.1, posed by a function of the frame. */
function pair(type?: 'dynamic') {
  const t = testScene();
  const a = t.add(box('grip', [0.5, 0.5, 0.5], [0, 2, 0]), type, SUBJECT);
  const b = t.add(box('load', [0.6, 0.6, 0.6], [0.45, 2, 0]), type, SUBJECT);
  return { t, a, b };
}

describe('penetration of carried objects', () => {
  test('ignores two objects that travel together', async () => {
    const { t, a, b } = pair();
    const baked = t.bake((k) => {
      a.position.x = k / 30;
      b.position.x = k / 30 + 0.45;
    });
    expect(await issuesOf(baked, 'penetration')).toEqual([]);
  });

  test('ignores a load that turns with its carrier and is then let go', async () => {
    const { t, a, b } = pair();
    const baked = t.bake((k) => {
      const angle = Math.min(k, 45) / 30;
      a.position.set(2 * Math.cos(angle), 2, -2 * Math.sin(angle));
      a.rotation.y = angle;
      b.position.set(0.45, 0, 0).applyQuaternion(a.quaternion).add(a.position);
      b.rotation.y = angle;
      if (k > 45) b.position.y -= (k - 45) / 100;
    });
    expect(await issuesOf(baked, 'penetration')).toEqual([]);
  });

  test('reports objects that pass through each other', async () => {
    const { t, a, b } = pair();
    const baked = t.bake((k) => {
      a.position.x = -1 + k / 30;
      b.position.x = 1 - k / 30;
    });
    expect(await issuesOf(baked, 'penetration')).toHaveLength(1);
  });

  test('reports two objects that only tremble in place', async () => {
    const { t, a, b } = pair();
    const baked = t.bake((k) => {
      a.position.x = (k % 2) * 0.01;
      b.position.x = 0.45 + (k % 2) * 0.01;
    });
    expect(await issuesOf(baked, 'penetration')).toHaveLength(1);
  });

  test('never treats dynamic bodies as carried', async () => {
    const { t, a, b } = pair('dynamic');
    const baked = t.bake((k) => {
      a.position.x = k / 30;
      b.position.x = k / 30 + 0.45;
    });
    expect(await issuesOf(baked, 'penetration')).toHaveLength(1);
  });
});

describe('penetration of bodies on impact', () => {
  const hit = async (from: number, to: number) => {
    const { t, b } = pair('dynamic');
    const baked = t.bake((k) => { b.position.x = k >= from && k <= to ? 0.45 : 1; });
    return issuesOf(baked, 'penetration');
  };

  test('ignores a momentary overlap', async () => {
    expect(await hit(30, 36)).toEqual([]);
  });

  test('reports one that lasts, or that is there from the start', async () => {
    expect(await hit(30, 40)).toHaveLength(1);
    expect(await hit(0, 1)).toHaveLength(1);
  });
});
