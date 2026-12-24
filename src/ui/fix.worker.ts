import { fixCamera } from '../camera/index.ts';
import { scenes } from '../scenes/index.ts';
import type { FixRequest, FixResponse } from './fixer.ts';

const reply = (response: FixResponse) => postMessage(response);

// Scene definitions hold functions and cannot be posted: the worker loads them by id.
addEventListener('message', async ({ data: { id } }: MessageEvent<FixRequest>) => {
  try {
    const definition = scenes[id];
    if (!definition) throw new Error(`Scene "${id}" is not in the registry`);
    reply({ id, fix: await fixCamera(definition) });
  } catch (error) {
    reply({ id, error: error instanceof Error ? error.message : String(error) });
  }
});
