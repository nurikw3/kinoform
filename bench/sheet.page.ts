// Copied into a scratch copy of the engine and served from there: the imports are relative to its root.
// @ts-nocheck
import { bake } from './src/core/bake.ts';
import { createRenderer } from './src/ui/renderer.ts';

/** 12 frames, evenly spaced, no titles, no marks, no times. */
async function draw(url) {
  const definition = (await import(/* @vite-ignore */ url)).default;
  const baked = await bake(definition);
  const width = 400;
  const height = Math.round(width / Math.min(3, Math.max(0.75, baked.definition.aspect)));
  const renderer = createRenderer(document.createElement('canvas'));
  renderer.setSize(width, height, false);
  const sheet = document.getElementById('sheet');
  for (let i = 0; i < 12; i++) {
    baked.applyFrame(Math.round((i * (baked.frameCount - 1)) / 11));
    renderer.render(baked.scene, baked.camera);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d').drawImage(renderer.domElement, 0, 0);
    sheet.append(canvas);
  }
}

draw(window.sceneUrl).then(
  () => void (window.sheetResult = { error: null }),
  (error) => void (window.sheetResult = { error: String(error?.message ?? error) }),
);
