import { PerspectiveCamera, Vector3 } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { BakedScene } from '../core/types.ts';
import { createRenderer } from './renderer.ts';

export interface Viewport {
  show(baked: BakedScene, label: string): void;
  setTime(seconds: number): void;
  render(): void;
}

/** Where the free camera pivots: the point the scene camera looks at, just above the table. */
const PIVOT_HEIGHT = 0.2;
const DEFAULT_DISTANCE = 3.5;

/** One canvas and WebGL context that outlives the scenes shown in it. */
export function createViewport(figure: HTMLElement): Viewport {
  let baked: BakedScene | undefined;
  const stage = figure.querySelector<HTMLElement>('.stage')!;
  const reset = figure.querySelector<HTMLButtonElement>('.reset')!;
  const canvas = document.createElement('canvas');
  canvas.setAttribute('role', 'img');
  canvas.tabIndex = -1;
  const renderer = createRenderer(canvas);
  stage.prepend(canvas);

  const freeCamera = new PerspectiveCamera();
  let isFree = false;
  let isSyncing = false;
  let frame = -1;
  let pending = 0;

  const render = () => {
    pending ||= requestAnimationFrame(() => {
      pending = 0;
      if (!baked) return;
      renderer.render(baked.scene, isFree ? freeCamera : baked.camera);
    });
  };

  // Capture phase: the free camera must be in place before OrbitControls reads it.
  stage.addEventListener('pointerdown', () => !isFree && syncFreeCamera(), { capture: true });

  const controls = new OrbitControls(freeCamera, canvas);
  controls.enablePan = false;
  controls.enableZoom = false;
  controls.minDistance = 0.8;
  controls.maxDistance = 7;
  controls.maxPolarAngle = Math.PI * 0.48;
  // Vertical swipes must keep scrolling the page on touch screens.
  canvas.style.touchAction = 'pan-y';

  function syncFreeCamera() {
    if (!baked) return;
    isSyncing = true;
    freeCamera.copy(baked.camera);
    const forward = baked.camera.getWorldDirection(new Vector3());
    const toTable = (PIVOT_HEIGHT - freeCamera.position.y) / forward.y;
    const distance = toTable > 0 && toTable < controls.maxDistance ? toTable : DEFAULT_DISTANCE;
    controls.target.copy(freeCamera.position).addScaledVector(forward, distance);
    controls.update();
    isSyncing = false;
  }

  const setFree = (next: boolean) => {
    isFree = next;
    // Wheel zooms only after the visitor took the camera, until then it scrolls the page.
    controls.enableZoom = next;
    reset.hidden = !next;
    render();
  };

  controls.addEventListener('change', () => {
    if (isSyncing) return;
    if (isFree) render();
    else setFree(true);
  });
  reset.addEventListener('click', () => {
    setFree(false);
    canvas.focus();
  });

  new ResizeObserver(() => {
    const { clientWidth, clientHeight } = stage;
    if (!clientWidth || !clientHeight) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(clientWidth, clientHeight, false);
    render();
  }).observe(stage);

  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    figure.classList.add('is-lost');
  });
  canvas.addEventListener('webglcontextrestored', () => {
    figure.classList.remove('is-lost');
    render();
  });

  return {
    render,
    show(scene, label) {
      baked = scene;
      frame = -1;
      renderer.renderLists.dispose();
      stage.style.aspectRatio = String(scene.definition.aspect);
      canvas.setAttribute('aria-label', `3D scene: ${label}. Drag to look around.`);
      setFree(false);
    },
    setTime(seconds) {
      if (!baked) return;
      const next = Math.round(seconds * baked.definition.fps);
      if (next === frame) return;
      frame = next;
      baked.applyFrame(frame);
      render();
    },
  };
}
