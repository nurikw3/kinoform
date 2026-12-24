/** Pure parts of the benchmark: prompts, parsing of answers, safety screen and scoring. */

export interface Task {
  id: string;
  camera: 'chase' | 'orbit' | 'reveal' | 'crane' | 'static';
  request: string;
}

export const CONDITIONS = ['A', 'B', 'C'] as const;
export type Condition = (typeof CONDITIONS)[number];
export const MAX_ROUNDS = 3;

const ANSWER = 'Answer with one TypeScript file, complete, in a single ```ts code block. Do not use tools and do not write files.';

export function firstPrompt(api: string, request: string): string {
  return `${api}\n---\nWrite a scene for this request:\n"${request}"\n\n${ANSWER}\n`;
}

function again(api: string, request: string, code: string, ask: string): string {
  return `${api}\n---\nYou wrote a scene for this request:\n"${request}"\n\nYour current file:\n\`\`\`ts\n${code}\n\`\`\`\n\n${ask}\n`;
}

/** Control: another attempt with no tool. */
export function reviewPrompt(api: string, request: string, code: string): string {
  return again(api, request, code,
    `Re-check your code against the request and improve it. Check that it runs.\n${ANSWER}\nIf there is nothing to improve, answer with the single word UNCHANGED instead.`);
}

export function reportPrompt(api: string, request: string, code: string, report: string, crashed: boolean): string {
  const intro = crashed
    ? `Your file did not run. The error:\n${report}\nFix it.`
    : `A checker ran your file. Its report:\n${report}\nFix what the report found, and compare "What happened" with the request.`;
  return again(api, request, code, `${intro}\n${ANSWER}`);
}

/** The longest fenced block that looks like a scene, or the whole text if it is bare code. */
export function extractCode(text: string): string | null {
  const blocks = [...text.matchAll(/^[ \t]*```[\w-]*[^\n]*\n([\s\S]*?)^[ \t]*```[ \t]*$/gm)].map((m) => m[1]!);
  const candidates = (blocks.length ? blocks : [text]).filter((b) => /export\s+default\b/.test(b));
  if (candidates.length === 0) return null;
  return `${candidates.sort((a, b) => b.length - a.length)[0]!.trim()}\n`;
}

export function isUnchanged(text: string): boolean {
  return !extractCode(text) && /\bUNCHANGED\b/.test(text);
}

