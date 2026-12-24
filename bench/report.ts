/** Builds bench/results from what is cached in BENCH_DIR. */
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CONDITIONS, correlation, kappa, mean, paired, QUESTIONS, scoreOf, summarise } from './lib.ts';
import type { Cell, Task, Verdict } from './lib.ts';
import { BENCH, claudeSpent, DATA, lintScene, readJson, sceneFile, writeJson } from './exec.ts';
import { contactSheet } from './render.ts';
import { finalHash, tasks, trails, verdictFile } from './run.ts';

const RESULTS = join(BENCH, 'results');

async function cellsOf(chosen: readonly Task[], MODELS: readonly string[], JUDGES: readonly string[]): Promise<{ cells: (Cell & { modelId: string; allows: boolean })[]; missing: string[] }> {
  const cells: (Cell & { modelId: string; allows: boolean })[] = [];
  const missing: string[] = [];
  const undrawn = readJson<Record<string, string>>(join(DATA, 'render-failures.json')) ?? {};
  const all = trails();
  for (const task of chosen) {
    for (const model of MODELS) {
      const trail = all.find((t) => t.task === task.id && t.model === model);
      if (!trail) {
        missing.push(`${task.id}/${model}: no answers`);
        continue;
      }
      for (const condition of CONDITIONS) {
        const hash = finalHash(trail, condition);
        const lint = hash ? await lintScene(hash) : null;
        const crashed = !lint || lint.crashed;
        const verdicts: Record<string, Verdict> = {};
        if (!crashed && !undrawn[hash!]) {
          for (const judge of JUDGES) {
            const verdict = readJson<Verdict>(verdictFile(hash!, task.id, judge));
            if (verdict) verdicts[judge] = verdict;
            else missing.push(`${task.id}/${model}/${condition}: no verdict from ${judge}`);
          }
        }
        cells.push({
          task: task.id, model, condition, hash, crashed, verdicts,
          // A scene that runs in Node but not in the browser shows nothing either.
          ...(hash && undrawn[hash] ? { crashed: true } : {}),
          rounds: condition === 'A' ? 0 : trail[condition].length,
          errors: lint?.errors ?? 0, warnings: lint?.warnings ?? 0,
          modelId: trail.A[0]!.modelId,
          allows: !!hash && /\ballow\s*:/.test(readScene(hash)),
        });
      }
    }
  }
  return { cells, missing };
}

const readScene = (hash: string): string => readFileSync(sceneFile(hash), 'utf8');

const f = (value: number, digits = 1): string => (Number.isNaN(value) ? '–' : value.toFixed(digits));

function mainTable(cells: readonly Cell[], MODELS: readonly string[]): string {
  const rows = ['| Model | Condition | Judge score 0–10 | Main object visible throughout | Event | Camera | Looks right | Linter errors | Crashed |', '|---|---|---|---|---|---|---|---|---|'];
  for (const model of [...MODELS, 'all']) {
    for (const condition of CONDITIONS) {
      const s = summarise(cells.filter((c) => (model === 'all' || c.model === model) && c.condition === condition));
      if (!s.n) continue;
      const of = (k: number) => `${k}/${s.n}`;
      rows.push(`| ${model} | ${condition} | ${f(s.score)} | ${of(s.yes.visible)} | ${of(s.yes.event)} | ${of(s.yes.camera)} | ${of(s.yes.looks_right)} | ${s.errors} | ${of(s.crashes)} |`);
    }
  }
  return rows.join('\n');
}

function pairTable(cells: readonly Cell[], MODELS: readonly string[], JUDGES: readonly string[]): string {
  const hit = new Set(cells.filter((c) => c.condition === 'A' && (c.crashed || c.errors > 0)).map((c) => `${c.task}/${c.model}`));
  const groups: [string, readonly Cell[]][] = [
    ['all pairs', cells],
    ['first attempt had linter errors or crashed', cells.filter((c) => hit.has(`${c.task}/${c.model}`))],
    ['first attempt was clean (C = A by design)', cells.filter((c) => !hit.has(`${c.task}/${c.model}`))],
    ...MODELS.map((m): [string, Cell[]] => [m, cells.filter((c) => c.model === m)]),
    ...(JUDGES.length > 1 ? JUDGES : []).map((j): [string, Cell[]] => [`judge ${j} only`, cells.map((c) => ({ ...c, verdicts: c.verdicts[j] ? { [j]: c.verdicts[j] } : {} }))]),
  ];
  const rows = ['| Pairs | Comparison | n | Better | Same (±0.5) | Worse | Better by 2+ | Worse by 2+ | Mean score difference |', '|---|---|---|---|---|---|---|---|---|'];
  for (const [name, group] of groups) {
    for (const [from, to] of [['A', 'B'], ['A', 'C'], ['B', 'C']] as const) {
      const p = paired(group, from, to);
      if (p.n) rows.push(`| ${name} | ${to} against ${from} | ${p.n} | ${p.wins} | ${p.ties} | ${p.losses} | ${p.clearWins} | ${p.clearLosses} | ${f(p.meanDifference, 2)} |`);
    }
  }
  return rows.join('\n');
}

