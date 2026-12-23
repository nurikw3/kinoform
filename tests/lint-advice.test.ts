import { SphereGeometry } from 'three';
import { describe, expect, test } from 'vitest';
import { box, issuesOf, mesh, testScene } from './helpers/scene.ts';

const SUBJECT = { subject: true };

function rolling(move: (k: number) => number, spin = true) {
  const t = testScene();
  const ball = t.add(mesh('ball', new SphereGeometry(0.25, 16, 12), [0, 0.25, 0]), 'dynamic', SUBJECT);
  return t.bake((k) => {
    ball.position.x = move(k);
    ball.rotation.z = spin ? -move(k) / 0.25 : 0;
  });
}

describe('offscreen: the camera drives past', () => {
  const past = (cameraStep: number, objectStep: number) => {
    const t = testScene();
    t.camera.position.set(0, 2, 6);
    t.camera.lookAt(0, 2, 0);
    const post = t.add(box('post', [0.5, 0.5, 0.5], [0, 0.25, 0]), 'dynamic', SUBJECT);
    return t.bake((k) => {
      t.camera.position.z = 6 - cameraStep * k;
      post.position.z = objectStep * k;
    });
  };

  test('says that the camera overtakes, with both speeds', async () => {
    const [issue] = await issuesOf(past(0.2, 0), 'offscreen');
    expect(issue?.message).toMatch(/^the camera overtakes post at about \d\.\d s: 0% visible/);
    expect(issue?.fix).toMatch(/post averages 0\.0 m\/s and the camera 6\.0 m\/s/);
    expect(issue?.fix).not.toMatch(/°/);
  });

  test('does not blame a standing camera for an object that flies past it', async () => {
    const [issue] = await issuesOf(past(0, 0.2), 'offscreen');
    expect(issue?.message).toContain('post leaves the frame');
  });
});

describe('offscreen: still rolling', () => {
  const fixOf = async (baked: Parameters<typeof issuesOf>[0]) => (await issuesOf(baked, 'offscreen'))[0]?.fix;

  test('mentions angularDamping for a ball that rolls out', async () => {
    expect(await fixOf(rolling((k) => k / 6))).toContain('ball is still rolling at 5.0 m/s as it leaves: angularDamping');
  });

  test.each([
    ['came to rest out of frame', rolling((k) => (k < 30 ? 0 : 20))],
    ['slides without turning', rolling((k) => k / 6, false)],
  ])('says nothing for a ball that %s', async (_, baked) => {
    expect(await fixOf(baked)).not.toContain('angularDamping');
  });
});

describe('occluded: lower than what hides it', () => {
  const hidden = async (wallHeight: number, ballY: number) => {
    const t = testScene({ floor: false });
    t.camera.position.set(0, 0, 10);
    t.camera.lookAt(0, 0, 0);
    t.add(mesh('pin', new SphereGeometry(0.5, 24, 16), [0, ballY, 0]), undefined, { subject: true, allow: ['floating'] });
    t.add(box('lane', [3, wallHeight, 0.1], [0, 0, 5]));
    return (await issuesOf(t.bake(), 'occluded'))[0]?.fix;
  };

  test('says so instead of suggesting a camera move', async () => {
    expect(await hidden(3, 0)).toContain('pin lies below the top of lane');
  });

  test('suggests a camera move when the subject reaches higher than the blocker', async () => {
    // Only the lower part and enough of the middle are covered: the blocker ends at the ball's top.
    expect(await hidden(0.96, 0)).toContain('move the camera');
  });
});
