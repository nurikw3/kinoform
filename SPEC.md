# Kinoform design

An AI writes a 3D animation in Three.js without seeing the result. Kinoform bakes the scene, finds
mistakes over time and tells the AI what to fix. A person watches the result in the browser.

```
SceneDefinition --bake()--> BakedScene --lint()--> LintReport
                                |                      |
                                +---- player / CLI / MCP
```

| Path | Role |
|---|---|
| `src/core/types.ts` | Contracts between all parts |
| `src/core/bake.ts` | Builds the scene, runs Rapier, records every frame. Same result in Node and in a browser |
| `src/lint/` | One file per rule, `lint(baked, options?)` in `index.ts` |
| `src/scenes/` | Built-in scenes and their registry |
| `src/ui/`, `index.html` | Before/after player |
| `src/storyboard/`, `storyboard.html` | Contact sheet page used by the CLI |
| `src/camera/` | Computes a camera path that keeps the subjects in the shot, and the code for it |
| `src/page/` | Records an ordinary Three.js page in Chrome and rebuilds it as a `BakedScene` |
| `cli/` | `lint`, `fix`, `page`, `storyboard` and the MCP server |
| `skills/`, `.claude-plugin/` | The Claude Code plugin |
| `bench/` | The comparison of models with and without Kinoform |

`src/core`, `src/lint` and `src/scenes` never touch the DOM.

## Rules

| Rule | Level | Fires when |
|---|---|---|
| `offscreen` | error | Less than 50% of a subject is inside the frame while it is a subject. An opening stretch before the camera first reaches a resting object does not count |
| `occluded` | warning | A subject is inside the frame, but other opaque objects hide at least 90% of it for 1 s or longer. A hidden minority of a crowd is normal |
| `occluded` | error | The same, lasting to the end or for at least half of its time as a subject |
| `penetration` | error | Two objects, each a body or a subject, overlap by more than 0.02 m. If neither has a body, the limit is 3% of the smaller one's size, from 0.02 to 0.1 m. Scenery, transparent meshes, carried objects and the brief squeeze of an impact (under 0.25 s) are ignored |
| `penetration` | error | A moving subject goes clearly into solid scenery that never moves |
| `floating` | error | An object rests for 0.5 s or longer with no support within 0.02 m |
| `floating` | warning | A dynamic body starts with no support and no velocity |
| `lighting` | error | There is no light, or a subject is dark from every direction |
| `static` | error | Nothing moves during the whole scene: no object and not the camera |

- **A false positive is worse than a miss:** noisy linters get uninstalled.
- Intended cases are tagged: `tag(obj, { allow: ['floating'] })`.
- One cause is one issue with `start` and `end`, not one issue per frame.
- `message` names the object and the number; time lives in `start` and `end`. `fix` says what to change.

## The exam

`tests/fixtures/` holds scenes that an AI wrote without knowing about the linter. Never edit them.
Every change to a rule runs against them, and the number of false positives must not grow.

## Out of scope

Own language, own renderer or 3D engine, scene editor, video export, exact reconstruction from photos.

## Conventions

- Metres, seconds, Y up, gravity -9.81.
- Imports end in `.ts`: Node runs the source directly. `erasableSyntaxOnly`, so no `enum` or `namespace`.
- User-facing text is plain English.
- A comment only where the reason is not visible in the code. Files stay under 300 lines. No new dependencies without need.