function agreement(cells: readonly Cell[], JUDGES: readonly string[]) {
  if (JUDGES.length < 2) return null;
  const unique = new Map(cells.filter((c) => Object.keys(c.verdicts).length === JUDGES.length).map((c) => [`${c.hash}/${c.task}`, c.verdicts]));
  const both = [...unique.values()].map((v) => [v[JUDGES[0]!]!, v[JUDGES[1]!]!] as const);
  const scores = both.map(([a, b]) => [a.score, b.score] as const);
  return {
    pictures: both.length,
    questions: Object.fromEntries(QUESTIONS.map((q) => {
      const pairs = both.map(([a, b]) => [a[q], b[q]] as const);
      return [q, { same: pairs.filter(([a, b]) => a === b).length, yesFirst: pairs.filter(([a]) => a).length, yesSecond: pairs.filter(([, b]) => b).length, kappa: kappa(pairs) }];
    })),
    score: {
      meanFirst: mean(scores.map((s) => s[0])), meanSecond: mean(scores.map((s) => s[1])),
      meanAbsoluteDifference: mean(scores.map(([a, b]) => Math.abs(a - b))),
      withinOne: scores.filter(([a, b]) => Math.abs(a - b) <= 1).length, correlation: correlation(scores),
    },
  };
}

function agreementText(a: NonNullable<ReturnType<typeof agreement>>, JUDGES: readonly string[]): string {
  const rows = [`Judges: ${JUDGES[0]} and ${JUDGES[1]}, ${a.pictures} distinct pictures.`, '', `| Question | Same answer | Yes by ${JUDGES[0]} | Yes by ${JUDGES[1]} | Cohen's kappa |`, '|---|---|---|---|---|'];
  for (const [q, v] of Object.entries(a.questions)) rows.push(`| ${q} | ${v.same}/${a.pictures} | ${v.yesFirst} | ${v.yesSecond} | ${f(v.kappa, 2)} |`);
  const s = a.score;
  rows.push('', `Score: mean ${f(s.meanFirst)} and ${f(s.meanSecond)}, mean absolute difference ${f(s.meanAbsoluteDifference, 2)}, within one point on ${s.withinOne}/${a.pictures}, correlation ${f(s.correlation, 2)}.`);
  return rows.join('\n');
}

/** Where the linter and both judges disagree. To be checked by eye, not a verdict on either. */
function disagreements(cells: readonly Cell[], JUDGES: readonly string[]) {
  const seen = new Set<string>();
  const missed: string[] = [];
  const suspicious: string[] = [];
  for (const c of cells) {
    const verdicts = Object.values(c.verdicts);
    if (c.crashed || verdicts.length < JUDGES.length || seen.has(c.hash!)) continue;
    seen.add(c.hash!);
    const name = `${c.task}/${c.model}/${c.condition} (${c.hash})`;
    if (c.errors === 0 && (verdicts.every((v) => !v.visible) || verdicts.every((v) => !v.looks_right))) {
      missed.push(`${name}: ${verdicts.map((v) => v.note).join(' | ')}`);
    }
    if (c.errors > 0 && verdicts.every((v) => v.visible && v.looks_right)) suspicious.push(`${name}: ${c.errors} errors`);
  }
  return { linterCleanButJudgesUnhappy: missed, linterErrorsButJudgesHappy: suspicious };
}

/** The same judge asked twice about the same picture: how large a difference means nothing. */
function retest(cells: readonly Cell[], judge: string) {
  const pairs = new Map<string, [Verdict, Verdict]>();
  for (const c of cells) {
    const first = c.verdicts[judge];
    const second = first && readJson<Verdict>(verdictFile(c.hash!, c.task, judge, 'retest'));
    if (first && second) pairs.set(`${c.hash}/${c.task}`, [first, second]);
  }
  const all = [...pairs.values()];
  return {
    pictures: all.length,
    sameScore: all.filter(([a, b]) => a.score === b.score).length,
    withinOne: all.filter(([a, b]) => Math.abs(a.score - b.score) <= 1).length,
    meanAbsoluteDifference: mean(all.map(([a, b]) => Math.abs(a.score - b.score))),
    sameAnswer: Object.fromEntries(QUESTIONS.map((q) => [q, all.filter(([a, b]) => a[q] === b[q]).length])),
  };
}

/** Task and model pairs where C differs most from B, and A to break ties. */
function ranked(cells: readonly Cell[]) {
  const at = (task: string, model: string, condition: string) => cells.find((c) => c.task === task && c.model === model && c.condition === condition)!;
  return cells.filter((c) => c.condition === 'C').map((c) => {
    const [a, b] = [at(c.task, c.model, 'A'), at(c.task, c.model, 'B')];
    return { task: c.task, model: c.model, a, b, c, gain: scoreOf(c) - scoreOf(b), overA: scoreOf(c) - scoreOf(a) };
  }).sort((x, y) => y.gain - x.gain || y.overA - x.overA);
}

