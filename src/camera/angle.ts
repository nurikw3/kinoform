import { Box3, Raycaster, Vector3 } from 'three';
import type { Material, Mesh, Object3D } from 'three';
import type { BakedScene } from '../core/types.ts';
import { isVisible, materialsOf, meshesOf } from '../lint/shared.ts';
import { surfaceOf } from '../lint/surface.ts';
import type { Sample, Shot, Target } from './author.ts';
import { depthOf, limitsOf, moved, orbit } from './frame.ts';
import type { Effort } from './frame.ts';
import { project } from './solve.ts';

const DEGREE = Math.PI / 180;
const YAWS = [0, -20, 20, -40, 40, -65, 65, -90, 90];
const PITCHES = [0, 12, 25, 40, -10];
/** Every Nth sample is searched for an angle. */
const COARSE = 3;
const POINTS = 12;
const MAX_JUDGED = 8;

export interface Angle {
  yaw: number;
  pitch: number;
}

interface Solid {
  mesh: Mesh;
  bounds: Box3;
}

function solidsOf(baked: BakedScene): Solid[] {
  const isOpaque = (m: Material) => m.visible && !m.transparent && m.depthWrite;
  return meshesOf(baked.scene)
    .filter((mesh) => isVisible(mesh) && mesh.geometry.getAttribute('position') && materialsOf(mesh).every(isOpaque))
    .map((mesh) => ({ mesh, bounds: new Box3().setFromObject(mesh) }));
}

function isWithin(node: Object3D, root: Object3D): boolean {
  for (let at: Object3D | null = node; at; at = at.parent) if (at === root) return true;
  return false;
}

/** Share of the subject's points that something else covers, seen from the eye. */
function hiddenShare(eye: Vector3, { object, center }: Target, solids: readonly Solid[]): number {
  const surface = surfaceOf(object)?.filter(({ position, normal }) =>
    !normal || normal.dot(new Vector3().subVectors(eye, position)) > 0) ?? [];
  const every = Math.max(1, Math.floor(surface.length / POINTS));
  const points = surface.length ? surface.filter((_, i) => i % every === 0).map((p) => p.position) : [center];
  const others = solids.filter((s) => !isWithin(s.mesh, object));
  const raycaster = new Raycaster();
  const covered = points.filter((point) => {
    const direction = new Vector3().subVectors(point, eye);
    const distance = direction.length();
    raycaster.set(eye, direction.divideScalar(distance));
    raycaster.far = distance - 0.03;
    return others.some((s) => raycaster.ray.intersectsBox(s.bounds)
      && raycaster.intersectObject(s.mesh, false).length > 0);
  }).length;
  return covered / points.length;
}

/** How bad the view from this angle is at one moment: hidden subjects, a camera inside something. */
function trouble(shot: Shot, sample: Sample, angle: Angle, solids: readonly Solid[], effort: Effort) {
  const depth = depthOf(sample.rig, sample.targets);
  const rig = orbit(sample.rig, depth, angle.yaw, angle.pitch);
  const move = project([0, 0, 0], limitsOf(rig, sample.targets, depth, effort, shot.floor), 40);
  const eye = moved(rig, move);
  // The author's own view may hide part of a crowd; only what the linter complains about counts.
  const judged = sample.targets.filter((t) => t.isHidden || t.isMissed)
    .sort((a, b) => Number(b.isHidden) - Number(a.isHidden)).slice(0, MAX_JUDGED);
  let cost = 0;
  for (const target of judged) {
    const share = hiddenShare(eye, target, solids);
    cost += (target.isHidden ? 3 : 1) * (share ** 3 * 8 + (share > 0.85 ? 20 : 0));
  }
  const inside = solids.some((s) => s.bounds.distanceToPoint(eye) <= rig.near
    && s.bounds.distanceToPoint(sample.rig.position) > rig.near);
  if (inside) cost += 60;
  // Under the floor or looking straight down is no shot.
  if (eye.y < Math.min(shot.floor, sample.rig.position.y) - 0.01 || rig.forward.y < -0.95) cost += 100;
  return { cost, distance: Math.hypot(...move) / depth };
}

/**
 * The orbit angle for every sample: zero unless something is hidden, else the path through a set of
 * angles that sees the most while staying close to the author's and changing slowly.
 */
export function chooseAngles(baked: BakedScene, shot: Shot, stretch: readonly number[], effort: Effort): Angle[] {
  const { samples } = shot;
  const none: Angle = { yaw: 0, pitch: 0 };
  const picked = samples.map((_, i) => i).filter((i) => i % COARSE === 0 || i === samples.length - 1);
  const states = PITCHES.flatMap((pitch) => YAWS.map((yaw) => ({ yaw: yaw * DEGREE, pitch: pitch * DEGREE })));
  const at = (i: number) => {
    baked.applyFrame(samples[i]!.frame);
    return solidsOf(baked);
  };
  const isNeeded = picked.some((i) => {
    const solids = at(i);
    return samples[i]!.targets.some((t) => t.isHidden) || trouble(shot, samples[i]!, none, solids, effort).cost >= 60;
  });
  if (!isNeeded) return samples.map(() => none);

  let totals: number[] = [];
  const back: number[][] = [];
  picked.forEach((i, step) => {
    const solids = at(i);
    const own = states.map((state) => {
      const { cost, distance } = trouble(shot, samples[i]!, state, solids, effort);
      return cost + (state.yaw / (50 * DEGREE)) ** 2 + (state.pitch / (30 * DEGREE)) ** 2 + distance;
    });
    if (step === 0) return void (totals = own);
    const isCut = stretch[i] !== stretch[picked[step - 1]!];
    const change = (a: Angle, b: Angle): number =>
      isCut ? 0 : ((a.yaw - b.yaw) / (12 * DEGREE)) ** 2 + ((a.pitch - b.pitch) / (10 * DEGREE)) ** 2;
    const from = states.map((state) => {
      let best = 0;
      let value = Infinity;
      states.forEach((earlier, j) => {
        const total = totals[j]! + change(state, earlier);
        if (total < value) [best, value] = [j, total];
      });
      return { best, value };
    });
    back.push(from.map((f) => f.best));
    totals = own.map((cost, s) => cost + from[s]!.value);
  });
  baked.applyFrame(0);

  let state = totals.indexOf(Math.min(...totals));
  const chosen = new Array<Angle>(picked.length);
  for (let step = picked.length - 1; step >= 0; step--) {
    chosen[step] = states[state]!;
    state = back[step - 1]?.[state] ?? state;
  }
  return samples.map((_, i) => {
    const next = picked.findIndex((p) => p >= i);
    if (picked[next] === i || next === 0) return chosen[next]!;
    const u = (i - picked[next - 1]!) / (picked[next]! - picked[next - 1]!);
    const [a, b] = [chosen[next - 1]!, chosen[next]!];
    return { yaw: a.yaw + (b.yaw - a.yaw) * u, pitch: a.pitch + (b.pitch - a.pitch) * u };
  });
}
