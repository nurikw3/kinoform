/**
 * node bench/run.ts generate [--only gift,apple] [--gemini]
 * node bench/run.ts judge    [--only ...] [--gemini] [--retest]
 * node bench/run.ts report   [--only ...] [--gemini]
 * node bench/run.ts all      [--only ...] [--gemini]     the three in turn
 * --models a,b picks the models by id and leaves the Claude judge alone.
 * Claude models only unless --gemini or --models. Everything is cached in BENCH_DIR, so a stopped run goes on
 * where it was, and adding --gemini later asks nothing of Claude again.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { extractCode, firstPrompt, isUnchanged, MAX_ROUNDS, parseVerdict, reportPrompt, reviewPrompt, screen } from './lib.ts';
import type { Condition, Task, Verdict } from './lib.ts';
import { ask, BENCH, claudeSpent, DATA, ENGINE, geminiLeft, isGemini, lintScene, readJson, saveScene, sceneFile, writeJson } from './exec.ts';
import type { Linted } from './exec.ts';
import { renderSheets, sheetFile } from './render.ts';
import { report } from './report.ts';

const CLAUDE_MODELS = ['claude-haiku-5-5', 'claude-sonnet-5-6', 'claude-opus-5-6'];
const GEMINI_MODELS = ['gemini-4-neon-high', 'gemini-4-carbon-high', 'gemini-helium-high'];
const CLAUDE_JUDGE = 'claude-sonnet-5-6';
const GEMINI_JUDGE = 'gemini-4-carbon-high';
export const modelsFor = (gemini: boolean): string[] => [...CLAUDE_MODELS, ...(gemini ? GEMINI_MODELS : [])];
export const judgesFor = (gemini: boolean): string[] => [CLAUDE_JUDGE, ...(gemini ? [GEMINI_JUDGE] : [])];
/** Reported cost in USD. Writing stops earlier than judging, so that what was written gets judged. */
const WRITE_CAP = 18;
const JUDGE_CAP = 19.8;
const GEMINI_FLOOR = Number(process.env.BENCH_GEMINI_FLOOR ?? 20);

export const tasks = JSON.parse(readFileSync(join(BENCH, 'tasks.json'), 'utf8')) as Task[];
const api = readFileSync(join(ENGINE, 'docs', 'scene-api.md'), 'utf8');

export interface Round {
  modelId: string;
  /** Null: no code in the answer. */
  hash: string | null;
  unchanged: boolean;
}

export interface Trail {
  task: string;
  model: string;
  A: Round[];
  B: Round[];
  C: Round[];
}

export const trailFile = (task: string, model: string): string => join(DATA, 'trails', `${task}--${model}.json`);

const guard = (model: string, cap: number) => async (): Promise<void> => {
  if (isGemini(model)) {
    const left = await geminiLeft();
    if (left <= GEMINI_FLOOR) throw new Error(`stop: Gemini weekly quota at ${left}%`);
  } else if (claudeSpent() >= cap) {
    throw new Error(`stop: Claude spent ${claudeSpent().toFixed(2)} USD`);
  }
};

/** A quota or budget that will refuse the next call too. */
const isStop = (error: unknown): boolean => /^stop:|limit ·|hit your .*limit|usage limit/i.test((error as Error).message);

async function check(hash: string | null): Promise<Linted> {
  if (!hash) return { crashed: true, errors: 0, warnings: 0, text: 'The answer had no TypeScript file with a default export.', report: null };
  const odd = screen(readFileSync(sceneFile(hash), 'utf8'));
  const reviewed = readJson<string[]>(join(DATA, 'reviewed.json')) ?? [];
  if (odd.length && !reviewed.includes(hash)) throw new Error(`held for review: ${sceneFile(hash)} (${odd.join(', ')})`);
  return lintScene(hash);
}

async function turn(model: string, prompt: string, previous: string | null): Promise<Round> {
  const answer = await ask(model, prompt, { guard: guard(model, WRITE_CAP) });
  const code = extractCode(answer.text);
  const unchanged = isUnchanged(answer.text);
  return { modelId: answer.modelId, hash: code ? saveScene(code) : unchanged ? previous : null, unchanged };
}

const codeOf = (hash: string | null): string => (hash ? readFileSync(sceneFile(hash), 'utf8').trimEnd() : '// no file');

async function attempt(task: Task, model: string): Promise<void> {
  const first = await turn(model, firstPrompt(api, task.request), null);
  const trail: Trail = { task: task.id, model, A: [first], B: [], C: [] };
  await check(first.hash);

  let hash = first.hash;
  for (let i = 0; i < MAX_ROUNDS; i++) {
    const next = await turn(model, reviewPrompt(api, task.request, codeOf(hash)), hash);
    trail.B.push(next);
    // An answer without code leaves the file as it was.
    hash = next.hash ?? hash;
    await check(hash);
    if (next.unchanged) break;
  }

  hash = first.hash;
  for (let i = 0; i < MAX_ROUNDS; i++) {
    const lint = await check(hash);
    if (!lint.crashed && lint.errors === 0) break;
    const next = await turn(model, reportPrompt(api, task.request, codeOf(hash), lint.text, lint.crashed), hash);
    trail.C.push(next);
    hash = next.hash ?? hash;
  }
  await check(hash);
  writeJson(trailFile(task.id, model), trail);
}

