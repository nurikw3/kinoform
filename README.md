# Kinoform

**AI can write a 3D animation, but it can't see it. Kinoform watches the result and tells the AI what went wrong, when, and how to fix it.**

![A bowling scene written by an AI. The camera overtakes the ball and films an empty lane. A click on “Fix the camera”, and the same throw plays again with the ball in the shot all the way to the strike.](docs/demo.gif)

[Live demo](https://nurikw3.github.io/kinoform/) · [Scene API](docs/scene-api.md) · [На русском](README.ru.md)

The request was "a ball rolls down the lane and knocks over ten pins, a strike. The camera flies behind the ball." The AI wrote working code, the physics was right, and the ball was missing from the shot. Nothing crashed, so no ordinary tool would notice. Kinoform does:

```text
ERROR offscreen 0.90–2.30 s
  the camera overtakes ball at about 1.5 s: 0% visible, 50% needed
  fix: slow the camera down, or move it from ball's real position in onFrame so it stays
       behind: ball averages 4.5 m/s and the camera 5.6 m/s up to 1.5 s
```

Kinoform can repair the camera itself, as above: it computes a new path, no AI involved. For everything else it hands the report to the AI. In the [live demo](https://nurikw3.github.io/kinoform/) you can compare both: next to the computed camera is the version another AI wrote from this kind of report, without seeing any images.

## Quick start

You need Node 26 (it runs TypeScript directly). Storyboards also need Google Chrome.

```bash
git clone https://github.com/nurikw3/kinoform.git
cd kinoform
npm install
npm run dev                          # before/after player at http://localhost:5183
node cli/lint.ts bowling-before      # the full report for the scene on the left
```

### Use it from Claude Code

```text
/plugin install kinoform --marketplace nurikw3/kinoform
```

Needs Claude Code 2.1.275 or later. Then ask as usual. The plugin makes Claude check its own work:

> Write a 3D scene where a ball rolls off a table.

![A storyboard of the cup scene: six numbered frames, with the ones where the cup is out of the shot outlined in red](docs/storyboard.png)

The agent gets five tools: `lint_scene`, `lint_page`, `fix_camera`, `storyboard` (the PNG contact sheet above, bad frames outlined in red) and `list_scenes`. For any other MCP client the server is `node /absolute/path/to/kinoform/cli/mcp.ts`. The same commands work from a shell:

```bash
node cli/lint.ts path/to/scene.ts [--json]
node cli/fix.ts path/to/scene.ts [--json]                # computes a better camera path
node cli/page.ts http://localhost:5173 --subject ball    # any Three.js page
node cli/storyboard.ts path/to/scene.ts [--out sheet.png] [--frames 6]   # default: <scene id>.storyboard.png
```

`lint` and `page` exit with 0 when there are no errors, 1 when there are, 2 when the scene could not be checked.

### Let it fix the camera

Kinoform knows where every object is at every moment, so it can compute a camera path that keeps the main ones in the shot. No AI is involved and the physics stays the same. It keeps the original shot where it was fine, and prints code to paste at the end of the scene:

| Scene | Errors before | After |
|---|---|---|
| Bowling | 1 | 0 |
| Tower | 1 | 0 |
| Cup | 3 | 1, the ball rolls off the floor and no camera can help |

You can press the button yourself in the [live demo](https://nurikw3.github.io/kinoform/).

### Check a Three.js page you already have

```bash
node cli/page.ts http://localhost:5173 --subject ball --duration 6
```

The page needs no changes, only names on the objects that matter (`mesh.name = 'ball'`). Kinoform opens it in Chrome, takes over its clock and records what Three.js draws. It also works with React Three Fiber. [What it can and cannot see](docs/pages.md).

> [!WARNING]
> A scene file is ordinary code and runs with your permissions. Don't check scenes you haven't read from people you don't trust.

### Start from a photo

![Left: a photo of a laptop and an orange mug. Right: a 3D copy in the same view, where a small ball flies in and knocks the mug over.](docs/photo.gif)

Give Claude Code a photo and ask "make this in 3D and have a ball knock the mug over". Kinoform draws the outlines of the scene over the photo, so the AI sees how far off it is, and then tells it whether the mug really fell. You get a simplified copy, not a reconstruction. This one is unedited, but it took a third attempt: in the first two, on this and another photo, the mug did not fall or fell out of sight. More in [docs/photo.md](docs/photo.md).

<sub>Photo: Artem Sapegin, [StockSnap](https://stocksnap.io/photo/laptop-apple-L1M4AA9ZFK), CC0. The gif is slowed down around the hit.</sub>

## How it works

A scene is a plain Three.js module with optional Rapier physics. Kinoform runs it once without a browser, records every frame, and checks the recording over time:

| Rule | What it catches |
|---|---|
| `offscreen` | The main object is out of the shot, or the camera outruns it |
| `occluded` | The main object is in the shot but hidden behind something for a second or longer |
| `penetration` | Bodies or main objects sink into each other, or a main object drives through a wall |
| `floating` | Something rests in mid-air with nothing under it |
| `lighting` | There is no light, or the main object is too dark to see |
| `static` | Nothing moves at all |

One cause is reported once, with a time range and a suggested fix. The report ends with facts about each main object, so the AI can check that the requested event really happened:

```text
What happened:
  cup ended 1.12 m from its start, (0.69, 0.81, 0.17) → (1.49, 0.05, 0.38), tipped 86°, in frame 50% of the time
```

Something meant to break a rule is tagged in the scene: `tag(drone, { subject: true, allow: ['floating'] })`.

## With and without

![The same request to the same AI. Left, without Kinoform: the toy train gets stuck in the wall of blocks and the camera drives on over empty track. Right, after one Kinoform report: the train smashes through the wall and stays in the shot.](docs/with-without.gif)

Both sides are Claude Opus 5.6: "a toy train drives along a straight track and crashes through a wall of blocks". Asked to re-check its own code, it changed nothing. After one Kinoform report it fixed the scene.

That is one of the best cases, so here are all of them. Three Claude models each wrote the same ten scenes. Another AI scored the frames from 0 to 10 without knowing which version it was looking at:

| Model | First attempt | Re-checked its own code | With Kinoform |
|---|---|---|---|
| Haiku 5.5 | 5.1 | **6.0** | 5.5 |
| Sonnet 5.6 | 6.9 | 7.0 | **7.2** |
| Opus 5.6 | 7.0 | 6.9 | **7.8** |
| All 30 scenes | 6.3 | 6.6 | **6.8** |
| Only the 7 where Kinoform found an error | 4.9 | 5.4 | **7.0** |

- **When it finds something, it helps.** Of those seven scenes six got better and none got worse.
- **When it finds nothing, nothing changes.** The other 23 scenes were never sent back. Some were still bad: in one a pendulum never knocked the can off, and Kinoform said OK. There a plain "check your work" did better.
- **How far to trust this.** Thirty scenes is few, and the judge is itself a Claude model that often differs from itself by a point. The gap across all 30 scenes is within that noise; the gap on the seven is larger, but seven is a small number.

The [method and limits](bench/README.md), [every score](bench/results/table.md) and all the scenes are in `bench/`. An earlier check on sixteen scenes, used to weed out false alarms, is in [tests/fixtures](tests/fixtures).

## Limits

- It checks what can be measured. It can't tell whether a scene is beautiful or matches the request; that is what the storyboard and the "What happened" block are for.
- `offscreen`, `occluded` and `lighting` only look at objects tagged as `subject`.
- Every third frame is checked, so a very short glitch can slip through.
- `floating` needs a ground: in a scene without fixed bodies or a floor nothing counts as floating.
- Colliders are convex, so a cup is solid inside and a ring has no hole. Shadows are ignored when judging light.
- Ordinary pages are checked without physics data. WebGPU, orthographic cameras and shader-deformed shapes are not supported, and pages with large loaded models have not been tried.
- The computed camera moves and dollies, but does not zoom. It drops handheld shake where it steps in.

This is version 0.1, and the API may change.

## Development

```bash
npm test
npm run typecheck
```

[SPEC.md](SPEC.md) describes the design and the rules. A scene that Kinoform gets wrong is the most useful thing you can send: open an issue with the scene file and the report.

[MIT](LICENSE)
