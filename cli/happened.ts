import { Mesh, Vector3 } from 'three';
import type { Object3D } from 'three';
import type { BakedScene, SubjectSummary } from '../src/core/types.ts';
import { crowdsOf, stemOf } from '../src/lint/crowd.ts';
import { visibleAtEnd } from './at-end.ts';

/** Metres: anything less is not a move worth telling. */
const MOVED = 0.02;
/** Degrees. */
const TIPPED = 5;
const TIPPED_OVER = 45;
/** Degrees from upright at the end: below the first it still stands, from the second it is down. */
const LEANING = 15;
const FALLEN = 60;
/** Lines about subjects, besides the header, the count of the rest, the state at the end and the closing line. */
const MAX_LINES = 5;
const SHOWN_UNGROUPED = 6;

const COMPARE = 'Compare this with the request: did what was asked actually happen?';

interface Told {
  summary: SubjectSummary;
  object: Object3D;
  distance: number;
}

const point = (p: readonly number[]): string => `(${p.map((v) => v.toFixed(2)).join(', ')})`;
const percent = (share: number): string => `${Math.floor(share * 100 + 1e-6)}%`;

/** A ball that rolled has turned, but nobody would say it tipped. */
function isBall(object: Object3D): boolean {
  return object instanceof Mesh && object.geometry.type === 'SphereGeometry';
}

/** For objects that end where they began: whether they were somewhere else in between. */
function wandered(baked: BakedScene, objects: readonly Object3D[]): Set<Object3D> {
  const found = new Set<Object3D>();
  if (objects.length === 0) return found;
  baked.applyFrame(0);
  const starts = objects.map((object) => object.getWorldPosition(new Vector3()));
  const now = new Vector3();
  for (let frame = 1; frame < baked.frameCount; frame++) {
    baked.applyFrame(frame);
    objects.forEach((object, i) => {
      if (object.getWorldPosition(now).distanceTo(starts[i]!) >= MOVED) found.add(object);
    });
  }
  baked.applyFrame(0);
  return found;
}

function isStill({ summary, distance }: Told): boolean {
  return distance < MOVED && !summary.partsMoved;
}

function lineFor(told: Told, away: ReadonlySet<Object3D>): string {
  const { summary, object, distance } = told;
  const { name, from, to, tilt, inFrame, partsMoved } = summary;
  const tipped = tilt >= TIPPED && !isBall(object) ? `tipped ${Math.round(tilt)}°` : '';
  const covered = summary.hidden > 0 ? `, hidden ${percent(Math.max(summary.hidden, 0.01))} of it` : '';
  const seen = `in frame ${percent(inFrame)} of the time${covered}`;
  if (distance >= MOVED) {
    return [`${name} ended ${distance.toFixed(2)} m from its start, ${point(from)} → ${point(to)}`, tipped, seen]
      .filter(Boolean).join(', ');
  }
  const still = away.has(object) ? `${name} moved and returned to its start`
    : partsMoved ? `${name} stayed in place, its parts moved` : `${name} did not move`;
  return [still, tipped, inFrame < 1 || covered ? seen : ''].filter(Boolean).join(', ');
}

/** One line about many like objects, such as cube-1 to cube-80. */
function lineForCrowd(stem: string, members: readonly Told[]): string {
  const moved = members.filter((m) => m.distance >= MOVED);
  const tipped = members.filter((m) => m.summary.tilt >= TIPPED_OVER && !isBall(m.object)).length;
  const furthest = Math.max(...moved.map((m) => m.distance));
  const seen = members.reduce((sum, m) => sum + m.summary.inFrame, 0) / members.length;
  const hidden = members.reduce((sum, m) => sum + m.summary.hidden, 0) / members.length;
  const covered = hidden >= 0.005 ? `, hidden ${percent(hidden)}` : '';
  const travel = moved.length
    ? `${moved.length} ended away from ${moved.length === 1 ? 'its' : 'their'} start (up to ${furthest.toFixed(2)} m)`
    : 'none ended away from its start';
  return `${members.length} "${stem}" objects: ${travel}, ${tipped} tipped over ${TIPPED_OVER}°, `
    + `in frame ${percent(seen)} of the time${covered} on average`;
}