export async function report(chosen: Task[], MODELS: readonly string[], JUDGES: readonly string[]): Promise<void> {
  const { cells, missing } = await cellsOf(chosen, MODELS, JUDGES);
  // Only a complete run may replace the published results.
  const complete = missing.length === 0 && chosen.length === tasks.length;
  const out = complete ? RESULTS : join(DATA, 'partial-results');
  mkdirSync(out, { recursive: true });
  if (!complete) console.log(`incomplete run (${missing.length} missing): writing to ${out}`);
  rmSync(join(out, 'scenes'), { recursive: true, force: true });
  rmSync(join(out, 'sheets'), { recursive: true, force: true });
  for (const c of cells) {
    if (!c.hash) continue;
    mkdirSync(join(out, 'scenes', c.task), { recursive: true });
    copyFileSync(sceneFile(c.hash), join(out, 'scenes', c.task, `${c.model}-${c.condition}.ts`));
  }
  const order = ranked(cells);
  const top = order.slice(0, 3);
  const picks = [...top.map((p, i) => ({ ...p, name: `gain-${i + 1}` })), ...order.slice(3).slice(-3).reverse().map((p, i) => ({ ...p, name: `worst-${i + 1}` }))];
  const request = (id: string) => chosen.find((t) => t.id === id)!.request;
  for (const p of picks) {
    await contactSheet(join(out, 'sheets', `${p.name}-${p.task}-${p.model}.jpg`), `${p.task} · ${p.model} · "${request(p.task)}"`,
      [p.a, p.b, p.c].map((c) => ({ label: `${c.condition}: judge score ${f(scoreOf(c))}, linter errors ${c.errors}${c === p.c && p.c.hash === p.a.hash ? ' (same file as A: the report was clean)' : ''}`, hash: c.hash })));
  }
  const agreed = agreement(cells, JUDGES);
  const again = retest(cells, JUDGES[0]!);
  const noise = [
    ...(agreed ? [agreementText(agreed, JUDGES), ''] : [`One judge: ${JUDGES[0]}, from the same family as the models it judges. No agreement between judges can be reported.`, '']),
    ...(again.pictures ? [`${JUDGES[0]} asked twice about ${again.pictures} pictures: same score on ${again.sameScore}, within one point on ${again.withinOne}, mean absolute difference ${f(again.meanAbsoluteDifference, 2)}. Same yes/no: ${QUESTIONS.map((q) => `${q} ${again.sameAnswer[q]}/${again.pictures}`).join(', ')}.`] : []),
  ].join('\n');
  writeJson(join(out, 'results.json'), {
    tasks: chosen, judges: JUDGES, claudeCostUsd: claudeSpent(), missing, agreement: agreed, retest: again,
    disagreements: disagreements(cells, JUDGES), cells,
  });
  const perTask = ['| Task | Model | A | B | C | B rounds | C rounds | Errors A/B/C | C added `allow` |', '|---|---|---|---|---|---|---|---|---|'];
  for (const c of cells.filter((x) => x.condition === 'C')) {
    const [a, b] = ['A', 'B'].map((k) => cells.find((x) => x.task === c.task && x.model === c.model && x.condition === k)!) as [typeof c, typeof c];
    const show = (x: typeof c) => (x.crashed ? 'crash' : f(scoreOf(x)));
    perTask.push(`| ${c.task} | ${c.model} | ${show(a)} | ${show(b)} | ${show(c)} | ${b.rounds} | ${c.rounds} | ${a.errors}/${b.errors}/${c.errors} | ${c.allows && !a.allows ? 'yes' : ''} |`);
  }
  const ids = [...new Set(cells.map((c) => `${c.model}: ${c.modelId}`))];
  writeFileSync(join(out, 'table.md'), [
    '# Results', '', `${chosen.length} tasks × ${MODELS.length} models. A: first attempt. B: self-review, no tool. C: Kinoform report.`,
    'Visible, event, camera and looks right count scenes where every judge said yes. A crashed scene scores 0.\nThe linter error count favours C by construction: C is shown that report. Compare conditions by the judge.', '',
    mainTable(cells, MODELS), '', '## Paired comparisons', '', pairTable(cells, MODELS, JUDGES), '', '## How far to trust the judge', '', noise, '',
    '## Every scene', '', perTask.join('\n'), '', '## Model ids', '', ...ids.map((i) => `- ${i}`), '',
    ...(missing.length ? ['## Missing', '', ...missing.map((m) => `- ${m}`), ''] : []),
  ].join('\n'));
  console.log(mainTable(cells, MODELS));
  console.log(pairTable(cells, MODELS, JUDGES));
  console.log(noise);
  console.log('missing:', missing.length, 'picks:', picks.map((p) => `${p.name} ${p.task}/${p.model} ${f(p.gain)}`).join('; '));
}
