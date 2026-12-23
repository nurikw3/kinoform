import { Box3, Vector3 } from 'three';
import type { Object3D } from 'three';
import { describe, expect, test } from 'vitest';
import { bake } from '../src/core/bake.ts';
import type { BakedScene } from '../src/core/types.ts';
import { scenes } from '../src/scenes/index.ts';

const UP = new Vector3(0, 1, 0);

function dominoes(baked: BakedScene): Object3D[] {
  return [...baked.bodies.keys()].filter((object) => object.name.startsWith('domino_'));
}

describe('domino-fixed', () => {
  test('topples every domino without sinking through the floor', async () => {
    const baked = await bake(scenes['domino-fixed']!);

    for (let frame = 0; frame < baked.frameCount; frame++) {
      baked.applyFrame(frame);
      for (const domino of dominoes(baked)) {
        expect(new Box3().setFromObject(domino, true).min.y).toBeGreaterThan(-0.02);
      }
    }

    expect(dominoes(baked)).toHaveLength(12);
    for (const domino of dominoes(baked)) {
      const tilt = UP.clone().applyQuaternion(domino.quaternion).angleTo(UP);
      expect(tilt, domino.name).toBeGreaterThan(Math.PI / 4);
    }
  });
});

describe('domino-broken', () => {
  test('leaves the hanging domino where it was', async () => {
    const baked = await bake(scenes['domino-broken']!);
    const hanging = baked.scene.getObjectByName('domino_9')!;
    baked.applyFrame(0);
    const start = hanging.matrixWorld.clone();

    baked.applyFrame(baked.frameCount - 1);

    expect(new Box3().setFromObject(hanging, true).min.y).toBeCloseTo(0.3, 5);
    expect(hanging.matrixWorld.elements).toEqual(start.elements);
  });
});

describe.each(Object.keys(scenes))('%s physics', (id) => {
  test('keeps every body finite and never throws one away', async () => {
    const baked = await bake(scenes[id]!);

    for (let frame = 0; frame < baked.frameCount; frame++) {
      baked.applyFrame(frame);
      for (const object of baked.bodies.keys()) {
        const { x, z } = object.position;
        expect(object.matrixWorld.elements.every(Number.isFinite), object.name).toBe(true);
        expect(Math.hypot(x, z), object.name).toBeLessThan(20);
      }
    }
  });
});
