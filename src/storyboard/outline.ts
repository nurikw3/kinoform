import {
  Color, InstancedMesh, LinearSRGBColorSpace, Mesh, MeshBasicMaterial, DoubleSide, WebGLRenderTarget,
} from 'three';
import type { Material, Object3D, WebGLRenderer } from 'three';
import type { BakedScene } from '../core/types.ts';
import type { ObjectBox } from './input.ts';

const COLOURS = ['#ff2bd6', '#00e5ff', '#ffe600', '#39ff14', '#ff7a00', '#8f7bff', '#ff3b30', '#ffffff'];

/** The object a viewer would call "this thing": a body or subject, else the outermost named parent. */
function ownerOf(mesh: Object3D, baked: BakedScene): Object3D {
  let named: Object3D | undefined;
  for (let at: Object3D | null = mesh; at && at !== baked.scene; at = at.parent) {
    if (baked.bodies.has(at) || baked.tags.get(at)?.subject) return at;
    if (at.name) named = at;
  }
  return named ?? mesh;
}

/** Draws every object in a flat colour that is its number, and returns which number each pixel shows. */
function numberPixels(renderer: WebGLRenderer, baked: BakedScene, width: number, height: number) {
  const { scene, camera } = baked;
  const owners: Object3D[] = [];
  const materials = new Map<Object3D, MeshBasicMaterial>();
  const undo: (() => void)[] = [];
  scene.traverse((object) => {
    if (!(object instanceof Mesh)) {
      // Lines, points and sprites would be read as object numbers.
      if (('isLine' in object || 'isPoints' in object || 'isSprite' in object) && object.visible) {
        object.visible = false;
        undo.push(() => void (object.visible = true));
      }
      return;
    }
    const original: Material | Material[] = object.material;
    if (![original].flat().some((m) => m.visible)) return;
    const owner = ownerOf(object, baked);
    let material = materials.get(owner);
    if (!material) {
      material = new MeshBasicMaterial({ side: DoubleSide, fog: false, toneMapped: false });
      material.color.setHex(owners.push(owner), LinearSRGBColorSpace);
      materials.set(owner, material);
    }
    object.material = material;
    undo.push(() => void (object.material = original));
    if (object instanceof InstancedMesh && object.instanceColor) {
      // Instance colours are multiplied in, which would change the number.
      const { instanceColor } = object;
      object.instanceColor = null;
      undo.push(() => void (object.instanceColor = instanceColor));
    }
  });

  const { background, fog } = scene;
  scene.background = new Color(0);
  scene.fog = null;
  const target = new WebGLRenderTarget(width, height);
  const bytes = new Uint8Array(width * height * 4);
  renderer.setRenderTarget(target);
  renderer.render(scene, camera);
  renderer.readRenderTargetPixels(target, 0, 0, width, height, bytes);
  renderer.setRenderTarget(null);
  target.dispose();
  scene.background = background;
  scene.fog = fog;
  for (const step of undo) step();
  materials.forEach((material) => material.dispose());

  const ids = new Int32Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      // WebGL counts rows from the bottom.
      const at = ((height - 1 - y) * width + x) * 4;
      ids[y * width + x] = (bytes[at]! << 16) | (bytes[at + 1]! << 8) | bytes[at + 2]!;
    }
  }
  return { ids, owners };
}

/** Draws the outlines of the scene's objects on top of `context` and tells where the named ones are. */
export function drawOutlines(
  renderer: WebGLRenderer,
  baked: BakedScene,
  context: CanvasRenderingContext2D,
): ObjectBox[] {
  const { width, height } = context.canvas;
  const { ids, owners } = numberPixels(renderer, baked, width, height);
  const bounds = owners.map(() => [width, -1, height, -1] as [number, number, number, number]);
  const edges: [number, number, number][] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const id = ids[y * width + x]!;
      const bound = bounds[id - 1];
      if (bound) {
        bound[0] = Math.min(bound[0], x);
        bound[1] = Math.max(bound[1], x);
        bound[2] = Math.min(bound[2], y);
        bound[3] = Math.max(bound[3], y);
      }
      const right = x + 1 < width ? ids[y * width + x + 1]! : id;
      const below = y + 1 < height ? ids[(y + 1) * width + x]! : id;
      // The later object wins the line: small things are usually added after what they stand on.
      const edge = Math.max(right !== id ? Math.max(id, right) : 0, below !== id ? Math.max(id, below) : 0);
      if (edge) edges.push([x, y, edge]);
    }
  }
  const colourOf = (id: number): string => COLOURS[(id - 1) % COLOURS.length]!;
  context.fillStyle = 'rgba(0, 0, 0, 0.55)';
  for (const [x, y] of edges) context.fillRect(x - 1, y - 1, 4, 4);
  for (const [x, y, id] of edges) {
    context.fillStyle = colourOf(id);
    context.fillRect(x, y, 2, 2);
  }

  const boxes: ObjectBox[] = [];
  context.font = '600 14px system-ui, sans-serif';
  context.lineWidth = 3;
  context.strokeStyle = '#000';
  owners.forEach((owner, i) => {
    const [left, right, top, bottom] = bounds[i]!;
    if (!owner.name || right < 0) return;
    boxes.push({ name: owner.name, left: left / width, right: (right + 1) / width, top: top / height, bottom: (bottom + 1) / height });
    const x = Math.min(left + 3, width - context.measureText(owner.name).width - 3);
    const y = Math.max(top - 4, 14);
    context.strokeText(owner.name, x, y);
    context.fillStyle = colourOf(i + 1);
    context.fillText(owner.name, x, y);
  });
  return boxes;
}
