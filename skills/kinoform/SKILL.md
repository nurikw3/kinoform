---
name: kinoform
description: Checks 3D animations made with Three.js over time, without seeing them, and repairs what is wrong - objects out of the shot or hidden, the camera losing the action, things floating or passing through each other, darkness, nothing moving. Use whenever writing or editing a 3D animation or 3D scene (Three.js, WebGL, a ball that rolls, something that falls or flies), even if no check is asked for, and when the user says the camera or the animation looks wrong.
---

# Kinoform: check the 3D animation you wrote

You cannot see an animation by reading its code. Running without errors says nothing about what is in
the shot. Check every scene before you say it is done.

## Pick the case

**New scene** (nothing exists yet, or the user wants an animation): write one file in the Kinoform
format. Read `${CLAUDE_PLUGIN_ROOT}/docs/scene-api.md` first. Keep the user's request in `prompt`,
and tag what the user wants to see as `subject`. Check it with `lint_scene`.

**Existing Three.js page**: do not rewrite it into the scene format. Run it on a local server and call
`lint_page` with its URL, the names of the objects that matter as `subjects` (give meshes a `name`
if they have none) and the length as `duration`.

**Camera problem** (`offscreen` or `occluded` in a report, or the user says the camera misses the
action): in a scene file, call `fix_camera`, paste the returned `code` at the end of `build`, then
call `lint_scene` again. If `fixed` is false, or the request asks for a particular camera move,
change the camera yourself. For a page, follow the `fix` hints.

## The loop

1. Call the check.
2. Read `issues`: fix all errors, and each warning unless it is what the user asked for.
3. Read `whatHappened` line by line against the request. `ok: true` only means no rule fired: a cup
   that was meant to fall and never left the table passes. Did each requested event happen, in the
   requested order, to the requested object?
4. Repair the scene and check again, until both are right.
5. Call `storyboard` (scene files only) and look at the picture: composition, colour, whether it
   reads as what was asked. Change what does not, and check again.

## Rules

- Repair the cause. Do not remove a `subject` tag, move the event out of the scene or add `allow`
  just to silence a rule. `allow` is for things that break a rule on purpose.
- If the same error survives three repairs, tell the user what you tried and what is left.
- Tell the user what the check found and what you could not check.
- If the Kinoform tools are missing, run `node --version` (26 or newer is needed) and tell the user
  to look at `/mcp`. From a shell the same checks are `node "${CLAUDE_PLUGIN_ROOT}/cli/lint.ts" file.ts --json`
  and `node "${CLAUDE_PLUGIN_ROOT}/cli/storyboard.ts" file.ts --out sheet.png`.
