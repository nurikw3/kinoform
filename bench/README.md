# Benchmark: does the Kinoform report help a model stage a 3D animation?

Results: [results/table.md](results/table.md). Data: `results/results.json`. Scenes: `results/scenes/`.
Contact sheets of the pairs where C differs most from B, both ways: `results/sheets/`.

## Method

- **Tasks.** Ten requests in [tasks.json](tasks.json), two each for chase, orbit, reveal, crane and
  static camera. Written before any output was seen and not changed after.
- **Models.** Claude only so far: `claude-haiku-5-5`, `claude-sonnet-5-6`, `claude-opus-5-6`, through
  `claude -p --safe-mode --strict-mcp-config --tools "" --no-session-persistence`. Every call is fresh.
- **Prompt.** The text of `docs/scene-api.md`, the request, "answer with one TypeScript file".
- **Conditions**, all three starting from the same first answer:
  - **A**: the first attempt.
  - **B** (control): asked up to 3 times to re-check and improve its own code, with no tool; it may
    answer UNCHANGED to stop.
  - **C**: given the linter's report with "What happened", up to 3 times; stops when there are no
    errors. A crashed scene gets the error message. A clean first attempt is never sent back, so C = A.
- **Judge.** 12 evenly spaced frames, no titles, times or lint marks. One picture per call with the
  request and [rubric.md](rubric.md) (written before judging). The judge does not know the model, the
  condition or the lint result; pictures are judged in content-hash order. Identical code gets one verdict.
- A crashed scene scores 0 and counts as "no" on every question.

## Limits

- **One judge, `claude-sonnet-5-6`, from the same family as the contestants**, one of which it is. No
  second vendor yet, so no inter-judge agreement. It was asked twice to show its own noise.
- **The linter error count favours C by construction**, because C is shown that report. Only the
  judge's scores compare the conditions.
- Ten tasks and three models: 30 pairs, 10 per model. Too few for percentages or a ranking of models.
- Asked twice about the same picture, the judge often differs by one point, so read one-point
  differences as noise; the tables also count differences of two points or more.
- The judge sees 12 still frames, so it can miss short glitches and judges camera motion from stills.
- "Main object" is the judge's reading of the request; the linter uses what the model tagged.
- B and C differ in the number of rounds, since each stops by its own rule.
- Gemini: only a few tasks are answered so far, because of the weekly quota; they are in no table.

## Rerun

Needs Node 26, Google Chrome, macOS (`sandbox-exec`) and a logged-in `claude` CLI.

```bash
export BENCH_DIR=~/kinoform-bench       # raw answers and cache; keep it, a rerun costs nothing with it
node bench/run.ts all                   # write, lint, render, judge, report: Claude only
node bench/run.ts judge --retest        # optional: ask the judge a second time
node bench/run.ts all --gemini          # later: adds three Gemini models and a Gemini judge (needs `agy`)
node bench/run.ts report                # rebuild bench/results from the cache
```

`--only gift,apple` limits the tasks. `--models gemini-4-neon-high` picks models by id
and keeps the Claude judge. An incomplete run writes to `partial-results` in `BENCH_DIR` and
leaves the published results alone. `BENCH_ENGINE` points at another checkout of Kinoform to pin the
linter and the API text; the published run used a copy frozen on the day. Reports are cached, so use a
new `BENCH_DIR` for another engine. `BENCH_HEAVY` is an optional
wrapper command for linting and rendering. After `--gemini`, `report` needs `--gemini` too.

A run stops at 18 USD of reported cost for writing and 19.8 for judging, at a Claude session limit, and
when the Gemini weekly quota is down to 20% (`BENCH_GEMINI_FLOOR` changes that). Run it again to go on.

## Safety

Scene files are untrusted code. Before a run each file is screened for imports other than `three` and
for calls that reach outside; a hit holds the file until its hash is listed in `reviewed.json` in
`BENCH_DIR`. The linter runs under `sandbox-exec` with no network, no writes outside the scene's own
folder, no reading of home folders and no other programs. Storyboards run the scene only inside headless
Chrome, which can reach no address but this machine (127.0.0.1, any port).

## What the first run showed about the linter

Seen by eye on a few sheets and reports, not measured.

- **All of C's gains sit in the 7 pairs whose first attempt had errors.** For the other 23, C is the
  first attempt by design, so where those were bad, C stayed bad and B sometimes did better.
- **Missed:** a pendulum that never knocks the can off was reported OK, although "What happened" said
  the can ended 0.02 m from its start. The protocol never sends a clean report back, so the model did
  not see that line. An agent using Kinoform through MCP would.
- **Doubtful:** overlaps of 2–4 cm between the stacked balls of a snowman are errors, and stayed after
  3 rounds in two scenes the judge scored 7. A ball still inside its closed box is reported as hidden.
- In both sled scenes that gained 3 points, the first report's "What happened" also showed a snowman
  that had not moved. The run cannot tell whether the errors or that block produced the gain.
- Where the camera follows an object over plain ground, the judge can read it as standing still,
  while the recorded positions say it moved.
