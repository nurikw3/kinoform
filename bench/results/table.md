# Results

10 tasks × 3 models. A: first attempt. B: self-review, no tool. C: Kinoform report.
Visible, event, camera and looks right count scenes where every judge said yes. A crashed scene scores 0.
The linter error count favours C by construction: C is shown that report. Compare conditions by the judge.

| Model | Condition | Judge score 0–10 | Main object visible throughout | Event | Camera | Looks right | Linter errors | Crashed |
|---|---|---|---|---|---|---|---|---|
| claude-haiku-5-5 | A | 5.1 | 9/10 | 5/10 | 8/10 | 4/10 | 6 | 0/10 |
| claude-haiku-5-5 | B | 6.0 | 8/10 | 8/10 | 8/10 | 5/10 | 6 | 0/10 |
| claude-haiku-5-5 | C | 5.5 | 10/10 | 6/10 | 8/10 | 5/10 | 0 | 0/10 |
| claude-sonnet-5-6 | A | 6.9 | 10/10 | 8/10 | 9/10 | 10/10 | 1 | 0/10 |
| claude-sonnet-5-6 | B | 7.0 | 10/10 | 8/10 | 9/10 | 10/10 | 1 | 0/10 |
| claude-sonnet-5-6 | C | 7.2 | 10/10 | 9/10 | 10/10 | 10/10 | 1 | 0/10 |
| claude-opus-5-6 | A | 7.0 | 8/10 | 10/10 | 8/10 | 7/10 | 5 | 0/10 |
| claude-opus-5-6 | B | 6.9 | 8/10 | 10/10 | 8/10 | 7/10 | 5 | 0/10 |
| claude-opus-5-6 | C | 7.8 | 10/10 | 10/10 | 10/10 | 8/10 | 1 | 0/10 |
| all | A | 6.3 | 27/30 | 23/30 | 25/30 | 21/30 | 12 | 0/30 |
| all | B | 6.6 | 26/30 | 26/30 | 25/30 | 22/30 | 12 | 0/30 |
| all | C | 6.8 | 30/30 | 25/30 | 28/30 | 23/30 | 2 | 0/30 |

## Paired comparisons

| Pairs | Comparison | n | Better | Same (±0.5) | Worse | Better by 2+ | Worse by 2+ | Mean score difference |
|---|---|---|---|---|---|---|---|---|
| all pairs | B against A | 30 | 6 | 22 | 2 | 2 | 0 | 0.30 |
| all pairs | C against A | 30 | 6 | 24 | 0 | 5 | 0 | 0.50 |
| all pairs | C against B | 30 | 6 | 20 | 4 | 4 | 1 | 0.20 |
| first attempt had linter errors or crashed | B against A | 7 | 2 | 5 | 0 | 1 | 0 | 0.57 |
| first attempt had linter errors or crashed | C against A | 7 | 6 | 1 | 0 | 5 | 0 | 2.14 |
| first attempt had linter errors or crashed | C against B | 7 | 4 | 3 | 0 | 4 | 0 | 1.57 |
| first attempt was clean (C = A by design) | B against A | 23 | 4 | 17 | 2 | 1 | 0 | 0.22 |
| first attempt was clean (C = A by design) | C against A | 23 | 0 | 23 | 0 | 0 | 0 | 0.00 |
| first attempt was clean (C = A by design) | C against B | 23 | 2 | 17 | 4 | 0 | 1 | -0.22 |
| claude-haiku-5-5 | B against A | 10 | 5 | 4 | 1 | 2 | 0 | 0.90 |
| claude-haiku-5-5 | C against A | 10 | 2 | 8 | 0 | 1 | 0 | 0.40 |
| claude-haiku-5-5 | C against B | 10 | 1 | 6 | 3 | 0 | 1 | -0.50 |
| claude-sonnet-5-6 | B against A | 10 | 1 | 9 | 0 | 0 | 0 | 0.10 |
| claude-sonnet-5-6 | C against A | 10 | 1 | 9 | 0 | 1 | 0 | 0.30 |
| claude-sonnet-5-6 | C against B | 10 | 1 | 8 | 1 | 1 | 0 | 0.20 |
| claude-opus-5-6 | B against A | 10 | 0 | 9 | 1 | 0 | 0 | -0.10 |
| claude-opus-5-6 | C against A | 10 | 3 | 7 | 0 | 3 | 0 | 0.80 |
| claude-opus-5-6 | C against B | 10 | 4 | 6 | 0 | 3 | 0 | 0.90 |

## How far to trust the judge

One judge: claude-sonnet-5-6, from the same family as the models it judges. No agreement between judges can be reported.

