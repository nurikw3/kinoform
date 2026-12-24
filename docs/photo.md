# From a photo to a scene

Give your AI a photo of a desk, a table or a shelf and ask: "make this in 3D and have a ball knock
the mug over". The AI looks at the photo and writes the scene. Kinoform shows it how far off it is.

**You get a simplified copy, not a reconstruction.** Things are built from simple shapes. Their
sizes and distances are estimates: one photo cannot give them exactly. What the camera could not see
is made up.

## Finding the camera

Guessing the camera by hand does not work well. Mark the four corners of something flat whose size is
known (a sheet of paper, a book, a laptop) and a few points under the objects in a small JSON file, and
`node cli/photo-camera.ts marks.json` computes the camera, and where each thing stands. `--help` shows
the format. Your AI does this itself when it follows the `kinoform-photo` skill.

## Comparing by hand

```bash
node cli/storyboard.ts scene.ts --photo desk.jpg --out compare.png
```

The sheet shows:

- **A:** your photo;
- **B:** the scene at the first moment, from the scene's camera;
- **C:** the outlines of the scene's objects drawn over the photo. Where a line misses the edge of its
  object, the scene is wrong there.

The command also prints where each named object is seen, as shares of the picture. The photo stays on
your computer: it is read from disk and shown to a local headless Chrome. Your AI still sees it, under
the terms of whatever service runs the AI.

PNG and JPEG work, including large phone photos taken upright. For an iPhone HEIC on a Mac:
`sips -s format jpeg in.heic --out out.jpg`.

## Did it happen?

A scene can pass the check while the mug was only shoved, or fell behind something. Look at the
`At the end:` line of the check, such as `mug: fallen (tilt 90°), 80% visible`, and at the storyboard
of the whole animation.

## Photos that work well

- Taken from above and to one side, so that the table top and the objects' bases show.
- With some table edges or corners in the picture: they are how the camera gets placed.
- With a few separate, simple objects. Cables, plants, cloth, glass and piles will be rough or missing.
- Not cropped and not taken with a very wide lens.

## An example

[`photo-example/`](photo-example/) has a real photo (a laptop and a mug) and the scene an AI wrote from
it, unedited: a small ball knocks the mug over.

```bash
node cli/storyboard.ts docs/photo-example/scene.ts --photo docs/photo-example/photo.jpg --out compare.png
node cli/storyboard.ts docs/photo-example/scene.ts --frames 8 --out story.png
```

## How well it works

One AI (Claude Sonnet) was tried a few times, so read these as examples, not as a benchmark.

- **A computer-rendered desk**, where the true positions are known. Adjusting the camera by hand, the
  main objects stayed about 3% of the picture width off. With the computed camera and every object
  marked, about 1%. Rendered pictures are easier than real ones.
- **Real photos.** The first moment matched well: outlines about 1% of the width off, judged against
  edges read by eye. Shapes are plain and nothing is blurred or textured as in a photo.
- **The event is the harder part.** In the first two tries the mug was only shoved, or fell behind the
  laptop, and the AI reported success both times. After the check began to say whether things fell
  and can be seen, and the skill required looking, one try on the laptop photo succeeded. Still watch
  the animation yourself.
