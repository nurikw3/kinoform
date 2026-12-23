import { describe, expect, test } from 'vitest';
import { box, issuesOf, testScene } from './helpers/scene.ts';

const SUBJECT = { subject: true };

/** A book at x = 6, outside the frame until the camera pans to it from frame 30 on. */
function panning(pan: number, move: (k: number) => number = () => 0) {
  const t = testScene();
  const book = t.add(box('book', [0.5, 0.5, 0.5], [6, 0.25, 0]), 'dynamic', SUBJECT);
  return t.bake((k) => {
    book.position.x = 6 + move(k);
    const x = k < 30 ? 0 : Math.min(pan, ((k - 30) / 30) * pan);
    t.camera.position.set(x, 3, 9);
    t.camera.lookAt(x, 0.5, 0);
  });
}

describe('offscreen: not shown yet', () => {
  test('is silent about a resting subject that the camera reveals later', async () => {
    expect(await issuesOf(panning(6), 'offscreen')).toEqual([]);
  });

  test('reports a subject that moves while still unseen', async () => {
    const [issue] = await issuesOf(panning(6, (k) => Math.min(k, 20) / 40), 'offscreen');
    expect(issue?.message).toMatch(/^book is not in the frame yet/);
  });

  test('reports a subject that never enters the frame', async () => {
    const issues = await issuesOf(panning(0), 'offscreen');
    expect(issues).toHaveLength(1);
    expect(issues[0]?.message).toMatch(/^book is out of frame on the right/);
  });

  test('still reports a subject that was seen and then lost', async () => {
    const t = testScene();
    const book = t.add(box('book', [0.5, 0.5, 0.5], [0, 0.25, 0]), 'dynamic', SUBJECT);
    const issues = await issuesOf(t.bake((k) => { book.position.x = k >= 15 && k < 45 ? 20 : 0; }), 'offscreen');
    expect(issues[0]?.message).toContain('book leaves the frame on the right');
  });
});
