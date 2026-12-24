import type { Vector3Tuple } from 'three';
import type { CameraKey, SceneDefinition } from '../core/types.ts';

/** Keys this close in frames are the two sides of a cut: nothing is smoothed across them. */
const CUT_FRAMES = 1.5;

export interface Pose {
  position: Vector3Tuple;
  target: Vector3Tuple;
  fov: number;
}

export function rowOf({ time, position, target, fov }: CameraKey): number[] {
  return [time, ...position, ...target, fov];
}

/** Cubic Hermite through the keys. The generated snippet does exactly the same. */
export function poseAt(keys: readonly CameraKey[], time: number, fps: number): Pose {
  const rows = keys.map(rowOf);
  const gap = CUT_FRAMES / fps;
  const joined = (a: number, b: number): boolean => rows[a] !== undefined && rows[b] !== undefined
    && rows[b]![0]! - rows[a]![0]! > gap;
  const slope = (k: number, c: number): number => {
    const a = rows[joined(k - 1, k) ? k - 1 : k]!;
    const b = rows[joined(k, k + 1) ? k + 1 : k]!;
    return a === b ? 0 : (b[c]! - a[c]!) / (b[0]! - a[0]!);
  };
  let i = 0;
  while (i < rows.length - 2 && time >= rows[i + 1]![0]! - 1e-6) i++;
  const k0 = rows[i]!;
  const k1 = rows[i + 1] ?? k0;
  const span = k1[0]! - k0[0]!;
  const u = span > 0 ? Math.min(1, Math.max(0, (time - k0[0]!) / span)) : 0;
  const value = (c: number): number => {
    if (!joined(i, i + 1)) return u < 0.999 ? k0[c]! : k1[c]!;
    const u2 = u * u;
    const u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * k0[c]! + (u3 - 2 * u2 + u) * span * slope(i, c)
      + (-2 * u3 + 3 * u2) * k1[c]! + (u3 - u2) * span * slope(i + 1, c);
  };
  return {
    position: [value(1), value(2), value(3)],
    target: [value(4), value(5), value(6)],
    fov: value(7),
  };
}

/** The same scene, its camera overridden by the path. */
export function withCamera(definition: SceneDefinition, keys: readonly CameraKey[]): SceneDefinition {
  return {
    ...definition,
    build: async (ctx) => {
      await definition.build(ctx);
      const { camera } = ctx;
      ctx.onFrame((time) => {
        const { position, target, fov } = poseAt(keys, time, definition.fps);
        camera.position.set(...position);
        if (camera.parent) {
          camera.parent.updateWorldMatrix(true, false);
          camera.parent.worldToLocal(camera.position);
        }
        camera.lookAt(...target);
        camera.fov = fov;
        camera.updateProjectionMatrix();
      });
    },
  };
}

/** A snippet for the end of `build`. It needs only `camera` and `onFrame`. */
export function codeOf(keys: readonly CameraKey[], fps: number, hasParent: boolean): string {
  const rows = keys.map((key) => `    [${rowOf(key).join(', ')}],`).join('\n');
  const toLocal = hasParent
    ? '\n    camera.parent.updateWorldMatrix(true, false);\n    camera.parent.worldToLocal(camera.position);'
    : '';
  return `// Camera path computed by Kinoform. Paste at the end of build: it overrides earlier camera code.
// Needs camera and onFrame among the arguments of build: build({ scene, camera, onFrame, ... }).
{
  // [time, position x, y, z, look-at x, y, z, fov]; keys one frame apart are a cut.
  const keys = [
${rows}
  ];
  const joined = (a, b) => keys[a] && keys[b] && keys[b][0] - keys[a][0] > ${CUT_FRAMES / fps};
  const slope = (k, c) => {
    const a = keys[joined(k - 1, k) ? k - 1 : k];
    const b = keys[joined(k, k + 1) ? k + 1 : k];
    return a === b ? 0 : (b[c] - a[c]) / (b[0] - a[0]);
  };
  onFrame((time) => {
    let i = 0;
    while (i < keys.length - 2 && time >= keys[i + 1][0] - 1e-6) i++;
    const k0 = keys[i];
    const k1 = keys[i + 1] || k0;
    const span = k1[0] - k0[0];
    const u = span > 0 ? Math.min(1, Math.max(0, (time - k0[0]) / span)) : 0;
    const u2 = u * u;
    const u3 = u2 * u;
    const at = (c) => !joined(i, i + 1) ? (u < 0.999 ? k0[c] : k1[c])
      : (2 * u3 - 3 * u2 + 1) * k0[c] + (u3 - 2 * u2 + u) * span * slope(i, c)
        + (-2 * u3 + 3 * u2) * k1[c] + (u3 - u2) * span * slope(i + 1, c);
    camera.position.set(at(1), at(2), at(3));${toLocal}
    camera.lookAt(at(4), at(5), at(6));
    camera.fov = at(7);
    camera.updateProjectionMatrix();
  });
}
`;
}
