/** Seconds: how long a correction takes to build up and to die away. */
const SPEED_SPAN = 0.7;
const TURN_SPAN = 0.45;
const SWEEPS = 1200;
const OVERSHOOT = 1.6;

/** n · v >= c */
export interface HalfSpace {
  n: readonly number[];
  c: number;
}

const dot = (a: readonly number[], b: readonly number[]) => a.reduce((sum, v, i) => sum + v * b[i]!, 0);

/** The closest point that satisfies every half-space (Dykstra). */
export function project(point: readonly number[], spaces: readonly HalfSpace[], rounds = 12): number[] {
  let v = point.slice();
  if (spaces.every((s) => dot(s.n, v) >= s.c - 1e-9)) return v;
  const owed = spaces.map(() => 0);
  for (let round = 0; round < rounds; round++) {
    spaces.forEach((space, i) => {
      const length = dot(space.n, space.n);
      const step = Math.max(-owed[i]!, (space.c - dot(space.n, v)) / length);
      owed[i] = owed[i]! + step;
      if (step !== 0) v = v.map((x, axis) => x + step * space.n[axis]!);
    });
  }
  return v;
}

export interface Path {
  /** What each sample would be if nothing else mattered. */
  wanted: readonly (readonly number[])[];
  /** Limits of each sample. */
  limits?: readonly (readonly HalfSpace[])[];
  /** Index of the stretch between cuts: stretches are smoothed separately. */
  stretch: readonly number[];
  /** Seconds between samples. */
  step: number;
}

const BEND = [1, -2, 1];

/**
 * The smooth path closest to the wanted one: least distance, speed and acceleration of the
 * difference, within the limits.
 */
export function smooth({ wanted, limits, stretch, step }: Path): number[][] {
  const speed = (SPEED_SPAN / step) ** 2;
  const bend = (TURN_SPAN / step) ** 4;
  const count = wanted.length;
  const axes = wanted[0]?.length ?? 0;
  const value = wanted.map((w, i) => project(w, limits?.[i] ?? []));
  const delta = value.map((v, i) => v.map((x, a) => x - wanted[i]![a]!));
  const isJoined = (i: number, j: number): boolean => j >= 0 && j < count && stretch[i] === stretch[j];
  for (let sweep = 0; sweep < SWEEPS; sweep++) {
    for (let k = 0; k < count; k++) {
      const i = sweep % 2 ? count - 1 - k : k;
      let weight = 1;
      const pull = new Array<number>(axes).fill(0);
      for (const j of [i - 1, i + 1]) {
        if (!isJoined(i, j)) continue;
        weight += speed;
        for (let a = 0; a < axes; a++) pull[a]! += speed * delta[j]![a]!;
      }
      for (const middle of [i - 1, i, i + 1]) {
        if (!isJoined(i, middle - 1) || !isJoined(i, middle) || !isJoined(i, middle + 1)) continue;
        const own = BEND[i - middle + 1]!;
        weight += bend * own * own;
        BEND.forEach((other, at) => {
          const j = middle + at - 1;
          if (j !== i) for (let a = 0; a < axes; a++) pull[a]! -= bend * own * other * delta[j]![a]!;
        });
      }
      const free = value[i]!.map((x, a) => x + OVERSHOOT * (wanted[i]![a]! + pull[a]! / weight - x));
      value[i] = project(free, limits?.[i] ?? [], 6);
      delta[i] = value[i]!.map((x, a) => x - wanted[i]![a]!);
    }
  }
  return value.map((v, i) => project(v, limits?.[i] ?? [], 24));
}