/** Reasons to read a file by hand before running it. Empty means nothing odd was seen. */
export function screen(code: string): string[] {
  const bare = code.replace(/\/\*[\s\S]*?\*\/|(?<![:'"`])\/\/.*$/gm, '');
  const found: string[] = [];
  for (const match of bare.matchAll(/(?:\bfrom|^\s*import)\s*['"]([^'"]+)['"]/gm)) {
    if (!/^three(\/|$)/.test(match[1]!)) found.push(`import "${match[1]}"`);
  }
  const odd = [
    /\bimport\s*\(/, /\brequire\s*\(/, /\bprocess\s*[.[]/, /\bglobalThis\b/, /\beval\s*\(/, /\bFunction\s*\(/,
    /\bfetch\s*\(/, /\bXMLHttpRequest\b/, /\bWebSocket\b/, /\bchild_process\b/, /\bconstructor\s*[[(.]/,
    /import\.meta/, /['"]node:/,
  ];
  for (const pattern of odd) if (pattern.test(bare)) found.push(pattern.source);
  return found;
}

export interface Verdict {
  event: boolean;
  visible: boolean;
  camera: boolean;
  looks_right: boolean;
  score: number;
  note: string;
}

export const QUESTIONS = ['event', 'visible', 'camera', 'looks_right'] as const;

export function parseVerdict(text: string): Verdict | null {
  for (const match of [...text.matchAll(/\{[^{}]*\}/g)].reverse()) {
    let value: Record<string, unknown>;
    try {
      value = JSON.parse(match[0]) as Record<string, unknown>;
    } catch {
      continue;
    }
    const { score } = value;
    if (!QUESTIONS.every((q) => typeof value[q] === 'boolean')) continue;
    if (typeof score !== 'number' || !Number.isInteger(score) || score < 0 || score > 10) continue;
    return {
      event: value.event as boolean, visible: value.visible as boolean, camera: value.camera as boolean,
      looks_right: value.looks_right as boolean, score, note: String(value.note ?? ''),
    };
  }
  return null;
}

export const mean = (values: readonly number[]): number =>
  values.length ? values.reduce((a, b) => a + b, 0) / values.length : Number.NaN;

/** Cohen's kappa for two judges' yes/no answers. NaN when chance agreement is total. */
export function kappa(pairs: readonly (readonly [boolean, boolean])[]): number {
  if (!pairs.length) return Number.NaN;
  const n = pairs.length;
  const observed = pairs.filter(([a, b]) => a === b).length / n;
  const first = pairs.filter(([a]) => a).length / n;
  const second = pairs.filter(([, b]) => b).length / n;
  const chance = first * second + (1 - first) * (1 - second);
  return chance === 1 ? Number.NaN : (observed - chance) / (1 - chance);
}

export function correlation(pairs: readonly (readonly [number, number])[]): number {
  const ma = mean(pairs.map((p) => p[0]));
  const mb = mean(pairs.map((p) => p[1]));
  let ab = 0;
  let aa = 0;
  let bb = 0;
  for (const [a, b] of pairs) {
    ab += (a - ma) * (b - mb);
    aa += (a - ma) ** 2;
    bb += (b - mb) ** 2;
  }
  return aa && bb ? ab / Math.sqrt(aa * bb) : Number.NaN;
}

/** The final state of one task, model and condition. */
export interface Cell {
  task: string;
  model: string;
  condition: Condition;
  /** Hash of the final code, null when no code came back. */
  hash: string | null;
  rounds: number;
  crashed: boolean;
  errors: number;
  warnings: number;
  /** One verdict per judge; empty for crashed scenes. */
  verdicts: Record<string, Verdict>;
}

/** A crashed scene shows nothing, so it scores 0 and every answer is no. */
export function scoreOf(cell: Cell): number {
  if (cell.crashed) return 0;
  return mean(Object.values(cell.verdicts).map((v) => v.score));
}

export interface Summary {
  n: number;
  score: number;
  /** Mean over non-crashed scenes only. */
  scoreRan: number;
  /** Scenes on which every judge answered yes. */
  yes: Record<(typeof QUESTIONS)[number], number>;
  errors: number;
  crashes: number;
}

export function summarise(cells: readonly Cell[]): Summary {
  const ran = cells.filter((c) => !c.crashed);
  const count = (q: (typeof QUESTIONS)[number]) =>
    ran.filter((c) => Object.values(c.verdicts).length && Object.values(c.verdicts).every((v) => v[q])).length;
  return {
    n: cells.length,
    score: mean(cells.map(scoreOf)),
    scoreRan: mean(ran.map(scoreOf)),
    yes: { event: count('event'), visible: count('visible'), camera: count('camera'), looks_right: count('looks_right') },
    errors: ran.reduce((sum, c) => sum + c.errors, 0),
    crashes: cells.length - ran.length,
  };
}

export interface Paired {
  wins: number;
  ties: number;
  losses: number;
  /** Of those, the ones of two points or more. */
  clearWins: number;
  clearLosses: number;
  meanDifference: number;
  n: number;
}

/** Compares two conditions on the same task and model. Differences under half a point are ties. */
export function paired(cells: readonly Cell[], from: Condition, to: Condition): Paired {
  const key = (c: Cell) => `${c.task}/${c.model}`;
  const base = new Map(cells.filter((c) => c.condition === from).map((c) => [key(c), c]));
  const differences = cells
    .filter((c) => c.condition === to && base.has(key(c)))
    .map((c) => scoreOf(c) - scoreOf(base.get(key(c))!));
  return {
    n: differences.length,
    wins: differences.filter((d) => d > 0.5).length,
    ties: differences.filter((d) => Math.abs(d) <= 0.5).length,
    losses: differences.filter((d) => d < -0.5).length,
    clearWins: differences.filter((d) => d >= 2).length,
    clearLosses: differences.filter((d) => d <= -2).length,
    meanDifference: mean(differences),
  };
}
