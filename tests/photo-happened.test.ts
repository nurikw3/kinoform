import { describe, expect, test } from 'vitest';
import { happened } from '../cli/happened.ts';
import { lint } from '../src/lint/index.ts';
import { box, testScene } from './helpers/scene.ts';

async function atEnd(t: ReturnType<typeof testScene>, pose?: (k: number) => void): Promise<string> {
  const baked = t.bake(pose);
  const { subjects } = await lint(baked);
  return happened(subjects, baked).find((line) => line.startsWith('At the end:')) ?? '';
}

const mug = () => box('mug', [0.1, 0.1, 0.1], [0, 0.05, 0]);

describe('what happened at the end', () => {
  test.each([
    [10, 'mug: still upright (tilt 10°), 100% visible'],
    [50, 'mug: tipped 50° but not down, '],
    [90, 'mug: fallen (tilt 90°), 100% visible'],
  ])('a subject turned by %i°', async (degrees, expected) => {
    const t = testScene();
    const a = t.add(mug(), 'dynamic', { subject: true });
    expect(await atEnd(t, (k) => { a.rotation.z = k >= 30 ? (degrees * Math.PI) / 180 : 0; })).toContain(expected);
  });

  test('says how little is visible of what ends behind something', async () => {
    const t = testScene();
    const a = t.add(mug(), 'dynamic', { subject: true });
    t.add(box('screen', [0.4, 0.4, 0.02], [1, 0.2, 0.3]));
    const line = await atEnd(t, (k) => { a.position.x = k >= 30 ? 1 : 0; });
    expect(line).toContain('mug: still upright (tilt 0°), 0% visible');
  });

  test('adds no line when nothing happened', async () => {
    const t = testScene();
    t.add(mug(), 'dynamic', { subject: true });
    expect(await atEnd(t)).toBe('');
  });

  test('says nothing is visible of what left the frame', async () => {
    const t = testScene();
    const a = t.add(mug(), 'dynamic', { subject: true });
    expect(await atEnd(t, (k) => { a.position.x = k >= 30 ? 50 : 0; })).toContain('0% visible');
  });
});