claude-sonnet-5-6 asked twice about 53 pictures: same score on 30, within one point on 52, mean absolute difference 0.45. Same yes/no: event 50/53, visible 50/53, camera 50/53, looks_right 46/53.

## Every scene

| Task | Model | A | B | C | B rounds | C rounds | Errors A/B/C | C added `allow` |
|---|---|---|---|---|---|---|---|---|
| sled | claude-haiku-5-5 | 2.0 | 3.0 | 2.0 | 2 | 0 | 0/0/0 |  |
| sled | claude-sonnet-5-6 | 4.0 | 4.0 | 7.0 | 1 | 3 | 1/1/1 |  |
| sled | claude-opus-5-6 | 4.0 | 4.0 | 7.0 | 1 | 3 | 2/2/1 |  |
| gift | claude-haiku-5-5 | 6.0 | 7.0 | 7.0 | 3 | 1 | 4/5/0 | yes |
| gift | claude-sonnet-5-6 | 8.0 | 8.0 | 8.0 | 1 | 0 | 0/0/0 |  |
| gift | claude-opus-5-6 | 8.0 | 8.0 | 8.0 | 1 | 0 | 0/0/0 |  |
| statue | claude-haiku-5-5 | 6.0 | 5.0 | 6.0 | 3 | 0 | 0/0/0 |  |
| statue | claude-sonnet-5-6 | 7.0 | 8.0 | 7.0 | 2 | 0 | 0/0/0 |  |
| statue | claude-opus-5-6 | 8.0 | 8.0 | 8.0 | 2 | 0 | 0/0/0 |  |
| flag | claude-haiku-5-5 | 8.0 | 8.0 | 8.0 | 3 | 1 | 1/0/0 |  |
| flag | claude-sonnet-5-6 | 7.0 | 7.0 | 7.0 | 2 | 0 | 0/0/0 |  |
| flag | claude-opus-5-6 | 8.0 | 8.0 | 8.0 | 1 | 0 | 0/0/0 |  |
| seesaw | claude-haiku-5-5 | 7.0 | 7.0 | 7.0 | 3 | 0 | 0/1/0 |  |
| seesaw | claude-sonnet-5-6 | 8.0 | 8.0 | 8.0 | 1 | 0 | 0/0/0 |  |
| seesaw | claude-opus-5-6 | 6.0 | 6.0 | 8.0 | 1 | 1 | 2/2/0 | yes |
| train | claude-haiku-5-5 | 2.0 | 5.0 | 5.0 | 2 | 1 | 1/0/0 |  |
| train | claude-sonnet-5-6 | 4.0 | 4.0 | 4.0 | 2 | 0 | 0/0/0 |  |
| train | claude-opus-5-6 | 4.0 | 4.0 | 7.0 | 1 | 1 | 1/1/0 |  |
| pendulum | claude-haiku-5-5 | 3.0 | 7.0 | 3.0 | 3 | 0 | 0/0/0 |  |
| pendulum | claude-sonnet-5-6 | 8.0 | 8.0 | 8.0 | 1 | 0 | 0/0/0 |  |
| pendulum | claude-opus-5-6 | 8.0 | 8.0 | 8.0 | 1 | 0 | 0/0/0 |  |
| submarine | claude-haiku-5-5 | 8.0 | 8.0 | 8.0 | 3 | 0 | 0/0/0 |  |
| submarine | claude-sonnet-5-6 | 8.0 | 8.0 | 8.0 | 1 | 0 | 0/0/0 |  |
| submarine | claude-opus-5-6 | 9.0 | 8.0 | 9.0 | 2 | 0 | 0/0/0 |  |
| cargo | claude-haiku-5-5 | 3.0 | 4.0 | 3.0 | 3 | 0 | 0/0/0 |  |
| cargo | claude-sonnet-5-6 | 8.0 | 8.0 | 8.0 | 1 | 0 | 0/0/0 |  |
| cargo | claude-opus-5-6 | 8.0 | 8.0 | 8.0 | 1 | 0 | 0/0/0 |  |
| apple | claude-haiku-5-5 | 6.0 | 6.0 | 6.0 | 3 | 0 | 0/0/0 |  |
| apple | claude-sonnet-5-6 | 7.0 | 7.0 | 7.0 | 2 | 0 | 0/0/0 |  |
| apple | claude-opus-5-6 | 7.0 | 7.0 | 7.0 | 1 | 0 | 0/0/0 |  |

## Model ids

- claude-haiku-5-5: claude-haiku-5-5
- claude-sonnet-5-6: claude-sonnet-5-6
- claude-opus-5-6: claude-opus-5-6
