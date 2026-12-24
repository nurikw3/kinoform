import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { fitCamera, onPlane, ray } from '../src/storyboard/fit.ts';
import type { Fit, FitInput, Point } from '../src/storyboard/fit.ts';
import { messageOf, runCli, SceneError } from './scene.ts';

const USAGE = `usage: node cli/photo-camera.ts marks.json
Finds the camera of a photo and where marked things stand. All points are [u, v] shares of the frame.
{ "aspect": 1.333, "surface": 0.75,
  "rectangle": { "size": [0.21, 0.30], "corners": [farLeft, farRight, nearRight, nearLeft] },
  "edges": { "x": [[p1, p2]], "z": [[p1, p2]] },
  "things": { "mug": { "base": p, "top": p, "depth": 0.08 },
              "book": { "corners": [farLeft, farRight, nearRight, nearLeft], "height": 0.04, "on": 0.75 } } }
"corners" are those of the top face of a flat thing. "on" is what it stands on, if not the surface.`;

interface Thing {
  /** The middle of the lowest visible line: where the near side touches what it stands on. */
  base?: Point;
  /** Instead of `base`, for a flat box: the corners of its top face, with its height. */
  corners?: [Point, Point, Point, Point];
  height?: number;
  /** Height of what it stands on, when that is not the surface. */
  on?: number;
  /** The middle of the near top edge. */
  top?: Point;
  /** Front to back, metres: the centre is half of it behind the base point. */
  depth?: number;
}

type Marks = FitInput & { things?: Record<string, Thing> };

function isPoint(value: unknown): boolean {
  return Array.isArray(value) && value.length === 2 && value.every((n) => Number.isFinite(n));
}

function isThing(thing: Thing | null): boolean {
  if (thing?.corners) return thing.corners.length === 4 && thing.corners.every(isPoint) && Number(thing.height) > 0;
  return isPoint(thing?.base) && (thing!.top === undefined || isPoint(thing!.top));
}

function check(marks: Marks): Marks {
  const { aspect, surface, rectangle, edges, things } = marks ?? {};
  const positive = (n: unknown): boolean => typeof n === 'number' && n > 0;
  const pairs = [...(edges?.x ?? []), ...(edges?.z ?? [])];
  const problem = !positive(aspect) ? '"aspect" must be the photo width / height'
    : !Number.isFinite(surface) ? '"surface" must be a height in metres'
    : !positive(rectangle?.size?.[0]) || !(rectangle.size[1] === null || positive(rectangle.size[1])) ? '"rectangle.size" must be [width, depth] in metres; depth may be null'
    : rectangle.corners?.length !== 4 || !rectangle.corners.every(isPoint) ? '"rectangle.corners" must be four [u, v] points'
    : !pairs.every((pair) => pair?.length === 2 && pair.every(isPoint)) ? 'every edge must be two [u, v] points'
    : !Object.values(things ?? {}).every(isThing) ? 'every thing needs a "base" [u, v] point, or four "corners" and a "height"'
    : null;
  if (problem) throw new SceneError(problem);
  return marks;
}

const m = (value: number): string => value.toFixed(3);

function flatLine(name: string, { corners, height = 0, on }: Thing, { camera }: Fit, marks: Marks): string {
  const stands = on ?? marks.surface;
  const found = corners!.map((point) => onPlane(camera, marks.aspect, point, stands + height));
  if (!found.every((p) => p !== null)) return `  ${name}: a corner is above the horizon, mark it again`;
  const [farLeft, farRight, nearRight, nearLeft] = found as unknown as [number[], number[], number[], number[]];
  const side = (a: number[], b: number[]): number => Math.hypot(b[0]! - a[0]!, b[2]! - a[2]!);
  const width = (side(farLeft, farRight) + side(nearLeft, nearRight)) / 2;
  const depth = (side(farLeft, nearLeft) + side(farRight, nearRight)) / 2;
  const angle = Math.atan2(
    farLeft[2]! + nearLeft[2]! - farRight[2]! - nearRight[2]!,
    farRight[0]! + nearRight[0]! - farLeft[0]! - nearLeft[0]!,
  );
  const [x, z] = [0, 2].map((i) => found.reduce((sum, p) => sum + p![i]!, 0) / 4);
  return `  ${name}: box ${m(width)} x ${m(height)} x ${m(depth)}, position (${m(x!)}, ${m(stands + height / 2)}, ${m(z!)}), rotation.y = ${m(angle)}`;
}

