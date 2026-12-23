import type { SceneDefinition } from '../core/types.ts';
import bowlingAfter from './bowling-after.ts';
import bowlingBefore from './bowling-before.ts';
import cupAfter from './cup-after.ts';
import cupBefore from './cup-before.ts';
import { dominoBroken } from './domino-broken.ts';
import { dominoFixed } from './domino-fixed.ts';
import towerAfter from './tower-after.ts';
import towerBefore from './tower-before.ts';

export const scenes: Record<string, SceneDefinition> = {
  [cupBefore.id]: cupBefore,
  [cupAfter.id]: cupAfter,
  [bowlingBefore.id]: bowlingBefore,
  [bowlingAfter.id]: bowlingAfter,
  [towerBefore.id]: towerBefore,
  [towerAfter.id]: towerAfter,
  [dominoBroken.id]: dominoBroken,
  [dominoFixed.id]: dominoFixed,
};
