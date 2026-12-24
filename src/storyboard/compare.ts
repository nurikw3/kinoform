import type { BakedScene } from '../core/types.ts';
import { createRenderer } from '../ui/renderer.ts';
import { element } from './element.ts';
import type { SheetInput, SheetResult } from './input.ts';
import { drawOutlines } from './outline.ts';

const LANDSCAPE_WIDTH = 760;
const PORTRAIT_HEIGHT = 900;

async function loadPhoto(url: string): Promise<HTMLImageElement> {
  // An <img> is turned the way its EXIF data says, both in its size and when drawn.
  const image = new Image();
  image.src = url;
  await image.decode().catch(() => {
    throw new Error('the photo could not be decoded: is the file damaged?');
  });
  return image;
}

/** Lines every tenth of the frame, so that a position can be read off any panel and compared. */
function drawGrid(context: CanvasRenderingContext2D): void {
  const { width, height } = context.canvas;
  context.font = '11px system-ui, sans-serif';
  context.lineWidth = 1;
  for (let i = 1; i < 10; i++) {
    const x = Math.round((width * i) / 10) + 0.5;
    const y = Math.round((height * i) / 10) + 0.5;
    context.strokeStyle = 'rgba(127, 127, 127, 0.35)';
    context.beginPath();
    context.moveTo(x, 0);
    context.lineTo(x, height);
    context.moveTo(0, y);
    context.lineTo(width, y);
    context.stroke();
    context.fillStyle = '#000';
    context.fillRect(x - 9, 0, 18, 13);
    context.fillRect(0, y - 7, 18, 13);
    context.fillStyle = '#fff';
    context.fillText(`.${i}`, x - 6, 10);
    context.fillText(`.${i}`, 3, y + 3);
  }
}

export async function drawComparison(
  baked: BakedScene,
  photo: NonNullable<SheetInput['photo']>,
  title: string,
): Promise<NonNullable<SheetResult['comparison']>> {
  const image = await loadPhoto(photo.url);
  const aspect = image.naturalWidth / image.naturalHeight;
  const landscape = aspect >= 1;
  const width = landscape ? LANDSCAPE_WIDTH : Math.max(240, Math.round(PORTRAIT_HEIGHT * aspect));
  const height = Math.round(width / aspect);

  const renderer = createRenderer(document.createElement('canvas'));
  renderer.setSize(width, height, false);
  baked.applyFrame(0);
  baked.camera.aspect = aspect;
  baked.camera.updateProjectionMatrix();
  renderer.render(baked.scene, baked.camera);

  const grid = element('div', 'grid');
  // Landscape panels go two to a row: a single row would be shrunk too much to read.
  grid.style.gridTemplateColumns = `repeat(${landscape ? 2 : 3}, ${width}px)`;
  const panel = (label: string): CanvasRenderingContext2D => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const cell = element('figure', '');
    cell.append(canvas, element('figcaption', '', label));
    grid.append(cell);
    return canvas.getContext('2d')!;
  };

  const left = panel(`A. Photo: ${photo.name}`);
  left.drawImage(image, 0, 0, width, height);
  const right = panel('B. Your scene at t = 0');
  right.drawImage(renderer.domElement, 0, 0);
  const over = panel('C. Outlines of your scene on the photo: each line should lie on the edge of its object');
  over.drawImage(image, 0, 0, width, height);
  const boxes = drawOutlines(renderer, baked, over);
  for (const context of [left, right, over]) drawGrid(context);
  renderer.dispose();

  document.getElementById('sheet')!.append(element('h1', '', title), grid);
  return { width: image.naturalWidth, height: image.naturalHeight, boxes };
}
