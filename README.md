# Kinoform

**AI can write a 3D animation, but it can't see it. Kinoform watches the result and tells the AI what went wrong, when, and how to fix it.**

![Two bowling scenes side by side. Before: the camera overtakes the ball and films an empty lane. After: the camera stays behind the ball all the way to the pins. A timeline below marks the seconds with the mistake.](docs/demo.gif)

[Live demo](https://nurikw3.github.io/kinoform/) · [Scene API](docs/scene-api.md) · [На русском](README.ru.md)

The request was "a ball rolls down the lane and knocks over ten pins, a strike. The camera flies behind the ball." The AI wrote working code, the physics was right, and the ball was missing from the shot. Nothing crashed, so no ordinary tool would notice. Kinoform does:

```text
ERROR offscreen 0.90–2.30 s
  the camera overtakes ball at about 1.5 s: 0% visible, 50% needed
  fix: slow the camera down, or move it from ball's real position in onFrame so it stays
       behind: ball averages 4.5 m/s and the camera 5.6 m/s up to 1.5 s
```

Another AI got only this kind of report, no images, and produced the version on the right.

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

```bash
claude mcp add kinoform -- node /absolute/path/to/kinoform/cli/mcp.ts
```

Then ask for a scene, for example:

> Read docs/scene-api.md in the kinoform folder, write a scene where a cat-shaped block falls off a shelf into a basket, then use kinoform to check and fix it.

![A storyboard of the cup scene: six numbered frames, with the ones where the cup is out of the shot outlined in red](docs/storyboard.png)

The agent gets three tools: `lint_scene`, `storyboard` (the PNG contact sheet above, bad frames outlined in red) and `list_scenes`. Any other agent can use the same commands from a shell:

```bash
node cli/lint.ts path/to/scene.ts [--json]
node cli/storyboard.ts path/to/scene.ts [--out sheet.png] [--frames 6]   # default: <scene id>.storyboard.png
```

`lint` exits with 0 when there are no errors, 1 when there are, 2 when the scene could not be loaded.

> [!WARNING]
> A scene file is ordinary code and runs with your permissions. Don't check scenes you haven't read from people you don't trust.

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

## Does it help?

We asked Claude Sonnet for sixteen scenes, one attempt each, without letting it run anything, and compared every report with the rendered frames.

- **First eight scenes.** Three had a real mistake: a cup, a bowling ball and a wrecking ball left the shot. The first version of the rules also raised over a hundred false alarms, so we rewrote them using these scenes.
- **Four fresh scenes, checked before any further change.** Two clean reports, both right. One real but minor finding: 3 of 20 bouncing balls lagged behind the shot. One false alarm, since fixed: a camera pan that had not reached its object yet.
- **Four more, after the rules had changed again.** All four looked right. Three got a clean report. The fourth got one false alarm, since fixed: a trotting horse's hooves dipped 3 cm into a drawbridge, which nobody would see.
- **Three repairs.** An AI that never saw a picture fixed all three broken scenes from the reports. The cup took six runs, bowling four, the tower two. During the cup repair the report once said OK although the cup had stayed on the table. That is why reports now say what happened.

Sixteen scenes from one model is a small sample, and every real mistake ended the same way: something important was missing from the shot. The scenes are in [tests/fixtures](tests/fixtures), so you can check for yourself.

## Limits

- It checks what can be measured. It can't tell whether a scene is beautiful or matches the request; that is what the storyboard and the "What happened" block are for.
- `offscreen`, `occluded` and `lighting` only look at objects tagged as `subject`.
- Every third frame is checked, so a very short glitch can slip through.
- `floating` needs a ground: in a scene without fixed bodies or a floor nothing counts as floating.
- Colliders are convex, so a cup is solid inside and a ring has no hole. Shadows are ignored when judging light.
- It only reads scenes written for its small [Scene API](docs/scene-api.md), not arbitrary Three.js apps.

This is version 0.1, and the API may change.

## Development

```bash
npm test
npm run typecheck
```

[SPEC.md](SPEC.md) describes the design and the rules. A scene that Kinoform gets wrong is the most useful thing you can send: open an issue with the scene file and the report.

[MIT](LICENSE)
