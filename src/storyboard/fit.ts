/**
 * Finds the camera of a photo from a flat rectangle of known size and from table edges. World: the
 * surface is horizontal at `surface`, the table edges run along x and z, z towards the viewer, and
 * the rectangle's centre is above the origin. Image points are shares of the frame from its top left.
 */
export type Point = [number, number];

export interface FitInput {
  /** Width / height of the photo. */
  aspect: number;
  /** Height of the surface the things stand on, metres. */
  surface: number;
  /** A rectangle lying flat on it: width, depth and corners [far left, far right, near right, near left]. */
  rectangle: { size: [number, number | null]; corners: [Point, Point, Point, Point] };
  /** Straight table edges seen in the photo, two points each: `x` left to right, `z` front to back. */
  edges?: { x?: [Point, Point][]; z?: [Point, Point][] };
  /** A guess of the vertical field of view, degrees. */
  fov?: number;
}

export interface Camera {
  position: [number, number, number];
  /** Radians, Euler order YXZ. */
  pitch: number;
  yaw: number;
  roll: number;
  /** Vertical, degrees. */
  fov: number;
}

export interface Fit {
  camera: Camera;
  depth: number;
  /** Radians about y: how the rectangle is turned against the table. 0 without edges. */
  turn: number;
  /** Root mean square distance between the marked and the computed points, share of the frame height. */
  error: number;
}

type Vec = [number, number, number];

/** Camera axes in the world: right, up, forward. */
function axes({ pitch, yaw, roll }: Camera): [Vec, Vec, Vec] {
  const [sp, cp, sy, cy, sr, cr] = [Math.sin(pitch), Math.cos(pitch), Math.sin(yaw), Math.cos(yaw), Math.sin(roll), Math.cos(roll)];
  const right: Vec = [cy, 0, -sy];
  const up: Vec = [sy * sp, cp, cy * sp];
  const forward: Vec = [-sy * cp, sp, -cy * cp];
  const mix = (a: Vec, b: Vec, s: number): Vec => [a[0] * cr + b[0] * s, a[1] * cr + b[1] * s, a[2] * cr + b[2] * s];
  return [mix(right, up, sr), mix(up, right, -sr), forward];
}

const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const halfTan = (camera: Camera): number => Math.tan((camera.fov * Math.PI) / 360);

/** Where a world point is seen, or null when it is behind the camera. */
export function project(camera: Camera, aspect: number, world: Vec): Point | null {
  const [right, up, forward] = axes(camera);
  const from: Vec = [world[0] - camera.position[0], world[1] - camera.position[1], world[2] - camera.position[2]];
  const depth = dot(from, forward);
  if (depth < 0.01) return null;
  const t = halfTan(camera);
  return [0.5 + dot(from, right) / (2 * depth * t * aspect), 0.5 - dot(from, up) / (2 * depth * t)];
}

/** The ray through an image point, scaled so that one unit of it is one metre of depth. */
export function ray(camera: Camera, aspect: number, [u, v]: Point): Vec {
  const [right, up, forward] = axes(camera);
  const t = halfTan(camera);
  const x = (2 * u - 1) * t * aspect;
  const y = (1 - 2 * v) * t;
  return [0, 1, 2].map((i) => forward[i]! + x * right[i]! + y * up[i]!) as Vec;
}

/** The point of the horizontal plane at `height` seen at an image point, or null above the horizon. */
export function onPlane(camera: Camera, aspect: number, point: Point, height: number): Vec | null {
  const direction = ray(camera, aspect, point);
  const t = (height - camera.position[1]) / direction[1];
  if (!(t > 0)) return null;
  return [0, 1, 2].map((i) => camera.position[i]! + t * direction[i]!) as Vec;
}

function unpack(p: readonly number[], input: FitInput) {
  const camera: Camera = { position: [p[0]!, p[1]!, p[2]!], yaw: p[3]!, pitch: p[4]!, roll: p[5]!, fov: p[6]! };
  const hasEdges = Boolean(input.edges?.x?.length || input.edges?.z?.length);
  return { camera, turn: hasEdges ? p[7]! : 0, depth: input.rectangle.size[1] ?? p[8]! };
}

export function corners(width: number, depth: number, turn: number, surface: number): Vec[] {
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => {
    const x = (i! * width) / 2;
    const z = (j! * depth) / 2;
    return [x * c + z * s, surface, z * c - x * s];
  });
}

