import { bake } from '../core/bake.ts';
import type { BakedScene, LintReport } from '../core/types.ts';
import { lint } from '../lint/index.ts';
import { scenes } from '../scenes/index.ts';

export interface Loaded {
  baked: BakedScene;
  report: LintReport;
}

const cache = new Map<string, Promise<Loaded>>();

/** Lets the browser paint the loading state before baking blocks the thread. */
const breathe = () => new Promise((done) => setTimeout(done, 30));

async function bakeAndLint(id: string): Promise<Loaded> {
  const definition = scenes[id];
  if (!definition) throw new Error(`Scene "${id}" is not in the registry`);
  await breathe();
  const baked = await bake(definition);
  return { baked, report: await lint(baked) };
}

export function load(id: string): Promise<Loaded> {
  let result = cache.get(id);
  if (!result) {
    result = bakeAndLint(id);
    cache.set(id, result);
    result.catch(() => cache.delete(id));
  }
  return result;
}
