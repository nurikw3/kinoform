import { bake } from '../core/bake.ts';
import type { SceneDefinition } from '../core/types.ts';
import { scenes } from '../scenes/index.ts';
import { createRenderer } from '../ui/renderer.ts';
import type { SheetInput } from './input.ts';

declare global {
  interface Window {
    sheetInput: SheetInput;
    sheetResult?: { error: string | null };
  }
}

const CELL_WIDTH = 480;
const COLUMNS = 3;

async function definitionOf(source: SheetInput['source']): Promise<SceneDefinition> {
  if (source.kind === 'builtin') return scenes[source.id]!;
  const exports: Record<string, SceneDefinition> = await import(/* @vite-ignore */ source.url);
  return exports[source.exportName]!;
}

function element(tag: string, className: string, text = ''): HTMLElement {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

async function draw({ source, title, frames }: SheetInput): Promise<void> {
  const baked = await bake(await definitionOf(source));
  const width = CELL_WIDTH;
  const height = Math.round(CELL_WIDTH / baked.definition.aspect);
  // One WebGL context for all cells: browsers limit how many can live at once.
  const renderer = createRenderer(document.createElement('canvas'));
  renderer.setSize(width, height, false);

  const grid = element('div', 'grid');
  grid.style.gridTemplateColumns = `repeat(${Math.min(COLUMNS, frames.length)}, ${width}px)`;
  for (const { index, time, errors } of frames) {
    baked.applyFrame(index);
    renderer.render(baked.scene, baked.camera);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d')!.drawImage(renderer.domElement, 0, 0);

    const cell = element('figure', errors.length ? 'failed' : '');
    const label = element('figcaption', '', `t = ${time.toFixed(2)} s`);
    if (errors.length) label.append(element('span', 'mark', `● ${errors.join(', ')}`));
    cell.append(canvas, label);
    grid.append(cell);
  }
  renderer.dispose();
  document.getElementById('sheet')!.append(element('h1', '', title), grid);
}

draw(window.sheetInput).then(
  () => void (window.sheetResult = { error: null }),
  (error: unknown) => void (window.sheetResult = { error: error instanceof Error ? error.message : String(error) }),
);