function thingLine(name: string, thing: Thing, fit: Fit, marks: Marks): string {
  if (thing.corners) return flatLine(name, thing, fit, marks);
  const { camera } = fit;
  const { base, top, depth = 0, on = marks.surface } = thing;
  const touch = onPlane(camera, marks.aspect, base!, on);
  if (!touch) return `  ${name}: its base is above the horizon, mark it again`;
  const [px, py, pz] = camera.position;
  const [dx, dz] = [touch[0] - px, touch[2] - pz];
  const away = Math.hypot(dx, dz);
  const x = touch[0] + (dx / away) * (depth / 2);
  const z = touch[2] + (dz / away) * (depth / 2);
  const distance = Math.hypot(x - px, on - py, z - pz);
  const perTenth = 0.2 * Math.tan((camera.fov * Math.PI) / 360) * marks.aspect * distance;
  let tall = '';
  if (top) {
    // The height at which the ray through the top point is above the near side.
    const direction = ray(camera, marks.aspect, top);
    const t = away / Math.hypot(direction[0], direction[2]);
    tall = `, height ${m(py + t * direction[1] - on)}`;
  }
  return `  ${name}: x ${m(x)}, z ${m(z)}${tall} (there 0.1 of the frame width is ${m(perTenth)} m)`;
}

function report(fit: Fit, marks: Marks): string {
  const { camera, depth, turn, error } = fit;
  const lines = [
    `Fit error: ${error.toFixed(4)} of the frame height (under 0.008 is good; above 0.02 a mark or a size is wrong)`,
    'Camera, paste into build:',
    `  camera.fov = ${camera.fov.toFixed(1)};`,
    `  camera.position.set(${camera.position.map(m).join(', ')});`,
    `  camera.rotation.set(${m(camera.pitch)}, ${m(camera.yaw)}, ${m(camera.roll)}, 'YXZ');`,
    '  camera.updateProjectionMatrix();',
    `Surface top at y = ${marks.surface}; table edges run along x and z, z towards the camera.`,
    `The rectangle: centre (0, ${marks.surface}, 0), ${marks.rectangle.size[0]} x ${m(depth)}, rotation.y = ${m(turn)}.`,
  ];
  for (const [axis, index, other] of [['x', 2, 'z'], ['z', 0, 'x']] as const) {
    for (const [a] of marks.edges?.[axis] ?? []) {
      const at = onPlane(camera, marks.aspect, a, marks.surface);
      if (at) lines.push(`Table edge along ${axis} lies at ${other} = ${m(at[index])}`);
    }
  }
  const things = Object.entries(marks.things ?? {});
  if (things.length) lines.push('Things (x and z of the centre):', ...things.map(([name, thing]) => thingLine(name, thing, fit, marks)));
  return `${lines.join('\n')}\n`;
}

await runCli(async () => {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { help: { type: 'boolean', short: 'h' } } });
  if (values.help) return { output: `${USAGE}\n`, code: 0 };
  const [file] = positionals;
  if (!file || positionals.length > 1) throw new SceneError(USAGE);
  let marks: Marks;
  try {
    marks = JSON.parse(await readFile(file, 'utf8'));
  } catch (error) {
    throw new SceneError(`could not read ${file}: ${messageOf(error)}`);
  }
  check(marks);
  try {
    return { output: report(fitCamera(marks), marks), code: 0 };
  } catch (error) {
    throw new SceneError(messageOf(error));
  }
});