function interest({ summary, distance }: Told): number {
  return distance + summary.tilt / 90 + (1 - summary.inFrame) * 2 + summary.hidden * 2 + Number(summary.partsMoved);
}

function stateOf({ summary, object }: Told, visible: number | null): string {
  const degrees = Math.round(summary.tilt);
  const stands = isBall(object) ? ''
    : summary.tilt < LEANING ? `still upright (tilt ${degrees}°)`
    : summary.tilt < FALLEN ? `tipped ${degrees}° but not down` : `fallen (tilt ${degrees}°)`;
  const seen = visible === null ? '' : `${percent(visible)} visible`;
  return `${summary.name}: ${[stands, seen].filter(Boolean).join(', ') || 'nothing to see'}`;
}

/** The last frame, which the shares over the whole scene do not show: did it fall, and can one tell? */
function lineForEnd(baked: BakedScene, told: readonly Told[]): string {
  const visible = visibleAtEnd(baked, told.map(({ object }) => object));
  return `At the end: ${told.map((one, i) => stateOf(one, visible[i]!)).join('; ')}`;
}

/** A short account of what became of the subjects, for a reader to hold against what was asked. */
export function happened(subjects: readonly SubjectSummary[], baked: BakedScene): string[] {
  if (subjects.length === 0) return [];
  const objects = [...baked.tags].filter(([, tag]) => tag.subject).map(([object]) => object);
  const all = subjects.map((summary, i): Told => ({
    summary, object: objects[i]!, distance: new Vector3(...summary.from).distanceTo(new Vector3(...summary.to)),
  }));

  const groups = new Map<string, Told[]>();
  const crowds = all.length > SHOWN_UNGROUPED ? crowdsOf(subjects.map((s) => s.name)) : new Set<string>();
  all.forEach((told, i) => {
    const stem = crowds.has(stemOf(told.summary.name)) ? stemOf(told.summary.name) : `${i}`;
    groups.set(stem, [...(groups.get(stem) ?? []), told]);
  });
  // Whatever stayed as it was goes last.
  const rank = ([, members]: [string, Told[]]): number =>
    (members.every(isStill) ? -1 : Math.max(...members.map(interest)));
  const limit = groups.size > SHOWN_UNGROUPED ? MAX_LINES : SHOWN_UNGROUPED;
  const chosen = [...groups].sort((a, b) => rank(b) - rank(a)).slice(0, limit);

  const single = chosen.filter(([, m]) => m.length === 1).map(([, m]) => m[0]!);
  const away = wandered(baked, single.filter((told) => told.distance < MOVED).map((told) => told.object));
  // Subjects with nothing to tell share one line.
  const quiet = new Set(single.filter((told) =>
    isStill(told) && !away.has(told.object) && told.summary.tilt < TIPPED && told.summary.inFrame >= 1
      && told.summary.hidden === 0));
  const lines = chosen.flatMap(([stem, members]) => {
    if (members.length > 1) return [lineForCrowd(stem, members)];
    return quiet.has(members[0]!) ? [] : [lineFor(members[0]!, away)];
  });
  if (quiet.size) lines.push(`${[...quiet].map((told) => told.summary.name).join(', ')} did not move`);

  const left = all.length - chosen.reduce((sum, [, members]) => sum + members.length, 0);
  const hasCrowd = chosen.some(([, members]) => members.length > 1);
  if (left > 0) lines.push(`${left} more subjects left out; --json has them all`);
  else if (hasCrowd) lines.push('--json has every subject separately');
  const eventful = single.filter((told) => !quiet.has(told));
  if (eventful.length) lines.push(lineForEnd(baked, eventful));
  return [...lines, COMPARE];
}
