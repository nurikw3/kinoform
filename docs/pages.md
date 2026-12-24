# Checking an ordinary Three.js page

The page does not need to know anything about Kinoform. Google Chrome must be installed.

```
node cli/page.ts http://localhost:5173/ --subject ball
node cli/page.ts index.html --subject ball,car --duration 8
```

| Option | Meaning |
|---|---|
| `--subject a,b` | Objects the camera has to show, matched against `object.name` |
| `--duration` | Seconds to record, 6 by default, at most 60 |
| `--fps` | Recorded frames per second, 30 by default |
| `--json`, `--compact` | Machine-readable output |

Exit codes: `0` no errors, `1` errors found, `2` the check could not run.

## Saying what matters

Kinoform does not guess what the video is about. Name your objects, then pass `--subject`,
or say it in the page:

```js
ball.name = 'ball';
ball.userData.kinoform = { subject: true, allow: ['occluded'] };
```

`subject` may also be `{ from: 2, to: 4 }` (seconds). `allow` takes the same entries as `tag()`
in a Kinoform scene. Without a subject the command lists the names it found and exits with `2`.

## How it works

Three.js announces its scenes and renderers to `__THREE_DEVTOOLS__`. Kinoform listens there, takes
over `requestAnimationFrame`, timers, `performance.now`, `Date` and `Math.random`, and steps the page
at 60 frames a second. The same page gives the same report on any machine speed. What it saw is
rebuilt in Node and judged by the usual rules.

## Local files

An `.html` file is served from its own folder, plus `node_modules` found above it, so an import map
can point to `/node_modules/three/build/three.module.js`. Only web asset files are served and dot
files never are. For anything else (a bundler, a parent folder), run your own dev server and pass
its address.

The page runs in a new, sandboxed headless Chrome profile. It can still reach the network, and it can
read the web assets in its own folder: do not put an untrusted page next to private files.

## What is not checked

- `SkinnedMesh`: only framing, as a box around the posed bones.
- `BatchedMesh` and geometry above 100 000 vertices: only framing.
- Vertex shaders, morph targets and vertices rewritten on the CPU: the first shape is used.
- Orthographic cameras: not supported.
- Only the main scene, the one with a perspective camera and the most meshes. A page that switches to
  another scene is judged on the first.
- Physics: there are no bodies, so a hovering subject is only a warning.
- Work in web workers, `<video>` and audio do not follow the virtual clock.
- Three.js older than r110.