/** Image distances, then the soft assumptions that keep a weakly marked photo from running away. */
function residuals(p: readonly number[], input: FitInput): { seen: number[]; priors: number[] } {
  const { camera, turn, depth } = unpack(p, input);
  const { aspect, surface } = input;
  const seen: number[] = [];
  corners(input.rectangle.size[0], depth, turn, surface).forEach((world, i) => {
    const at = project(camera, aspect, world);
    const marked = input.rectangle.corners[i]!;
    seen.push(at ? (at[0] - marked[0]) * aspect : 10, at ? at[1] - marked[1] : 10);
  });
  for (const [axis, edges] of [[0, input.edges?.x], [2, input.edges?.z]] as const) {
    for (const [a, b] of edges ?? []) {
      const start = onPlane(camera, aspect, a, surface);
      const next: Vec | null = start && [start[0] + (axis === 0 ? 0.1 : 0), surface, start[2] + (axis === 2 ? 0.1 : 0)];
      const along = next && project(camera, aspect, next);
      if (!along) {
        seen.push(10);
        continue;
      }
      // Distance of the second marked point from the line through the first along the table axis.
      const [dx, dy] = [(along[0] - a[0]) * aspect, along[1] - a[1]];
      seen.push((((b[0] - a[0]) * aspect) * dy - (b[1] - a[1]) * dx) / Math.hypot(dx, dy));
    }
  }
  const priors = [(camera.fov - (input.fov ?? (aspect >= 1 ? 53 : 67))) * 0.0002, camera.roll * 0.3, turn * 0.002];
  return { seen, priors };
}

function solve(matrix: number[][], values: number[]): number[] {
  const n = values.length;
  const rows = matrix.map((row, i) => [...row, values[i]!]);
  for (let col = 0; col < n; col++) {
    const best = rows.slice(col).reduce((a, row, i) => (Math.abs(row[col]!) > Math.abs(rows[a]![col]!) ? i + col : a), col);
    [rows[col], rows[best]] = [rows[best]!, rows[col]!];
    for (let row = col + 1; row < n; row++) {
      const factor = rows[row]![col]! / rows[col]![col]!;
      for (let i = col; i <= n; i++) rows[row]![i]! -= factor * rows[col]![i]!;
    }
  }
  const out = Array<number>(n).fill(0);
  for (let row = n - 1; row >= 0; row--) {
    const known = out.reduce((sum, value, i) => (i > row ? sum + rows[row]![i]! * value : sum), 0);
    out[row] = (rows[row]![n]! - known) / rows[row]![row]!;
  }
  return out;
}

/** Levenberg-Marquardt. */
function descend(start: number[], input: FitInput): { params: number[]; cost: number } {
  const all = (p: readonly number[]): number[] => {
    const { seen, priors } = residuals(p, input);
    return [...seen, ...priors];
  };
  const square = (values: number[]): number => values.reduce((sum, value) => sum + value * value, 0);
  let params = start;
  let current = all(params);
  let damping = 1e-3;
  for (let step = 0; step < 100; step++) {
    const columns = params.map((value, i) => {
      const moved = all(params.with(i, value + 1e-6));
      return moved.map((m, k) => (m - current[k]!) / 1e-6);
    });
    const normal = columns.map((a, i) => columns.map((b, j) => {
      const sum = a.reduce((total, value, k) => total + value * b[k]!, 0);
      return i === j ? sum * (1 + damping) + 1e-9 : sum;
    }));
    const gradient = columns.map((a) => -a.reduce((total, value, k) => total + value * current[k]!, 0));
    const change = solve(normal, gradient);
    const trial = params.map((value, i) => value + change[i]!);
    const next = all(trial);
    if (square(next) < square(current)) {
      params = trial;
      current = next;
      damping /= 3;
    } else damping *= 4;
  }
  return { params, cost: square(current) };
}

export function fitCamera(input: FitInput): Fit {
  const [width, depth] = input.rectangle.size;
  const size = Math.max(width, depth ?? width);
  let best: { params: number[]; cost: number } | undefined;
  // Several starts: the descent only finds the camera nearest to where it begins.
  for (const yaw of [-0.6, 0, 0.6]) {
    for (const pitch of [-0.4, -0.9]) {
      for (const distance of [3, 8]) {
        const far = distance * size;
        const position = [far * Math.cos(pitch) * Math.sin(yaw), input.surface - far * Math.sin(pitch), far * Math.cos(pitch) * Math.cos(yaw)];
        const found = descend([...position, yaw, pitch, 0, input.fov ?? (input.aspect >= 1 ? 53 : 67), 0, depth ?? width], input);
        const usable = found.params[1]! > input.surface && found.params[6]! > 5 && found.params[6]! < 120;
        if (usable && (!best || found.cost < best.cost)) best = found;
      }
    }
  }
  if (!best) throw new Error('no camera fits these points: check the order of the corners and that v grows downwards');
  const { seen } = residuals(best.params, input);
  const error = Math.sqrt(seen.reduce((sum, value) => sum + value * value, 0) / seen.length);
  return { ...unpack(best.params, input), error };
}
