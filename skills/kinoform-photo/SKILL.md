---
name: kinoform-photo
description: Turns a photo of a real place (a desk with a mug and books, a shelf, a table) into a simplified 3D copy with real physics, then makes something happen in it (a ball knocks the mug over). Use when the user gives a photo and asks for a 3D scene, animation or simulation of what is in it.
---

# Kinoform: from a photo to a physics scene

This makes a **simplified copy**, not a reconstruction: boxes, cylinders and spheres of estimated
size in estimated places. One photo does not fix sizes or depths, and hidden sides are guesses.
Say so to the user, and name what you left out or guessed.

Read `${CLAUDE_PLUGIN_ROOT}/docs/scene-api.md` first. The comparison command:

    node "${CLAUDE_PLUGIN_ROOT}/cli/storyboard.ts" scene.ts --photo photo.jpg --out round1.png

PNG or JPEG only. It draws A the photo, B your scene at t = 0, C the outlines of your objects on the
photo, and prints where each named object is seen, in shares of the frame (0 to 1). Read the image
after every run. Grid lines on all panels are 0.1 apart.

## 1. Measure the photo

List the objects that matter with their real sizes in metres: mug 0.10 high and 0.08 wide, sheet of
A4 0.21 x 0.30, 15 inch laptop 0.36 x 0.25, desk 0.75 high. Note where each is in the photo, and the
3 to 5 things by which someone would recognise **this** photo (what is on a screen, rows of keys, a
pattern, a lamp or shelf behind, how bright and pale it is).

## 2. Camera first

Nothing else can be right while the camera is wrong. Do not tune it by hand: compute it. Find
something flat and rectangular of known size that lies on the table or floor, with all four corners
visible (a sheet of paper, a book, a keyboard, a floor tile, the whole table top), and write
`marks.json`. Points are `[u, v]` shares of the photo: u from the left, v from the top. Read them as
exactly as you can, to 0.005.

    { "aspect": 1.333, "surface": 0.75,
      "rectangle": { "size": [0.21, 0.30], "corners": [farLeft, farRight, nearRight, nearLeft] },
      "edges": { "x": [[p1, p2]], "z": [[p1, p2]] },
      "things": { "mug": { "base": p, "top": p, "depth": 0.08 },
                  "book": { "corners": [farLeft, farRight, nearRight, nearLeft], "height": 0.04 } } }

- `fov` (optional): your guess of the vertical angle of view. A phone: 53 landscape, 67 portrait. A
  camera with a long lens, where the background is blurred and lines barely converge: 20 to 35.
- `aspect`: the photo's width / height. `surface`: the height of the table top.
- `size`: width along the far side, then depth; depth `null` if unknown.
- `edges`: every straight table or floor edge in view, two points far apart on each, also when its
  corners are outside the photo. `x` runs left to right, `z` front to back.
- `things`: **every object you will build**, so that none is placed by guess. For a standing one,
  `base` is the middle of its lowest visible line, `top` the middle of its near top edge, `depth` its
  size front to back. For a flat one (book, keyboard, sheet), `corners` of its top face and its
  `height`: you get its size and angle too. Add `on` for a thing that stands on another: the height
  of that thing's top.

    node "${CLAUDE_PLUGIN_ROOT}/cli/photo-camera.ts" marks.json

It prints the camera code to paste into `build`, where the table edges lie, and each thing's place
and size. A fit error above 0.02 means a wrong corner order, mark or size. Use `aspect` in the scene too.

With no usable rectangle, set the camera by hand: `fov` 53 for a landscape 4:3 phone photo, 67 for a
portrait one (2x zoom: 28, 37); eye 0.4 to 0.7 above the table for a standing person; then correct it
with panel C.

## 3. Build from simple shapes

One named mesh or group per object, colours read from the photo. Loose things get a dynamic `body`
with a real mass, the table a fixed one; each stands exactly on what carries it.

- A mug or cup is **hollow**: `LatheGeometry` of a profile (bottom, outer wall up, rim, inner wall
  down), `DoubleSide`, a torus handle. Never a solid cylinder.
- Build the details of step 1, they matter more than exact sizes: a screen as rows of thin coloured
  strips, keys as rows of small boxes, a lamp from sticks and a ball, a shelf from boxes. Keep them
  flat on their object (a child mesh joins its collider) or far behind as plain scenery.
- Light and colour as in the photo: if its wall and table are nearly white, yours are too.

## 4. Compare and correct

Each round fix the biggest difference and run `--photo` again, at most 5 rounds:

1. Table lines off: correct the marks and run `photo-camera` again.
2. An object shifted or the wrong size: mark it better, or move or resize it.
3. Panel B does not look like the photo: add the missing detail, fix the light.

## 5. The event

Objects keep real sizes: a "small ball" is **4 cm across** (radius 0.02), never as big as a mug.

- A ball rolling on the table hits a mug low down and only shoves it. To knock it over, throw the
  ball so it arrives near the rim: about 0.1 kg (steel) at 2 m/s, with an upward start velocity
  `vy = (rise + 4.905 * t * t) / t` for a flight of `t` seconds. Give the mug high `friction`.
- It must play out **in front of the camera**: the ball crosses open view, the mug falls onto empty
  table that the camera sees, not behind or into a bigger thing, and stays on the table.
- Frame 0 should still match the photo, so the ball starts outside the picture. The camera holds the
  photo's viewpoint; move it a little, and only later, if that shows the fall better.

Tag the mug and ball as `subject` (the ball `{ from: ... }` its entry) and follow the `kinoform` check loop:

    node "${CLAUDE_PLUGIN_ROOT}/cli/lint.ts" scene.ts --json --compact
    node "${CLAUDE_PLUGIN_ROOT}/cli/storyboard.ts" scene.ts --frames 8 --out story.png

A passing check does not mean the event happened. Before you say it did, both must agree:

- the `At the end:` line of `whatHappened` says the mug has **fallen** and most of it is visible;
- the storyboard, which you have opened and looked at, shows the ball hit it and the mug lying on
  the table in view in the last frames.

If not, change the ball's aim or speed and check again. If it still fails, say that it failed.

## Tell the user

The files, how close the last comparison is in plain words, what happened as you saw it, and which
sizes and hidden parts are guesses.