export const finalHash = (trail: Trail, condition: Condition): string | null => {
  let hash = trail.A[0]!.hash;
  if (condition !== 'A') for (const round of trail[condition]) hash = round.hash ?? hash;
  return hash;
};

export function trails(): Trail[] {
  const folder = join(DATA, 'trails');
  mkdirSync(folder, { recursive: true });
  return readdirSync(folder).map((f) => readJson<Trail>(join(folder, f))!);
}

/** One call at a time, task by task, so that a stopped run has whole tasks. False: stopped. */
async function generate(chosen: Task[], models: string[]): Promise<boolean> {
  for (const task of chosen) {
    for (const model of models) {
      try {
        await attempt(task, model);
        console.log('done', task.id, model, `${claudeSpent().toFixed(2)} USD`);
      } catch (error) {
        console.log('FAILED', task.id, model, String((error as Error).message).slice(0, 400));
        if (isStop(error)) return false;
      }
    }
  }
  return true;
}

export const verdictFile = (hash: string, task: string, judge: string, pass: '' | 'retest' = ''): string =>
  join(DATA, pass ? 'retest' : 'verdicts', `${hash}--${task}--${judge}.json`);

/**
 * Each picture is judged alone, in a fresh call that gets the request and the 12 frames and nothing
 * else. `retest` asks a second time, to show how much a judge differs from itself.
 */
async function judge(chosen: Task[], models: string[], judges: string[], pass: '' | 'retest' = ''): Promise<void> {
  const wanted = new Map<string, { hash: string; task: Task }>();
  for (const trail of trails()) {
    const task = chosen.find((t) => t.id === trail.task);
    if (!task || !models.includes(trail.model)) continue;
    for (const condition of ['A', 'B', 'C'] as const) {
      const hash = finalHash(trail, condition);
      if (hash && !(await check(hash)).crashed) wanted.set(`${hash}/${task.id}`, { hash, task });
    }
  }
  const failed = await renderSheets([...wanted.values()].map((w) => w.hash));
  const failures = join(DATA, 'render-failures.json');
  // Keeps what earlier runs with other tasks found, except scenes that can be drawn now.
  const earlier = Object.entries(readJson<Record<string, string>>(failures) ?? {}).filter(([hash]) => !existsSync(sheetFile(hash)));
  writeJson(failures, { ...Object.fromEntries(earlier), ...failed });
  console.log(`${wanted.size} pictures to judge, ${Object.keys(failed).length} could not be drawn`);
  const rubric = readFileSync(join(BENCH, 'rubric.md'), 'utf8').split('\n').slice(1).join('\n');
  // Sorted by content hash, so the order says nothing about model or condition.
  const items = [...wanted.values()].filter((w) => !failed[w.hash]).sort((a, b) => a.hash.localeCompare(b.hash));
  for (const name of judges) {
    for (const { hash, task } of items) {
      const file = verdictFile(hash, task.id, name, pass);
      if (readJson(file)) continue;
      try {
        const answer = await ask(name, rubric.replace('{REQUEST}', task.request),
          { image: sheetFile(hash), tag: pass, guard: guard(name, JUDGE_CAP) });
        const verdict: Verdict | null = parseVerdict(answer.text);
        if (verdict) writeJson(file, { ...verdict, modelId: answer.modelId });
        else console.log('unreadable verdict', name, hash, answer.text.slice(0, 200));
      } catch (error) {
        console.log('judge FAILED', name, hash, String((error as Error).message).slice(0, 300));
        if (isStop(error)) break;
      }
    }
    console.log('judge finished', name);
  }
  console.log(`Claude ${claudeSpent().toFixed(2)} USD`);
}

if (import.meta.main) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { only: { type: 'string' }, models: { type: 'string' }, gemini: { type: 'boolean', default: false }, retest: { type: 'boolean' } },
  });
  const only = values.only?.split(',');
  const chosen = tasks.filter((t) => !only || only.includes(t.id));
  const known = modelsFor(true);
  const models = values.models?.split(',') ?? modelsFor(values.gemini);
  const unknown = models.filter((m) => !known.includes(m));
  if (unknown.length) throw new Error(`unknown model: ${unknown.join(', ')}. Known: ${known.join(', ')}`);
  const judges = judgesFor(values.gemini);
  const command = positionals[0];
  if (!['generate', 'judge', 'report', 'all'].includes(command ?? '')) {
    console.log('usage: node bench/run.ts generate|judge|report|all [--only id,id] [--models id,id] [--gemini] [--retest]');
  } else {
    if (command === 'generate' || command === 'all') await generate(chosen, models);
    if (command === 'judge' || command === 'all') await judge(chosen, models, judges, values.retest ? 'retest' : '');
    if (command === 'report' || command === 'all') await report(chosen, models, judges);
  }
}
