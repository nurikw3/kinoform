import type { CameraFix } from '../core/types.ts';

export interface FixRequest {
  id: string;
}

export type FixResponse = { id: string } & ({ fix: CameraFix | null } | { error: string });

interface Waiting {
  resolve(fix: CameraFix | null): void;
  reject(error: Error): void;
}

const cache = new Map<string, Promise<CameraFix | null>>();
const waiting = new Map<string, Waiting>();
let worker: Worker | undefined;

function fail(error: Error): void {
  for (const { reject } of waiting.values()) reject(error);
  waiting.clear();
  worker?.terminate();
  worker = undefined;
}

function start(): Worker {
  const next = new Worker(new URL('./fix.worker.ts', import.meta.url), { type: 'module' });
  next.addEventListener('message', ({ data }: MessageEvent<FixResponse>) => {
    const caller = waiting.get(data.id);
    waiting.delete(data.id);
    if ('error' in data) caller?.reject(new Error(data.error));
    else caller?.resolve(data.fix);
  });
  next.addEventListener('error', (event) => fail(new Error(event.message || 'the background task did not start')));
  return next;
}

/** A camera path for a scene of the registry, computed off the main thread and kept. */
export function requestFix(id: string): Promise<CameraFix | null> {
  let result = cache.get(id);
  if (!result) {
    result = new Promise((resolve, reject) => {
      waiting.set(id, { resolve, reject });
      worker ??= start();
      worker.postMessage({ id } satisfies FixRequest);
    });
    cache.set(id, result);
    result.catch(() => cache.delete(id));
  }
  return result;
}
