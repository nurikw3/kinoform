import { SphereGeometry } from 'three';
import { describe, expect, test } from 'vitest';
import { happened } from '../cli/happened.ts';
import type { ObjectTag } from '../src/core/types.ts';
import { lint } from '../src/lint/index.ts';
import { box, mesh, testScene } from './helpers/scene.ts';

/** A ball seen from z = 10; a wall covers it on the frames for which `covers` is true. */
async function run(covers: (k: number) => boolean, tag: ObjectTag = { subject: true }) {
  const t = testScene({ floor: false });
  t.camera.position.set(0, 0, 10);
  t.camera.lookAt(0, 0, 0);
  t.add(mesh('ball', new SphereGeometry(0.5, 24, 16)), undefined, { ...tag, allow: ['floating', ...(tag.allow ?? [])] });
  const wall = t.add(box('wall', [3, 3, 0.1], [5, 0, 5]));
  const baked = t.bake((k) => { wall.position.x = covers(k) ? 0 : 5; }, 4);
  const report = await lint(baked);
  return { report, lines: happened(report.subjects, baked), occluded: report.issues.filter((i) => i.rule === 'occluded') };
}

describe('how long a subject is hidden', () => {
  test('is a warning in the middle of the scene', async () => {
    const { occluded } = await run((k) => k >= 30 && k <= 75);
    expect(occluded.map((i) => i.severity)).toEqual(['warning']);
    expect(occluded[0]?.fix).toContain("allow: [{ rule: 'occluded', from: 1.0, to: 2.5 }]");
  });

  test('is an error when it lasts to the end', async () => {
    expect((await run((k) => k >= 80)).occluded.map((i) => i.severity)).toEqual(['error']);
  });

  test('is an error when it takes half of the time, even in short stretches', async () => {
    const { occluded } = await run((k) => k % 20 < 12);
    expect(occluded.length).toBeGreaterThan(0);
    expect(occluded.every((i) => i.severity === 'error')).toBe(true);
  });

  test('judges the end of the time as a subject, not of the scene', async () => {
    const { occluded } = await run((k) => k >= 30 && k <= 75, { subject: { to: 2.5 } });
    expect(occluded.map((i) => i.severity)).toEqual(['error']);
  });

  test('is reported outside a timed allowance only', async () => {
    const { occluded } = await run((k) => k >= 30, { subject: true, allow: [{ rule: 'occluded', from: 3 }] });
    expect(occluded.map((i) => [i.start, i.end])).toEqual([[1, 2.9]]);
  });

  test('is told in the summary, allowed or not', async () => {
    const { report, lines } = await run((k) => k >= 60, { subject: true, allow: ['occluded'] });
    expect(report.subjects[0]?.hidden).toBeCloseTo(0.5, 1);
    expect(lines[0]).toMatch(/^ball did not move, in frame 100% of the time, hidden \d\d% of it$/);
  });
});
