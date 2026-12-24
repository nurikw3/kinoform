import { Group } from 'three';
import { describe, expect, test } from 'vitest';
import { bake } from '../src/core/bake.ts';
import type { CameraKey, SceneDefinition } from '../src/core/types.ts';
import { fixCamera, withCamera } from '../src/camera/index.ts';
import { poseAt } from '../src/camera/path.ts';
import { lint } from '../src/lint/index.ts';
import { addBox, mover, rollsAway, scene } from './camera-scenes.ts';

const errorsOf = (issues: readonly { severity: string }[]) => issues.filter((i) => i.severity === 'error');

async function cameraTrack(definition: SceneDefinition): Promise<number[][]> {
  const baked = await bake(definition);
  return Array.from({ length: baked.frameCount }, (_, frame) => {
    baked.applyFrame(frame);
    return [...baked.camera.position.toArray(), ...baked.camera.quaternion.toArray(), baked.camera.fov];
  });
}

function pasted(definition: SceneDefinition, code: string): SceneDefinition {
  return {
    ...definition,
    build: async (ctx) => {
      await definition.build(ctx);
      new Function('camera', 'onFrame', code)(ctx.camera, ctx.onFrame);
    },
  };
}

const largestStep = (track: number[][]) => Math.max(...track.slice(1).map((now, i) =>
  Math.hypot(now[0]! - track[i]![0]!, now[1]! - track[i]![1]!, now[2]! - track[i]![2]!)));

describe('fixCamera', () => {
  test('returns null for a clean scene', async () => {
    const definition = scene('clean', (ctx) => void mover(ctx, 'ball', (t) => 0.3 * t));
    expect(await fixCamera(definition)).toBeNull();
  });

  test('follows a ball that leaves the frame, smoothly and within a dozen or two keys', async () => {
    const fix = (await fixCamera(rollsAway()))!;
    expect(errorsOf(fix.before.issues).length).toBeGreaterThan(0);
    expect(fix.after.ok).toBe(true);
    expect(fix.keys.length).toBeLessThanOrEqual(24);
    const track = await cameraTrack(withCamera(rollsAway(), fix.keys));
    // The ball does 0.1 m per frame; the camera has no reason to jump further.
    expect(largestStep(track)).toBeLessThan(0.3);
    expect(Math.min(...track.map((pose) => pose[1]!))).toBeGreaterThan(0);
  });

  test('keeps the opening of the author\'s shot', async () => {
    const fix = (await fixCamera(rollsAway()))!;
    const start = poseAt(fix.keys, 0, 30);
    expect(Math.hypot(start.position[0], start.position[1] - 2.5, start.position[2] - 8)).toBeLessThan(0.6);
  });

  test('the generated code gives the same camera as the keys', async () => {
    const fix = (await fixCamera(rollsAway()))!;
    const fromKeys = await cameraTrack(withCamera(rollsAway(), fix.keys));
    const fromCode = await cameraTrack(pasted(rollsAway(), fix.code));
    fromCode.forEach((pose, frame) => pose.forEach((v, i) => expect(v).toBeCloseTo(fromKeys[frame]![i]!, 6)));
    expect((await lint(await bake(pasted(rollsAway(), fix.code)))).ok).toBe(true);
  });

  test('works for a camera that is a child of a moving rig', async () => {
    const definition = scene('rig', (ctx) => {
      mover(ctx, 'ball', (t) => 3 * t);
      const rig = new Group();
      rig.add(ctx.camera);
      ctx.scene.add(rig);
      ctx.onFrame((t) => void (rig.position.x = -0.2 * t));
    });
    const fix = (await fixCamera(definition))!;
    expect(fix.after.ok).toBe(true);
    expect((await lint(await bake(pasted(definition, fix.code)))).ok).toBe(true);
  });

  test('moves to see past a wall', async () => {
    const definition = scene('wall', (ctx) => {
      mover(ctx, 'ball', (t) => 0.2 * t);
      addBox(ctx, 'wall', [6, 1.6, 0.2], [0, 0.8, 3]);
    });
    const fix = (await fixCamera(definition))!;
    expect(fix.after.ok).toBe(true);
  });

  test('honours the time range of a subject', async () => {
    const definition = scene('range', (ctx) => {
      mover(ctx, 'ball', (t) => 3 * t, { subject: { to: 1 } });
    });
    expect(await fixCamera(definition)).toBeNull();
  });

  test('keeps a cut a cut', async () => {
    const definition = scene('cut', (ctx) => {
      mover(ctx, 'ball', (t) => (t < 2 ? 0 : 20 + 5 * (t - 2)));
      ctx.onFrame((t) => {
        if (t < 2) ctx.camera.position.set(0, 2.5, 8);
        else ctx.camera.position.set(20, 2.5, 8);
        ctx.camera.lookAt(t < 2 ? 0 : 20, 0.5, 0);
      });
    }, 5);
    const fix = (await fixCamera(definition))!;
    const before = poseAt(fix.keys, 2 - 1 / 30, 30);
    const after = poseAt(fix.keys, 2, 30);
    expect(after.position[0] - before.position[0]).toBeGreaterThan(15);
    expect(errorsOf(fix.after.issues)).toHaveLength(0);
  });

  test('does not claim success for a subject that falls forever', async () => {
    const definition = scene('faller', (ctx) => {
      mover(ctx, 'ball', (t) => 3 * t);
      const stone = mover(ctx, 'stone', () => 30, { subject: true });
      ctx.body(stone, { type: 'dynamic' });
    });
    const fix = (await fixCamera(definition))!;
    expect(fix.after.ok).toBe(false);
    expect(errorsOf(fix.after.issues).length).toBeLessThan(errorsOf(fix.before.issues).length);
  });

  test('returns null when subjects are too far apart to share a frame', async () => {
    const definition = scene('apart', (ctx) => {
      mover(ctx, 'near', (t) => 0.1 * t);
      mover(ctx, 'away', () => 500);
    });
    expect(await fixCamera(definition)).toBeNull();
  });
});

describe('poseAt', () => {
  const key = (time: number, x: number): CameraKey => ({ time, position: [x, 1, 5], target: [x, 0, 0], fov: 50 });

  test('passes through the keys and keeps linear motion linear', () => {
    const keys = [key(0, 0), key(1, 2), key(3, 6)];
    expect(poseAt(keys, 0.5, 30).position[0]).toBeCloseTo(1);
    expect(poseAt(keys, 3, 30).position[0]).toBeCloseTo(6);
    expect(poseAt(keys, 9, 30).position[0]).toBeCloseTo(6);
  });
});
